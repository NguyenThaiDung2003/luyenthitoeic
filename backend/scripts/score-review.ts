// Tính tỷ lệ lỗi từ CSV đã chấm và ghi vào docs/data-quality.md: npm run review:score -- <file-csv>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  CRITERION_LABELS,
  REVIEW_CRITERIA,
  formatRate,
  renderQualitySection,
  scoreReview,
  upsertQualitySection,
} from '../src/questions/sample-review.js';
import { outputFileName } from '../src/questions/question-generation.js';

const filePath = process.argv[2];
if (!filePath) {
  console.error('Cách dùng: npm run review:score -- <file-csv>');
  process.exit(1);
}

const result = scoreReview(readFileSync(filePath, 'utf8'));
if (result.overall.total === 0) {
  console.error('Chưa có dòng nào chấm hợp lệ, không ghi tài liệu.');
  for (const error of result.errors) console.error(`  ${error}`);
  process.exit(1);
}

console.log(['Phạm vi', 'Số câu', ...REVIEW_CRITERIA.map((name) => CRITERION_LABELS[name]), 'Có lỗi'].join(' | '));
const print = (label: string, stats: typeof result.overall) =>
  console.log(
    [
      label,
      stats.total,
      ...REVIEW_CRITERIA.map((name) => formatRate(stats.criteria[name])),
      formatRate(stats.anyError),
    ].join(' | '),
  );
print('Tất cả', result.overall);
for (const part of Object.keys(result.byPart).sort()) print(part, result.byPart[part]);

const fileName = basename(filePath);
const docPath = join('..', 'docs', 'data-quality.md');
const doc = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';
const section = renderQualitySection(fileName, result, outputFileName(new Date()).replace(/\.json$/, ''));
writeFileSync(docPath, upsertQualitySection(doc, section, fileName));
console.log(`\nĐã ghi kết quả vào ${docPath}.`);

if (result.errors.length > 0) {
  console.error(`\nBỏ qua ${result.skipped} dòng:`);
  for (const error of result.errors) console.error(`  ${error}`);
  process.exitCode = 1;
}
