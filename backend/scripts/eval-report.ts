// Tổng hợp điểm chấm mù theo cấu hình: npm run eval:report -- <file-csv> [file-khoa]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  computeEvalReport,
  type EvalKey,
  readPricing,
  renderLatexTable,
  renderMarkdown,
} from '../src/ai/eval-ab.js';

const csvFile = process.argv[2];
if (!csvFile) {
  console.error('Cách dùng: npm run eval:report -- <file-csv> [file-khoa, mặc định <tên>.key.json cạnh file CSV]');
  process.exit(1);
}
const keyFile = process.argv[3] ?? csvFile.replace(/\.csv$/i, '.key.json');
if (!existsSync(keyFile)) {
  console.error(`Không tìm thấy file khóa ${keyFile}`);
  process.exit(1);
}

const pricingFile = join('..', 'data', 'eval', 'pricing.json');
const pricing = existsSync(pricingFile) ? readPricing(readFileSync(pricingFile, 'utf8')) : null;
if (!pricing) console.warn(`Chưa có giá trong ${pricingFile}; cột chi phí ghi "chưa có giá".`);

const key = JSON.parse(readFileSync(keyFile, 'utf8')) as EvalKey;
const report = computeEvalReport(readFileSync(csvFile, 'utf8'), key, pricing);
const source = basename(csvFile);

const tableDir = join('..', 'report', 'tables');
mkdirSync(tableDir, { recursive: true });
writeFileSync(join(tableDir, 'eval.tex'), renderLatexTable(report, { source, model: key.model }));
const today = new Date().toISOString().slice(0, 10);
writeFileSync(join('..', 'docs', 'eval-results.md'), renderMarkdown(report, { source, key, pricing, date: today }));

for (const item of report.configs) {
  console.log(`Cấu hình ${item.config}: chấm ${item.rated}/${item.generated} lời giải thích.`);
}
console.log('Đã ghi report/tables/eval.tex và docs/eval-results.md.');
if (report.errors.length > 0) {
  console.error(`\nBỏ qua ${report.errors.length} dòng:`);
  for (const error of report.errors) console.error(`  ${error}`);
  process.exitCode = 1;
}
