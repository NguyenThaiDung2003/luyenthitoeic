// Nạp gói ngân hàng câu hỏi và lời giải thích đã duyệt: npm run import:bank -- <đường-dẫn-file>
// Chạy lại nhiều lần không tạo bản trùng
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync, readFileSync } from 'node:fs';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { importExplanations, importQuestions, parseBankFile } from '../src/questions/question-bank.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const filePath = process.argv[2];
if (!filePath) {
  console.error('Cách dùng: npm run import:bank -- <đường-dẫn-file>');
  process.exit(1);
}

const { bank, errors } = parseBankFile(readFileSync(filePath, 'utf8'));
if (!bank) {
  console.error(`File không hợp lệ, chưa nạp gì. Có ${errors.length} lỗi:`);
  for (const error of errors) console.error(`  ${error}`);
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Một giao dịch cho cả câu hỏi và lời giải thích: lỗi giữa chừng thì không nạp gì
const result = await prisma.$transaction(
  async (tx) => ({
    questions: await importQuestions(tx, bank.questions),
    explanations: await importExplanations(tx, bank.explanations),
  }),
  { timeout: 120_000 },
);

console.log(
  `Câu hỏi: nạp ${result.questions.created}, bỏ qua ${result.questions.skipped} câu đã có. ` +
    `Lời giải thích đã duyệt: nạp ${result.explanations.created}, bỏ qua ${result.explanations.skipped} bản đã có.`,
);
await prisma.$disconnect();
