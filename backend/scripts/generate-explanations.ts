// Sinh sẵn lời giải thích AI cho mọi cặp (câu, đáp án sai) còn thiếu, lưu PENDING để giáo viên duyệt.
// npm run generate:explanations -- [--sync] [--limit N] [--dry-run]
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync } from 'node:fs';
import { EXPLAIN_PROMPT_VERSION, runExplanationGeneration } from '../src/ai/explanation-generation.js';
import { GeminiClient, GeminiError } from '../src/ai/gemini.client.js';
import { loadPrompt } from '../src/ai/request-explanation.js';
import { PrismaClient } from '../src/generated/prisma/client.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const limitIndex = args.indexOf('--limit');
const limit = limitIndex >= 0 ? Number(args[limitIndex + 1]) : undefined;
if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
  console.error('--limit phải là số nguyên dương');
  process.exit(1);
}

const mode = flag('--sync') ? 'sync' : 'batch';
const model = process.env.GEMINI_GENERATION_MODEL || process.env.GEMINI_MODEL || '';
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

try {
  const summary = await runExplanationGeneration(prisma, new GeminiClient(), {
    mode,
    model,
    limit,
    dryRun: flag('--dry-run'),
    template: loadPrompt(EXPLAIN_PROMPT_VERSION),
    delayMs: Number(process.env.EXPLANATION_GEN_DELAY_MS ?? 5000),
    log: (message) => console.log(message),
  });
  console.log(`\nChế độ: ${mode}${flag('--dry-run') ? ' (chạy thử, không gọi AI)' : ''}, model: ${model || '(chưa cấu hình)'}`);
  console.log(`Cặp (câu, đáp án sai) còn thiếu: ${summary.missing}`);
  console.log(`Đã lưu PENDING: ${summary.saved}, lỗi: ${summary.failed}, đã gửi Batch: ${summary.submitted}, job chưa xong: ${summary.pendingJobs}`);
  console.log(`Token vào: ${summary.usage.inputTokens}, token ra (gồm suy nghĩ): ${summary.usage.outputTokens}`);
} catch (error) {
  if (error instanceof GeminiError) {
    console.error(`Gọi Gemini thất bại: ${error.message}`);
    if (mode === 'batch') console.error('Nếu khóa không dùng được Batch API, chạy lại với --sync.');
    process.exitCode = 1;
  } else {
    throw error;
  }
} finally {
  await prisma.$disconnect();
}
