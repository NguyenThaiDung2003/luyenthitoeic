// Tính SUS và thống kê bảng hỏi người dùng thử: npm run user-test:report -- <file-csv-tu-google-form>
// Ghi docs/user-test/ket-qua.md và report/tables/user-test.tex
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseCsv } from '../src/ai/evaluation.js';
import {
  parseResponses,
  renderUserTestLatex,
  renderUserTestMarkdown,
  summarize,
} from '../src/user-test/user-test-report.js';

const csvFile = process.argv[2];
if (!csvFile) {
  console.error('Cách dùng: npm run user-test:report -- <file-csv-tu-google-form>');
  process.exit(1);
}
// Cho phép ghi ra thư mục khác khi chạy thử, mặc định là thư mục gốc repo
const outRoot = process.env.USER_TEST_OUT_DIR ?? '..';

let parsed;
try {
  parsed = parseResponses(parseCsv(readFileSync(csvFile, 'utf8')));
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
for (const warning of parsed.warnings) console.error(`Cảnh báo: ${warning}`);
if (parsed.responses.length === 0) {
  console.error('CSV không có phiếu trả lời nào.');
  process.exit(1);
}

const summary = summarize(parsed.responses);
const meta = { source: basename(csvFile), date: new Date().toLocaleDateString('sv-SE') };
mkdirSync(join(outRoot, 'docs', 'user-test'), { recursive: true });
mkdirSync(join(outRoot, 'report', 'tables'), { recursive: true });
writeFileSync(join(outRoot, 'docs', 'user-test', 'ket-qua.md'), renderUserTestMarkdown(summary, meta));
writeFileSync(join(outRoot, 'report', 'tables', 'user-test.tex'), renderUserTestLatex(summary, meta));

const { sus } = summary;
console.log(
  `${summary.totalResponses} phiếu, ${sus.n} phiếu đủ 10 câu SUS. SUS trung bình ${sus.mean?.toFixed(1) ?? '–'}, độ lệch chuẩn ${sus.sd?.toFixed(1) ?? '–'}.`,
);
for (const item of summary.aiItems) {
  console.log(`${item.code}: trung bình ${item.mean?.toFixed(2) ?? '–'} (n = ${item.n})`);
}
console.log(
  `Đã ghi ${join(outRoot, 'docs', 'user-test', 'ket-qua.md')} và ${join(outRoot, 'report', 'tables', 'user-test.tex')}.`,
);
