import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AttemptsService } from '../attempts/attempts.service.js';
import { AttemptStatus, ExplanationStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

// Học viên chỉ đọc lời giải thích đã được giáo viên duyệt; không gọi AI trực tiếp.
// Lời giải thích được sinh sẵn bằng npm run generate:explanations.
@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attempts: AttemptsService,
  ) {}

  async explain(attemptId: string, questionId: string, userId: string) {
    const attempt = await this.attempts.finalizeIfExpired(
      await this.attempts.getOwned(attemptId, userId),
    );
    // Giải thích chứa đáp án nên chỉ mở sau khi nộp bài
    if (attempt.status !== AttemptStatus.SUBMITTED) {
      throw new ConflictException('Bài chưa nộp nên chưa xem được giải thích');
    }

    const answer = await this.prisma.answer.findUnique({
      where: { attemptId_questionId: { attemptId, questionId } },
      include: { question: { select: { explanation: true } } },
    });
    if (!answer) throw new NotFoundException('Không tìm thấy câu trả lời');
    if (!answer.selectedOption) {
      throw new UnprocessableEntityException('Bạn đã bỏ qua câu này');
    }
    if (answer.isCorrect) throw new UnprocessableEntityException('Bạn đã trả lời đúng câu này');

    // Nhiều phiên bản prompt có thể cùng được duyệt; lấy bản duyệt gần nhất
    const approved = await this.prisma.aiExplanation.findFirst({
      where: { questionId, selectedOption: answer.selectedOption, status: ExplanationStatus.APPROVED },
      orderBy: [{ reviewedAt: 'desc' }, { createdAt: 'desc' }],
    });
    const prepared = answer.question.explanation;
    if (!approved) return { explanation: null, prepared };

    const feedback = await this.prisma.aiExplanationFeedback.findUnique({
      where: { explanationId_userId: { explanationId: approved.id, userId } },
    });
    return {
      explanation: { id: approved.id, content: approved.content, helpful: feedback?.helpful ?? null },
      prepared,
    };
  }

  async feedback(explanationId: string, userId: string, helpful: boolean) {
    const explanation = await this.prisma.aiExplanation.findUnique({
      where: { id: explanationId },
    });
    // Bản chưa duyệt coi như không tồn tại với học viên
    if (!explanation || explanation.status !== ExplanationStatus.APPROVED) {
      throw new NotFoundException('Không tìm thấy lời giải thích');
    }

    // Chỉ người đã chọn đúng đáp án sai đó trong bài đã nộp mới được đánh giá
    const answered = await this.prisma.answer.count({
      where: {
        questionId: explanation.questionId,
        selectedOption: explanation.selectedOption,
        attempt: { userId, status: AttemptStatus.SUBMITTED },
      },
    });
    if (answered === 0) throw new ForbiddenException('Bạn không thể đánh giá lời giải thích này');

    await this.prisma.$transaction(async (tx) => {
      // Khóa dòng để đếm lại không bị lệch khi nhiều người bấm cùng lúc
      await tx.$queryRaw`SELECT id FROM ai_explanations WHERE id = ${explanationId}::uuid FOR UPDATE`;
      await tx.aiExplanationFeedback.upsert({
        where: { explanationId_userId: { explanationId, userId } },
        update: { helpful },
        create: { explanationId, userId, helpful },
      });
      const [helpfulCount, notHelpfulCount] = await Promise.all([
        tx.aiExplanationFeedback.count({ where: { explanationId, helpful: true } }),
        tx.aiExplanationFeedback.count({ where: { explanationId, helpful: false } }),
      ]);
      await tx.aiExplanation.update({
        where: { id: explanationId },
        data: { helpfulCount, notHelpfulCount },
      });
    });
    return { helpful };
  }
}
