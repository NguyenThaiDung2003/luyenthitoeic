import { buildEvalPrompt, type EvalConfig, type EvalProgress, pendingTasks, resultKey } from './eval-ab.js';
import type { QuestionForExplain } from './explanation-generation.js';
import { EXPLAIN_ANSWER_JSON_SCHEMA, parseExplainAnswer } from './explanation.schema.js';
import { type GeminiClient, GeminiError } from './gemini.client.js';

// Đầu ra sai định dạng thì thử lại, quá số lần này thì ghi là thất bại
export const MAX_EVAL_TRIES = 2;

export interface EvalRunOptions {
  templates: Record<EvalConfig, string>;
  delayMs?: number;
  // Gọi sau mỗi kết quả để ghi tiến độ ra file
  save: (progress: EvalProgress) => void | Promise<void>;
  log?: (message: string) => void;
}

export interface EvalRunSummary {
  generated: number;
  formatFailures: number;
  // Lỗi mạng hay máy chủ: không ghi vào tiến độ, lần chạy sau thử lại
  unavailable: number;
  remaining: number;
  stoppedByQuota: boolean;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Sinh lời giải thích cho các cặp chưa xong. Không ghi gì vào CSDL; kết quả chỉ nằm trong tiến độ.
export async function runEvalGeneration(
  client: Pick<GeminiClient, 'generateJsonWithUsage'>,
  questions: ReadonlyMap<string, QuestionForExplain>,
  progress: EvalProgress,
  options: EvalRunOptions,
): Promise<EvalRunSummary> {
  const log = options.log ?? (() => {});
  const summary: EvalRunSummary = { generated: 0, formatFailures: 0, unavailable: 0, remaining: 0, stoppedByQuota: false };
  const tasks = pendingTasks(progress);

  for (const [index, { pair, config }] of tasks.entries()) {
    const key = resultKey(pair, config);
    const question = questions.get(pair.questionId);
    if (!question) {
      progress.results[key] = { failed: true, reason: 'câu hỏi không còn trong CSDL' };
      await options.save(progress);
      continue;
    }
    if (index > 0 && options.delayMs) await sleep(options.delayMs);

    const prompt = buildEvalPrompt(config, options.templates[config], question, pair.selectedOption);
    try {
      let saved = false;
      for (let attempt = 0; attempt < MAX_EVAL_TRIES && !saved; attempt += 1) {
        const { text, usage } = await client.generateJsonWithUsage(prompt, EXPLAIN_ANSWER_JSON_SCHEMA, {
          model: progress.model,
        });
        const content = parseExplainAnswer(text);
        if (!content) continue;
        // Token ra gồm cả token suy nghĩ vì Gemini tính phí như nhau
        progress.results[key] = {
          content,
          inputTokens: usage.promptTokens,
          outputTokens: usage.outputTokens + usage.thoughtTokens,
        };
        saved = true;
      }
      if (saved) {
        summary.generated += 1;
      } else {
        progress.results[key] = { failed: true, reason: 'sai định dạng' };
        summary.formatFailures += 1;
        log(`  ${key}: sai định dạng sau ${MAX_EVAL_TRIES} lần`);
      }
      await options.save(progress);
    } catch (error) {
      if (error instanceof GeminiError && error.kind === 'quota_exceeded') {
        summary.stoppedByQuota = true;
        break;
      }
      summary.unavailable += 1;
      log(`  ${key}: ${(error as Error).message}`);
    }
  }
  summary.remaining = pendingTasks(progress).length;
  return summary;
}
