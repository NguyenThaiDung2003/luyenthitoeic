import { OptionKey, type PrismaClient } from '../generated/prisma/client.js';
import { EXPLAIN_ANSWER_JSON_SCHEMA, type Explanation, parseExplainAnswer } from './explanation.schema.js';
import { type GeminiClient, GeminiError, type GeminiUsage } from './gemini.client.js';

export const EXPLAIN_PROMPT_VERSION = 'explain-answer';
// Mặc định của chế độ đồng bộ chừa lại vài lượt trong 20 lượt mỗi ngày của gói miễn phí
export const DEFAULT_SYNC_LIMIT = 15;
// Một job Batch gửi nội tuyến phải dưới 20 MB; 200 yêu cầu chỉ vài trăm KB
export const DEFAULT_BATCH_LIMIT = 200;
export const MAX_SYNC_TRIES = 2;

const OPTION_KEYS = Object.values(OptionKey);

export interface Pair {
  questionId: string;
  selectedOption: OptionKey;
}

export const pairKey = (pair: Pair) => `${pair.questionId}:${pair.selectedOption}`;

export interface QuestionForExplain {
  id: string;
  part: string;
  content: string;
  options: string[];
  correctOption: OptionKey;
  explanation: string | null;
  topic: { name: string };
  passage: { title: string; content: string } | null;
}

// Mỗi câu có ba cặp (câu, đáp án sai). Bỏ cặp đã có lời giải thích ở bất kỳ trạng thái hay phiên bản prompt nào,
// và cặp đang nằm trong job Batch chưa xong, để chạy lại không tạo yêu cầu trùng.
export function findMissing(
  questions: readonly Pick<QuestionForExplain, 'id' | 'correctOption'>[],
  existing: readonly Pair[],
  inFlight: readonly Pair[] = [],
): Pair[] {
  const skip = new Set([...existing, ...inFlight].map(pairKey));
  return questions.flatMap((question) =>
    OPTION_KEYS.filter((key) => key !== question.correctOption)
      .map((selectedOption) => ({ questionId: question.id, selectedOption }))
      .filter((pair) => !skip.has(pairKey(pair))),
  );
}

export function buildExplainPrompt(template: string, question: QuestionForExplain, selectedOption: OptionKey) {
  const input = {
    part: question.part,
    topic: question.topic.name,
    passage: question.passage,
    question: question.content,
    options: question.options,
    correctOption: question.correctOption,
    selectedOption,
    preparedExplanation: question.explanation,
  };
  return `${template.trim()}\n\nDữ liệu:\n\`\`\`json\n${JSON.stringify(input, null, 2)}\n\`\`\``;
}

export interface GenerationOptions {
  mode: 'batch' | 'sync';
  template: string;
  model: string;
  limit?: number;
  dryRun?: boolean;
  delayMs?: number;
  log?: (message: string) => void;
}

export interface GenerationSummary {
  missing: number;
  saved: number;
  failed: number;
  submitted: number;
  pendingJobs: number;
  usage: { inputTokens: number; outputTokens: number };
  stoppedByQuota: boolean;
}

// Token ra gồm cả token suy nghĩ vì Gemini tính phí như nhau
const tokens = (usage?: GeminiUsage) => ({
  inputTokens: usage?.promptTokens ?? 0,
  outputTokens: (usage?.outputTokens ?? 0) + (usage?.thoughtTokens ?? 0),
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runExplanationGeneration(
  prisma: PrismaClient,
  client: Pick<GeminiClient, 'generateJsonWithUsage' | 'createBatch' | 'getBatch'>,
  options: GenerationOptions,
): Promise<GenerationSummary> {
  const log = options.log ?? (() => undefined);
  const summary: GenerationSummary = {
    missing: 0,
    saved: 0,
    failed: 0,
    submitted: 0,
    pendingJobs: 0,
    usage: { inputTokens: 0, outputTokens: 0 },
    stoppedByQuota: false,
  };

  const save = async (pair: Pair, content: Explanation, usage: GeminiUsage | undefined, model: string, promptVersion: string) => {
    const counted = tokens(usage);
    summary.usage.inputTokens += counted.inputTokens;
    summary.usage.outputTokens += counted.outputTokens;
    // Ràng buộc unique (câu, đáp án, phiên bản prompt) là lớp chặn trùng cuối cùng
    const { count } = await prisma.aiExplanation.createMany({
      data: [{ questionId: pair.questionId, selectedOption: pair.selectedOption, content, model, promptVersion, ...counted }],
      skipDuplicates: true,
    });
    summary.saved += count;
  };

  const questions = await prisma.question.findMany({
    where: { archivedAt: null },
    include: { topic: { select: { name: true } }, passage: { select: { title: true, content: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const byId = new Map(questions.map((question) => [question.id, question]));

  // Bước 1 (Batch): thu kết quả các job đã gửi ở lần chạy trước
  const openJobs = await prisma.aiBatchJob.findMany({ where: { finishedAt: null }, orderBy: { createdAt: 'asc' } });
  const inFlight: Pair[] = [];
  for (const job of openJobs) {
    const items = job.items as unknown as (Pair & { key: string })[];
    if (options.dryRun) {
      inFlight.push(...items);
      summary.pendingJobs += 1;
      continue;
    }
    const result = await client.getBatch(job.name);
    if (!result.done) {
      log(`Job ${job.name} đang ở trạng thái ${result.state}, chạy lại sau để thu kết quả.`);
      await prisma.aiBatchJob.update({ where: { id: job.id }, data: { state: result.state } });
      inFlight.push(...items);
      summary.pendingJobs += 1;
      continue;
    }
    const byKey = new Map(result.responses.map((response) => [response.key, response]));
    for (const item of items) {
      const response = byKey.get(item.key);
      const content = response?.text ? parseExplainAnswer(response.text) : null;
      if (!content) {
        summary.failed += 1;
        log(`  Bỏ ${item.key}: ${response?.error ?? (response ? 'sai định dạng' : 'không có kết quả')}`);
        continue;
      }
      await save(item, content, response?.usage, job.model, job.promptVersion);
    }
    await prisma.aiBatchJob.update({
      where: { id: job.id },
      data: { state: result.state, finishedAt: new Date() },
    });
    log(`Job ${job.name} kết thúc (${result.state}), đã đọc ${result.responses.length} kết quả.`);
  }

  const existing = await prisma.aiExplanation.findMany({ select: { questionId: true, selectedOption: true } });
  const missing = findMissing(questions, existing, inFlight);
  summary.missing = missing.length;
  const limit = options.limit ?? (options.mode === 'sync' ? DEFAULT_SYNC_LIMIT : DEFAULT_BATCH_LIMIT);
  const chosen = missing.slice(0, limit);
  if (options.dryRun || chosen.length === 0) return summary;

  const prompt = (pair: Pair) => {
    const question = byId.get(pair.questionId);
    if (!question) throw new Error(`Không tìm thấy câu ${pair.questionId}`);
    return buildExplainPrompt(options.template, question, pair.selectedOption);
  };

  // Bước 2 (Batch): gửi một job mới cho các cặp còn thiếu
  if (options.mode === 'batch') {
    const items = chosen.map((pair) => ({ key: pairKey(pair), ...pair }));
    const result = await client.createBatch(
      items.map((item) => ({ key: item.key, prompt: prompt(item) })),
      EXPLAIN_ANSWER_JSON_SCHEMA,
      { model: options.model, displayName: `${EXPLAIN_PROMPT_VERSION}-${items.length}` },
    );
    await prisma.aiBatchJob.create({
      data: {
        name: result.name,
        model: options.model,
        promptVersion: EXPLAIN_PROMPT_VERSION,
        state: result.state,
        items,
      },
    });
    summary.submitted = items.length;
    summary.pendingJobs += 1;
    log(`Đã gửi job ${result.name} gồm ${items.length} yêu cầu. Chạy lại lệnh sau để thu kết quả.`);
    return summary;
  }

  // Chế độ đồng bộ: gọi từng cặp, dừng khi hết hạn mức
  for (const [index, pair] of chosen.entries()) {
    if (index > 0 && options.delayMs) await sleep(options.delayMs);
    let done = false;
    for (let attempt = 0; attempt < MAX_SYNC_TRIES && !done; attempt += 1) {
      try {
        const { text, usage } = await client.generateJsonWithUsage(prompt(pair), EXPLAIN_ANSWER_JSON_SCHEMA, {
          model: options.model,
          timeoutMs: 60_000,
        });
        const content = parseExplainAnswer(text);
        if (content) {
          await save(pair, content, usage, options.model, EXPLAIN_PROMPT_VERSION);
          done = true;
        } else {
          // Lần sai định dạng vẫn tốn token nên vẫn cộng vào tổng
          const counted = tokens(usage);
          summary.usage.inputTokens += counted.inputTokens;
          summary.usage.outputTokens += counted.outputTokens;
        }
      } catch (error) {
        if (error instanceof GeminiError && error.kind === 'quota_exceeded') {
          summary.stoppedByQuota = true;
          log('Hết hạn mức (429), dừng. Các bản đã sinh vẫn được lưu.');
          return summary;
        }
        if (!(error instanceof GeminiError) || error.kind === 'not_configured') throw error;
      }
    }
    if (!done) {
      summary.failed += 1;
      log(`  Bỏ ${pairKey(pair)} sau ${MAX_SYNC_TRIES} lần thử.`);
    }
  }
  return summary;
}
