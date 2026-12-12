// Nạp câu hỏi từ file JSON: npm run import:questions -- <đường-dẫn-file>
import { PrismaPg } from '@prisma/adapter-pg';
import { existsSync, readFileSync } from 'node:fs';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { parseImportFile } from '../src/questions/import-validator.js';
import { importQuestions } from '../src/questions/question-bank.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const filePath = process.argv[2];
if (!filePath) {
  console.error('Cách dùng: npm run import:questions -- <đường-dẫn-file>');
  process.exit(1);
}

const { items, errors } = parseImportFile(readFileSync(filePath, 'utf8').replace(/^﻿/, ''));
if (errors.length > 0) {
  console.error(`File không hợp lệ, chưa nạp câu nào. Có ${errors.length} lỗi:`);
  for (const error of errors) console.error(`  Dòng ${error.line}: ${error.message}`);
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Giao dịch toàn bộ: lỗi giữa chừng thì không nạp câu nào
const { created, skipped } = await prisma.$transaction((tx) => importQuestions(tx, items));

console.log(`Đã nạp ${created} câu, bỏ qua ${skipped} câu đã có.`);
await prisma.$disconnect();
