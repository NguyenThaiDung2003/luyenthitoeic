// Sinh phụ lục danh sách ca kiểm thử: npm run report:tests -- <backend.json> <frontend.json>
// Hai file JSON lấy từ: npx vitest run --reporter=json --outputFile.json=<file> ở backend/ và frontend/
// Ghi report/tables/test-cases.tex
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectCases, renderTestCatalogLatex, splitCases, type VitestReport } from '../src/report/test-catalog.js';

const [backendFile, frontendFile] = process.argv.slice(2);
if (!backendFile || !frontendFile) {
  console.error('Cách dùng: npm run report:tests -- <backend.json> <frontend.json>');
  process.exit(1);
}
// Cho phép ghi ra thư mục khác khi chạy thử, mặc định là thư mục gốc repo
const outRoot = process.env.REPORT_OUT_DIR ?? '..';

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as VitestReport;
const cases = [...collectCases(read(backendFile), 'backend'), ...collectCases(read(frontendFile), 'frontend')];

let split;
try {
  split = splitCases(cases);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

const failed = cases.filter((item) => item.status !== 'passed');
const output = join(outRoot, 'report', 'tables', 'test-cases.tex');
mkdirSync(join(outRoot, 'report', 'tables'), { recursive: true });
writeFileSync(
  output,
  renderTestCatalogLatex(split.remaining, {
    date: new Date().toLocaleDateString('sv-SE'),
    excluded: split.inSection.length,
  }),
);
console.log(
  `${cases.length} ca (${failed.length} không đạt); ${split.inSection.length} ca thuộc mục 4.4, ${split.remaining.length} ca vào phụ lục.`,
);
console.log(`Đã ghi ${output}.`);
