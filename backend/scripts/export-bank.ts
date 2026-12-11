// Xuất ngân hàng câu hỏi và lời giải thích đã duyệt ra file: npm run export:bank [-- <đường-dẫn-file>]
// Mặc định ghi data/bank/<ngày>.json; nạp vào CSDL khác bằng npm run import:bank
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ExplanationStatus, PrismaClient } from '../src/generated/prisma/client.js';
import type { Explanation } from '../src/ai/explanation.schema.js';
import { BANK_VERSION, type QuestionBank } from '../src/questions/question-bank.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const today = new Date().toISOString().slice(0, 10);
const outPath = process.argv[2] ?? `../data/bank/${today}.json`;

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const questions = await prisma.question.findMany({
  where: { archivedAt: null },
  orderBy: { createdAt: 'asc' },
  include: { topic: true, passage: true },
});
// import:questions bắt buộc có giải thích soạn sẵn, câu thiếu thì không xuất được
const missing = questions.filter((question) => !question.explanation?.trim());
const exportable = questions.filter((question) => question.explanation?.trim());

const explanations = await prisma.aiExplanation.findMany({
  where: { status: ExplanationStatus.APPROVED, question: { archivedAt: null, explanation: { not: null } } },
  orderBy: { createdAt: 'asc' },
  include: { question: { include: { passage: true } } },
});

const bank: QuestionBank = {
  version: BANK_VERSION,
  exportedAt: new Date().toISOString(),
  questions: exportable.map((question) => ({
    part: question.part,
    question: question.content,
    options: question.options,
    correct: question.correctOption,
    topic: question.topic.name,
    difficulty: question.difficulty,
    explanation: question.explanation ?? '',
    source: question.source,
    license: question.license,
    ...(question.passage
      ? { passage: { title: question.passage.title, content: question.passage.content } }
      : {}),
  })),
  explanations: explanations.map((item) => ({
    question: item.question.content,
    passageTitle: item.question.passage?.title ?? null,
    selectedOption: item.selectedOption,
    content: item.content as unknown as Explanation,
    model: item.model,
    promptVersion: item.promptVersion,
    inputTokens: item.inputTokens,
    outputTokens: item.outputTokens,
    reviewedAt: item.reviewedAt?.toISOString() ?? null,
  })),
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(bank, null, 2)}\n`);
console.log(`Đã xuất ${bank.questions.length} câu và ${bank.explanations.length} lời giải thích đã duyệt vào ${outPath}.`);
if (missing.length > 0) {
  console.warn(`Bỏ qua ${missing.length} câu thiếu giải thích soạn sẵn (cùng các lời giải thích của chúng).`);
}
await prisma.$disconnect();
