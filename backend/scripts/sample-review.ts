// Lấy mẫu câu sinh tự động để chấm tay: npm run review:sample -- <file-json> [phần-trăm]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { toCsv } from '../src/ai/evaluation.js';
import { parseImportFile } from '../src/questions/import-validator.js';
import { outputFileName } from '../src/questions/question-generation.js';
import {
  DEFAULT_REVIEW_PERCENT,
  REVIEW_COLUMNS,
  buildReviewRows,
  sampleSize,
} from '../src/questions/sample-review.js';

const filePath = process.argv[2];
const percent = Number(process.argv[3] ?? DEFAULT_REVIEW_PERCENT);
if (!filePath) {
  console.error('Cách dùng: npm run review:sample -- <file-json> [phần-trăm, mặc định 25]');
  process.exit(1);
}
try {
  sampleSize(1, percent);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const { items, errors } = parseImportFile(readFileSync(filePath, 'utf8').replace(/^﻿/, ''));
if (errors.length > 0) {
  console.error(`File không hợp lệ, có ${errors.length} lỗi:`);
  for (const error of errors) console.error(`  Dòng ${error.line}: ${error.message}`);
  process.exit(1);
}
if (items.length === 0) {
  console.error('File không có câu nào.');
  process.exit(1);
}

const dir = join('..', 'data', 'review');
const output = join(dir, outputFileName(new Date()).replace(/\.json$/, '.csv'));
// Không ghi đè vì file cũ có thể đã được chấm
if (existsSync(output)) {
  console.error(`${output} đã tồn tại. Đổi tên hoặc xóa file đó rồi chạy lại.`);
  process.exit(1);
}

const rows = buildReviewRows(items, basename(filePath, extname(filePath)), percent);
mkdirSync(dir, { recursive: true });
writeFileSync(output, toCsv(rows, REVIEW_COLUMNS));
console.log(`File có ${items.length} câu, lấy ${rows.length} câu (${percent}%) ra ${output}.`);
console.log('Điền Y hoặc N vào dap_an_dung, ngu_phap_dung, chu_de_dung; ghi chú vào ghi_chu.');
