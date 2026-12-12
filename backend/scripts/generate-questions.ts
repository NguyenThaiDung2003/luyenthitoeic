// Sinh câu hỏi TOEIC Reading từ văn bản nguồn mở, ghi ra data/generated/<ngày>.json.
// Không ghi CSDL: giáo viên duyệt file rồi nạp bằng npm run import:questions.
// Cách dùng: npm run generate:questions -- <file-cấu-hình>
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GeminiClient, GeminiError, type GeminiUsage } from '../src/ai/gemini.client.js';
import { loadPrompt } from '../src/ai/request-explanation.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { ImportQuestion } from '../src/questions/import-validator.js';
import {
  type CorpusDoc,
  type Fingerprint,
  buildGenerationPrompt,
  fingerprint,
  generationSchema,
  outputFileName,
  parseCorpusFile,
  parseGenerationConfig,
  planBatches,
  removeDuplicates,
  sumUsage,
  toImportQuestions,
  validateBatchOutput,
} from '../src/questions/question-generation.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const DATA_DIR = join(process.cwd(), '..', 'data');
const CORPUS_DIR = join(DATA_DIR, 'corpus');
const OUTPUT_DIR = join(DATA_DIR, 'generated');
const MODEL = process.env.GEMINI_GENERATION_MODEL || 'gemini-3.5-flash';
// Giãn cách các lần gọi để không vượt hạn mức của gói miễn phí
const DELAY_MS = Number(process.env.QUESTION_GEN_DELAY_MS ?? 5000);
// Đầu ra sai định dạng thì thử lại một lần
const MAX_TRIES = 2;
// Đoạn văn Part 6, 7 dài nên cho mô hình nhiều thời gian hơn API giải thích
const TIMEOUT_MS = 60_000;

const configPath = process.argv[2];
if (!configPath) {
  console.error('Cách dùng: npm run generate:questions -- <file-cấu-hình>');
  process.exit(1);
}
if (!process.env.GEMINI_API_KEY) {
  console.error('Thiếu GEMINI_API_KEY');
  process.exit(1);
}

// Văn bản nguồn: chỉ đọc file .txt, bỏ file có dòng nguồn hoặc giấy phép không hợp lệ
const corpus: CorpusDoc[] = [];
for (const name of existsSync(CORPUS_DIR) ? readdirSync(CORPUS_DIR).sort() : []) {
  if (!name.endsWith('.txt')) continue;
  const { doc, error } = parseCorpusFile(name, readFileSync(join(CORPUS_DIR, name), 'utf8'));
  if (doc) corpus.push(doc);
  else console.warn(`Bỏ qua ${error}`);
}
if (corpus.length === 0) {
  console.error(`Không có văn bản nguồn hợp lệ trong ${CORPUS_DIR}`);
  process.exit(1);
}

// CSDL chỉ dùng để đọc topics và câu hỏi đã có
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const topics = (await prisma.topic.findMany({ select: { name: true } })).map((topic) => topic.name);
const dbQuestions = await prisma.question.findMany({
  select: { content: true, options: true, passage: { select: { title: true, content: true } } },
});
await prisma.$disconnect();

const parsed = parseGenerationConfig(JSON.parse(readFileSync(configPath, 'utf8').replace(/^﻿/, '')), topics);
if (!parsed.config) {
  console.error('Cấu hình không hợp lệ:');
  for (const error of parsed.errors) console.error(`  ${error}`);
  process.exit(1);
}

// Dữ liệu so trùng: câu trong CSDL, câu mẫu và mọi file đã sinh trước đó
const readJsonArray = (path: string) => {
  const data: unknown = JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''));
  return Array.isArray(data) ? (data as ImportQuestion[]) : [];
};
const existing: Fingerprint[] = dbQuestions.map((question) =>
  fingerprint({ question: question.content, options: question.options, passage: question.passage ?? undefined }),
);
const samplePath = join(DATA_DIR, 'sample-questions.json');
if (existsSync(samplePath)) existing.push(...readJsonArray(samplePath).map(fingerprint));
mkdirSync(OUTPUT_DIR, { recursive: true });
for (const name of readdirSync(OUTPUT_DIR)) {
  if (name.endsWith('.json')) existing.push(...readJsonArray(join(OUTPUT_DIR, name)).map(fingerprint));
}

const outputPath = join(OUTPUT_DIR, outputFileName(new Date()));
const output = existsSync(outputPath) ? readJsonArray(outputPath) : [];
const template = loadPrompt('generate-question');
const client = new GeminiClient();
const batches = planBatches(parsed.config, corpus);

let usage: GeminiUsage = { promptTokens: 0, outputTokens: 0, thoughtTokens: 0, totalTokens: 0 };
let generated = 0;
let invalid = 0;
let duplicated = 0;
let quotaExceeded = false;
const pool = [...existing];

console.log(`Model ${MODEL}, ${batches.length} lô, ${corpus.length} văn bản nguồn.`);
for (const batch of batches) {
  const label = `Lô ${batch.index + 1}/${batches.length} (${batch.part}, ${batch.questionCount} câu, ${batch.corpus.name})`;
  const prompt = buildGenerationPrompt(template, batch, topics);
  let accepted: ImportQuestion[] | null = null;
  let lastErrors: string[] = [];

  for (let attempt = 0; attempt < MAX_TRIES && !accepted; attempt += 1) {
    try {
      const result = await client.generateJsonWithUsage(prompt, generationSchema(batch.part), {
        model: MODEL,
        timeoutMs: TIMEOUT_MS,
        // Nhiệt độ cao hơn API giải thích để câu hỏi đa dạng
        temperature: 0.8,
      });
      usage = sumUsage(usage, result.usage);
      const { items, error } = toImportQuestions(result.text, batch, MODEL);
      lastErrors = error ? [error] : validateBatchOutput(items ?? [], batch, topics);
      if (lastErrors.length === 0) accepted = items ?? [];
    } catch (error) {
      if (error instanceof GeminiError && error.kind === 'quota_exceeded') {
        quotaExceeded = true;
        break;
      }
      lastErrors = [(error as Error).message];
    }
  }
  if (quotaExceeded) break;

  if (!accepted) {
    invalid += batch.questionCount;
    console.warn(`${label}: lỗi, bỏ cả lô`);
    for (const error of lastErrors.slice(0, 5)) console.warn(`    ${error}`);
  } else {
    // Part 5 xét trùng từng câu; Part 6, 7 xét trọn đoạn văn
    const groups = batch.part === 'PART_5' ? accepted.map((item) => [item]) : [accepted];
    const { kept, duplicates } = removeDuplicates(groups, pool);
    const keptItems = kept.flat();
    pool.push(...keptItems.map(fingerprint));
    output.push(...keptItems);
    generated += keptItems.length;
    duplicated += duplicates.length;
    console.log(`${label}: nhận ${keptItems.length}, trùng ${duplicates.length}`);
  }
  // Ghi sau mỗi lô để dừng giữa chừng vẫn giữ được phần đã sinh
  writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
}

console.log('');
console.log(`Đã sinh ${generated} câu, lỗi ${invalid} câu, trùng ${duplicated} câu.`);
console.log(
  `Token: vào ${usage.promptTokens}, ra ${usage.outputTokens}, suy nghĩ ${usage.thoughtTokens}, tổng ${usage.totalTokens}.`,
);
console.log(`File: ${outputPath} (${output.length} câu)`);
if (quotaExceeded) console.log('Đã dừng vì hết hạn mức Gemini. Chạy lại sau khi hạn mức được cấp lại.');
process.exitCode = quotaExceeded ? 1 : 0;
