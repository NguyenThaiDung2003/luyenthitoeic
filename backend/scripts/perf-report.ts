// Xuất kết quả đo: npm run perf:report -- <summary.json> [server.json]
// Ghi docs/perf-results.md và report/tables/perf.tex
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { buildPerfRows, readServerInfo, renderPerfLatex, renderPerfMarkdown } from '../src/perf/perf-report.js';

const summaryFile = process.argv[2];
if (!summaryFile) {
  console.error('Cách dùng: npm run perf:report -- <summary.json> [server.json, mặc định ../perf/server.json]');
  process.exit(1);
}
const serverFile = process.argv[3] ?? join('..', 'perf', 'server.json');
// Cho phép ghi ra thư mục khác khi chạy thử, mặc định là thư mục gốc repo
const outRoot = process.env.PERF_OUT_DIR ?? '..';

const rows = buildPerfRows(readFileSync(summaryFile, 'utf8'));
if (rows.length === 0) {
  console.error('File không có chỉ số theo kịch bản và thao tác; kiểm tra đã chạy k6 với --summary-export.');
  process.exit(1);
}
const server = readServerInfo(readFileSync(serverFile, 'utf8'));
const meta = { server, source: basename(summaryFile) };

mkdirSync(join(outRoot, 'docs'), { recursive: true });
mkdirSync(join(outRoot, 'report', 'tables'), { recursive: true });
writeFileSync(join(outRoot, 'docs', 'perf-results.md'), renderPerfMarkdown(rows, meta));
writeFileSync(join(outRoot, 'report', 'tables', 'perf.tex'), renderPerfLatex(rows, meta));
for (const row of rows) {
  console.log(
    `${row.scenario} ${row.op}: ${row.requests} yêu cầu, p50 ${row.p50.toFixed(0)} ms, p95 ${row.p95.toFixed(0)} ms, lỗi ${(row.errorRate * 100).toFixed(2)}%`,
  );
}
console.log(`Đã ghi ${join(outRoot, 'docs', 'perf-results.md')} và ${join(outRoot, 'report', 'tables', 'perf.tex')}.`);
