import { parseCsv } from '../ai/evaluation.js';
import { pickRandom } from '../exams/pick-random.js';
import type { ImportQuestion } from './import-validator.js';

export const REVIEW_CRITERIA = ['dap_an_dung', 'ngu_phap_dung', 'chu_de_dung'] as const;
export type ReviewCriterion = (typeof REVIEW_CRITERIA)[number];

export const REVIEW_COLUMNS = [
  'id',
  'part',
  'topic',
  'doan_van',
  'cau_hoi',
  'lua_chon_a',
  'lua_chon_b',
  'lua_chon_c',
  'lua_chon_d',
  'dap_an',
  'giai_thich',
  ...REVIEW_CRITERIA,
  'ghi_chu',
] as const;

export const DEFAULT_REVIEW_PERCENT = 25;

// Làm tròn lên để file nhỏ vẫn có ít nhất một câu được chấm
export function sampleSize(total: number, percent: number) {
  if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
    throw new Error('Phần trăm lấy mẫu phải lớn hơn 0 và không quá 100');
  }
  if (total <= 0) return 0;
  return Math.max(1, Math.ceil((total * percent) / 100));
}

// Lấy mẫu theo từng câu; id gồm tên file và thứ tự trong file (đếm từ 1) để tra lại câu gốc
export function buildReviewRows(items: readonly ImportQuestion[], fileStem: string, percent: number) {
  const indexed = items.map((item, index) => ({ item, index }));
  const picked = pickRandom(indexed, sampleSize(items.length, percent)).sort((a, b) => a.index - b.index);
  return picked.map(({ item, index }): Record<string, string> => ({
    id: `${fileStem}#${index + 1}`,
    part: item.part,
    topic: item.topic,
    doan_van: item.passage ? `${item.passage.title}\n${item.passage.content}` : '',
    cau_hoi: item.question,
    lua_chon_a: item.options[0] ?? '',
    lua_chon_b: item.options[1] ?? '',
    lua_chon_c: item.options[2] ?? '',
    lua_chon_d: item.options[3] ?? '',
    dap_an: item.correct,
    giai_thich: item.explanation,
    dap_an_dung: '',
    ngu_phap_dung: '',
    chu_de_dung: '',
    ghi_chu: '',
  }));
}

export interface ErrorCount {
  errors: number;
  total: number;
}

export interface ReviewStats {
  total: number;
  criteria: Record<ReviewCriterion, ErrorCount>;
  anyError: ErrorCount;
}

export interface ReviewResult {
  overall: ReviewStats;
  byPart: Record<string, ReviewStats>;
  failed: { id: string; part: string; criteria: ReviewCriterion[]; note: string }[];
  errors: string[];
  skipped: number;
}

const emptyStats = (): ReviewStats => ({
  total: 0,
  criteria: Object.fromEntries(REVIEW_CRITERIA.map((name) => [name, { errors: 0, total: 0 }])) as Record<
    ReviewCriterion,
    ErrorCount
  >,
  anyError: { errors: 0, total: 0 },
});

function addRow(stats: ReviewStats, wrong: ReviewCriterion[]) {
  stats.total += 1;
  for (const name of REVIEW_CRITERIA) {
    stats.criteria[name].total += 1;
    if (wrong.includes(name)) stats.criteria[name].errors += 1;
  }
  stats.anyError.total += 1;
  if (wrong.length > 0) stats.anyError.errors += 1;
}

// Chỉ đọc điểm người dùng đã chấm; dòng còn trống hoặc sai giá trị bị loại và được báo lại theo id
export function scoreReview(text: string): ReviewResult {
  const [header, ...rows] = parseCsv(text);
  const indexOf = (name: string) => header?.map((cell) => cell.trim()).indexOf(name) ?? -1;
  const required = ['id', 'part', ...REVIEW_CRITERIA];
  const missing = required.filter((name) => indexOf(name) < 0);
  const result: ReviewResult = { overall: emptyStats(), byPart: {}, failed: [], errors: [], skipped: 0 };
  if (missing.length > 0) {
    result.errors.push(`Thiếu cột: ${missing.join(', ')}`);
    result.skipped = rows.length;
    return result;
  }

  rows.forEach((cells, index) => {
    const id = cells[indexOf('id')]?.trim() || `dòng ${index + 2}`;
    const marks = REVIEW_CRITERIA.map((name) => (cells[indexOf(name)] ?? '').trim().toUpperCase());
    const invalid = REVIEW_CRITERIA.filter((_, i) => marks[i] !== 'Y' && marks[i] !== 'N');
    if (invalid.length > 0) {
      result.errors.push(`${id}: ${invalid.join(', ')} phải là Y hoặc N`);
      result.skipped += 1;
      return;
    }
    const part = cells[indexOf('part')]?.trim() || 'Không rõ';
    const wrong = REVIEW_CRITERIA.filter((_, i) => marks[i] === 'N');
    addRow(result.overall, wrong);
    result.byPart[part] ??= emptyStats();
    addRow(result.byPart[part], wrong);
    if (wrong.length > 0) {
      const noteIndex = indexOf('ghi_chu');
      const note = noteIndex >= 0 ? (cells[noteIndex] ?? '').trim() : '';
      result.failed.push({ id, part, criteria: wrong, note });
    }
  });
  return result;
}

// Mẫu nhỏ nên luôn ghi kèm số lỗi trên số câu, không chỉ phần trăm
export function formatRate({ errors, total }: ErrorCount) {
  if (total === 0) return '0/0';
  const percent = Math.round((errors / total) * 1000) / 10;
  return `${errors}/${total} (${String(percent).replace('.', ',')}%)`;
}

export const CRITERION_LABELS: Record<ReviewCriterion, string> = {
  dap_an_dung: 'Đáp án sai',
  ngu_phap_dung: 'Sai ngữ pháp',
  chu_de_dung: 'Sai chủ đề',
};

const cell = (value: string) => value.replaceAll('|', '\\|').replace(/\s*\r?\n\s*/g, ' ');

export function renderQualitySection(fileName: string, result: ReviewResult, date: string) {
  const header = ['Tiêu chí', 'Tỷ lệ lỗi'];
  const lines = [
    `## ${fileName}`,
    '',
    `Chấm ngày ${date}. Số câu đã chấm: ${result.overall.total}.` +
      (result.skipped > 0 ? ` Bỏ qua ${result.skipped} dòng chưa chấm hoặc chấm sai giá trị.` : ''),
    '',
    `| ${header.join(' | ')} |`,
    '|---|---|',
    ...REVIEW_CRITERIA.map(
      (name) => `| ${CRITERION_LABELS[name]} | ${formatRate(result.overall.criteria[name])} |`,
    ),
    `| Có ít nhất một lỗi | ${formatRate(result.overall.anyError)} |`,
    '',
    `| Part | Số câu | ${REVIEW_CRITERIA.map((name) => CRITERION_LABELS[name]).join(' | ')} | Có ít nhất một lỗi |`,
    `|---|---|${REVIEW_CRITERIA.map(() => '---|').join('')}---|`,
    ...Object.keys(result.byPart)
      .sort()
      .map((part) => {
        const stats = result.byPart[part];
        const rates = REVIEW_CRITERIA.map((name) => formatRate(stats.criteria[name]));
        return `| ${part} | ${stats.total} | ${rates.join(' | ')} | ${formatRate(stats.anyError)} |`;
      }),
  ];
  if (result.failed.length > 0) {
    lines.push('', 'Câu có lỗi:', '');
    for (const item of result.failed) {
      const labels = item.criteria.map((name) => CRITERION_LABELS[name].toLowerCase()).join(', ');
      lines.push(`- \`${item.id}\` (${item.part}): ${labels}${item.note ? `. Ghi chú: ${cell(item.note)}` : ''}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

export const QUALITY_DOC_INTRO = `# Chất lượng dữ liệu câu hỏi sinh tự động

Mỗi đợt sinh câu (\`data/generated/<ngày>.json\`) được lấy mẫu ngẫu nhiên bằng \`npm run review:sample\` ra \`data/review/<ngày>.csv\`. Người dùng tự chấm từng câu theo ba tiêu chí, ghi Y (đạt) hoặc N (lỗi): \`dap_an_dung\` (đáp án đánh dấu là đúng và duy nhất), \`ngu_phap_dung\` (câu hỏi, đoạn văn và lựa chọn đúng ngữ pháp), \`chu_de_dung\` (câu đúng với chủ đề được gán). Các mục dưới đây do \`npm run review:score\` tính từ file đã chấm; tỷ lệ lỗi là số câu chấm N trên số câu đã chấm.
`;

// Thay mục của đúng file CSV nếu đã có, để chấm lại không tạo bản trùng và giữ nguyên các đợt khác
export function upsertQualitySection(doc: string, section: string, fileName: string) {
  const base = doc.trim() ? doc : QUALITY_DOC_INTRO;
  const lines = base.split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${fileName}`);
  if (start < 0) return `${base.trimEnd()}\n\n${section}`;
  let end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
  if (end < 0) end = lines.length;
  const before = lines.slice(0, start).join('\n').trimEnd();
  const after = lines.slice(end).join('\n').trim();
  return `${before}\n\n${section}${after ? `\n${after}\n` : ''}`;
}
