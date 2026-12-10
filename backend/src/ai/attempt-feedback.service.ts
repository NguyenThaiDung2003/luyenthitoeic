import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { AttemptsService } from '../attempts/attempts.service.js';
import { AttemptStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { selectWeakTopics } from '../recommendations/recommend.js';
import { StatsService } from '../stats/stats.service.js';
import {
  buildFallbackFeedback,
  buildFeedbackInput,
  FEEDBACK_JSON_SCHEMA,
  type FeedbackInput,
  numbersAreGrounded,
  parseFeedback,
  TREND_SIZE,
} from './attempt-feedback.js';
import { GeminiClient } from './gemini.client.js';
import { buildPrompt, loadPrompt } from './request-explanation.js';

export type FeedbackSource = 'AI' | 'FALLBACK';

const dailyLimit = () => Number(process.env.AI_FEEDBACK_DAILY_LIMIT ?? 5);
const timeoutMs = () => Number(process.env.AI_FEEDBACK_TIMEOUT_MS ?? 15_000);
const promptVersion = () => process.env.AI_FEEDBACK_PROMPT_VERSION ?? 'attempt-feedback';

// Nhận xét cá nhân hóa sau bài: mỗi lượt gọi AI tối đa một lần thành công, kết quả lưu làm cache.
// Hết lượt trong ngày hoặc AI lỗi thì trả nhận xét dựng từ thống kê và không lưu, để lần sau còn thử lại.
@Injectable()
export class AttemptFeedbackService {
  private readonly logger = new Logger(AttemptFeedbackService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly attempts: AttemptsService,
    private readonly stats: StatsService,
    private readonly gemini: GeminiClient,
  ) {}

  async get(attemptId: string, userId: string): Promise<{ content: string; source: FeedbackSource }> {
    const attempt = await this.attempts.finalizeIfExpired(
      await this.attempts.getOwned(attemptId, userId),
    );
    if (attempt.status !== AttemptStatus.SUBMITTED) {
      throw new ConflictException('Bài chưa nộp nên chưa có nhận xét');
    }

    const cached = await this.prisma.attemptFeedback.findUnique({ where: { attemptId } });
    if (cached) return { content: cached.content, source: 'AI' };

    const input = await this.collectInput(attemptId, userId);
    const fallback = { content: buildFallbackFeedback(input), source: 'FALLBACK' as const };
    if (!this.gemini.isConfigured) return fallback;
    if (!(await this.reserveCall(userId))) return fallback;

    const version = promptVersion();
    let generated: { text: string; usage: { promptTokens: number; outputTokens: number; thoughtTokens: number } };
    try {
      generated = await this.gemini.generateJsonWithUsage(
        buildPrompt(loadPrompt(version), input),
        FEEDBACK_JSON_SCHEMA,
        { timeoutMs: timeoutMs(), retry: false },
      );
    } catch (error) {
      this.logger.warn(`Không sinh được nhận xét: ${(error as Error).message}`);
      return fallback;
    }

    const content = parseFeedback(generated.text);
    if (!content || !numbersAreGrounded(content, input)) {
      this.logger.warn('Nhận xét của AI sai định dạng hoặc có số không có trong dữ liệu');
      return fallback;
    }

    // Hai yêu cầu cùng lúc thì giữ bản ghi trước, đọc lại để học viên luôn thấy một nhận xét
    await this.prisma.attemptFeedback.createMany({
      data: [
        {
          attemptId,
          content,
          model: this.gemini.model,
          promptVersion: version,
          inputTokens: generated.usage.promptTokens,
          outputTokens: generated.usage.outputTokens + generated.usage.thoughtTokens,
        },
      ],
      skipDuplicates: true,
    });
    const saved = await this.prisma.attemptFeedback.findUniqueOrThrow({ where: { attemptId } });
    return { content: saved.content, source: 'AI' };
  }

  // Giữ chỗ một lượt gọi trong ngày (giờ Việt Nam) bằng một câu lệnh nguyên tử,
  // nên nhiều yêu cầu cùng lúc cũng không vượt giới hạn
  private async reserveCall(userId: string) {
    const [row] = await this.prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO ai_usage (user_id, date, count)
      VALUES (${userId}::uuid, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 1)
      ON CONFLICT (user_id, date) DO UPDATE SET count = ai_usage.count + 1
      RETURNING count
    `;
    return row.count <= dailyLimit();
  }

  private async collectInput(attemptId: string, userId: string): Promise<FeedbackInput> {
    const attempt = await this.prisma.attempt.findUniqueOrThrow({ where: { id: attemptId } });
    const [answers, examQuestions, latest, topicStats] = await Promise.all([
      this.prisma.answer.findMany({ where: { attemptId }, select: { questionId: true, isCorrect: true } }),
      this.prisma.examQuestion.findMany({
        where: { examId: attempt.examId },
        select: { question: { select: { id: true, topic: { select: { name: true } } } } },
      }),
      // Xu hướng tính tới lượt đang xem, để nhận xét không đổi theo thời điểm mở trang
      this.prisma.attempt.findMany({
        where: { userId, status: AttemptStatus.SUBMITTED, submittedAt: { lte: attempt.submittedAt ?? new Date() } },
        orderBy: { submittedAt: 'desc' },
        take: TREND_SIZE,
        select: { estimatedScore: true, correctCount: true, totalQuestions: true },
      }),
      this.stats.topics(userId),
    ]);

    // Câu bỏ trống không có dòng trong answers và được tính là sai, như khi chấm
    const correctIds = new Set(answers.filter((answer) => answer.isCorrect).map((answer) => answer.questionId));
    const topics = new Map<string, { name: string; correct: number; total: number }>();
    for (const { question } of examQuestions) {
      const topic = topics.get(question.topic.name) ?? { name: question.topic.name, correct: 0, total: 0 };
      topic.total += 1;
      if (correctIds.has(question.id)) topic.correct += 1;
      topics.set(topic.name, topic);
    }

    return buildFeedbackInput({
      estimatedScore: attempt.estimatedScore ?? 0,
      correctCount: attempt.correctCount ?? 0,
      totalQuestions: attempt.totalQuestions,
      topics: [...topics.values()],
      trend: latest.reverse().map((item) => ({
        estimatedScore: item.estimatedScore ?? 0,
        correctCount: item.correctCount ?? 0,
        totalQuestions: item.totalQuestions,
      })),
      weakTopics: selectWeakTopics(topicStats),
    });
  }
}
