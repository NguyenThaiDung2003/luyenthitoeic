// Sinh lời giải thích theo hai cấu hình A, B và xuất CSV chấm mù: npm run eval:export -- [số-cặp] [--model <tên>]
// Chạy lại sẽ đi tiếp từ file tiến độ chưa xuất, không gọi lại cặp đã xong.
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildBlindRows,
  DEFAULT_EVAL_PAIRS,
  EVAL_COLUMNS,
  EVAL_PROMPTS,
  type EvalProgress,
  selectBalancedPairs,
} from '../src/ai/eval-ab.js';
import { runEvalGeneration } from '../src/ai/eval-ab.runner.js';
import { toCsv } from '../src/ai/evaluation.js';
import { GeminiClient } from '../src/ai/gemini.client.js';
import { loadPrompt } from '../src/ai/request-explanation.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { outputFileName } from '../src/questions/question-generation.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const args = process.argv.slice(2);
const modelIndex = args.indexOf('--model');
const modelArg = modelIndex >= 0 ? args[modelIndex + 1] : undefined;
const countArg = args.find((arg, index) => !arg.startsWith('--') && index !== modelIndex + 1);
const count = Number(countArg ?? DEFAULT_EVAL_PAIRS);
if (!Number.isInteger(count) || count < 1) {
  console.error('Cách dùng: npm run eval:export -- [số-cặp, mặc định 60] [--model <tên>]');
  process.exit(1);
}

const client = new GeminiClient();
// Kiểm tra trước khi chọn mẫu để không để lại file tiến độ rỗng
if (!process.env.GEMINI_API_KEY) {
  console.error('Thiếu GEMINI_API_KEY');
  process.exit(1);
}
const dir = join('..', 'data', 'eval');
mkdirSync(dir, { recursive: true });

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const questions = await prisma.question.findMany({
  where: { archivedAt: null },
  include: { topic: { select: { name: true } }, passage: { select: { title: true, content: true } } },
});
await prisma.$disconnect();
const byId = new Map(questions.map((question) => [question.id, question]));

// Tìm file tiến độ chưa xuất để chạy tiếp; không có thì tạo mới theo ngày hôm nay
const unfinished = readdirSync(dir)
  .filter((name) => name.endsWith('.progress.json'))
  .sort()
  .find((name) => !existsSync(join(dir, name.replace('.progress.json', '.csv'))));
const stem = unfinished ? unfinished.replace('.progress.json', '') : outputFileName(new Date()).replace(/\.json$/, '');
const progressFile = join(dir, `${stem}.progress.json`);
const csvFile = join(dir, `${stem}.csv`);
const keyFile = join(dir, `${stem}.key.json`);

let progress: EvalProgress;
if (unfinished) {
  progress = JSON.parse(readFileSync(progressFile, 'utf8')) as EvalProgress;
  console.log(`Chạy tiếp ${progressFile}: ${progress.pairs.length} cặp, model ${progress.model}.`);
} else {
  // Không ghi đè file đã có vì có thể đã được chấm
  if (existsSync(csvFile)) {
    console.error(`${csvFile} đã tồn tại. Đổi tên hoặc xóa file đó rồi chạy lại.`);
    process.exit(1);
  }
  const model = modelArg ?? client.model;
  if (!model) {
    console.error('Thiếu GEMINI_MODEL hoặc tham số --model');
    process.exit(1);
  }
  const pairs = selectBalancedPairs(questions, count);
  if (pairs.length < count) {
    console.warn(`Ngân hàng chỉ có ${pairs.length} cặp (câu, đáp án sai), ít hơn ${count}; lấy hết.`);
  }
  progress = { createdAt: new Date().toISOString(), model, prompts: EVAL_PROMPTS, pairs, results: {} };
  writeFileSync(progressFile, JSON.stringify(progress, null, 2));
  console.log(`Đã chọn ${pairs.length} cặp, model ${model}. Tiến độ ghi ở ${progressFile}.`);
}

const summary = await runEvalGeneration(client, byId, progress, {
  templates: { A: loadPrompt(progress.prompts.A), B: loadPrompt(progress.prompts.B) },
  // Giãn cách các lần gọi để không vượt hạn mức của gói miễn phí
  delayMs: Number(process.env.AI_EVAL_DELAY_MS ?? 5000),
  save: (current) => writeFileSync(progressFile, JSON.stringify(current, null, 2)),
  log: console.log,
});
console.log(
  `Lần chạy này: sinh ${summary.generated}, sai định dạng ${summary.formatFailures}, lỗi kết nối ${summary.unavailable}, còn ${summary.remaining} lượt.`,
);

if (summary.remaining > 0) {
  if (summary.stoppedByQuota) console.log('Đã dừng vì hết hạn mức Gemini. Chạy lại lệnh này sau khi hạn mức được cấp lại.');
  else console.log('Chạy lại lệnh này để sinh nốt các lượt còn thiếu.');
  process.exitCode = 1;
} else {
  const { rows, key } = buildBlindRows(progress, byId);
  writeFileSync(csvFile, toCsv(rows, EVAL_COLUMNS));
  writeFileSync(keyFile, JSON.stringify(key, null, 2));
  // Tiến độ ghi rõ cấu hình của từng lời giải thích nên xóa đi, chỉ giữ file khóa
  rmSync(progressFile);
  console.log(`Đã xuất ${rows.length} dòng ra ${csvFile}, file khóa ${keyFile}.`);
  if (key.failures.length > 0) console.log(`${key.failures.length} lượt sinh thất bại, ghi trong file khóa.`);
  console.log('Chấm 1–5 vào dung_noi_dung, de_hieu, huu_ich; ghi chú vào ghi_chu. Không mở file khóa trước khi chấm xong.');
  console.log(`Sau khi chấm: npm run eval:report -- ${csvFile}`);
}
