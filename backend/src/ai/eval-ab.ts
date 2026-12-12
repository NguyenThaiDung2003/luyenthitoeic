// Bộ đánh giá mù hai cấu hình prompt giải thích đáp án.
// A: prompt đầy đủ (có chủ đề và giải thích soạn sẵn), B: prompt rút gọn (không có hai thông tin này).
// Các hàm ở đây là hàm thuần để test được; đọc ghi file và gọi Gemini nằm ở eval-ab.runner.ts và scripts/.
import { randomInt } from 'node:crypto';
import { OptionKey } from '../generated/prisma/client.js';
import { parseCsv } from './evaluation.js';
import { buildExplainPrompt, type Pair, pairKey, type QuestionForExplain } from './explanation-generation.js';
import type { Explanation } from './explanation.schema.js';

export const EVAL_CONFIGS = ['A', 'B'] as const;
export type EvalConfig = (typeof EVAL_CONFIGS)[number];

export const EVAL_PROMPTS: Record<EvalConfig, string> = {
  A: 'explain-answer',
  B: 'explain-answer-short',
};

export const DEFAULT_EVAL_PAIRS = 60;
export const EVAL_CRITERIA = ['dung_noi_dung', 'de_hieu', 'huu_ich'] as const;
export type EvalCriterion = (typeof EVAL_CRITERIA)[number];
// Lời giải thích có điểm đúng nội dung từ ngưỡng này trở xuống bị coi là có lỗi nội dung
export const CONTENT_ERROR_MAX = 2;

export const EVAL_COLUMNS = [
  'ma_dong',
  'part',
  'chu_de',
  'doan_van',
  'cau_hoi',
  'lua_chon_a',
  'lua_chon_b',
  'lua_chon_c',
  'lua_chon_d',
  'dap_an_dung',
  'dap_an_hoc_vien_chon',
  'giai_thich_soan_san',
  'loi_giai_thich',
  ...EVAL_CRITERIA,
  'ghi_chu',
] as const;

const OPTION_KEYS = Object.values(OptionKey);

// Cho phép test truyền hàm ngẫu nhiên cố định
export type RandomInt = (max: number) => number;

export function shuffle<T>(items: readonly T[], random: RandomInt = randomInt) {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = random(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

// Chọn cặp (câu, đáp án sai) xoay vòng theo part, trong mỗi part xoay vòng theo chủ đề.
// Mỗi lượt ưu tiên câu chưa có cặp nào được chọn để mẫu trải trên nhiều câu.
// Part hay chủ đề hết cặp thì bị bỏ qua, phần còn lại chia cho nhóm khác.
export function selectBalancedPairs(
  questions: readonly Pick<QuestionForExplain, 'id' | 'part' | 'correctOption' | 'topic'>[],
  count: number,
  random: RandomInt = randomInt,
): Pair[] {
  const parts = new Map<string, Map<string, Pair[]>>();
  for (const question of shuffle(questions, random)) {
    const topics = parts.get(question.part) ?? new Map<string, Pair[]>();
    const pairs = topics.get(question.topic.name) ?? [];
    for (const selectedOption of shuffle(OPTION_KEYS.filter((key) => key !== question.correctOption), random)) {
      pairs.push({ questionId: question.id, selectedOption });
    }
    topics.set(question.topic.name, pairs);
    parts.set(question.part, topics);
  }

  const partOrder = [...parts.keys()].sort();
  const topicCursor = new Map(partOrder.map((part) => [part, 0]));
  const usedQuestions = new Set<string>();
  const picked: Pair[] = [];

  while (picked.length < count) {
    let progressed = false;
    for (const part of partOrder) {
      if (picked.length >= count) break;
      const topics = [...parts.get(part)!.entries()].filter(([, pairs]) => pairs.length > 0);
      if (topics.length === 0) continue;
      const cursor = topicCursor.get(part)!;
      const [, pairs] = topics[cursor % topics.length];
      topicCursor.set(part, cursor + 1);
      const index = Math.max(0, pairs.findIndex((pair) => !usedQuestions.has(pair.questionId)));
      const [pair] = pairs.splice(index, 1);
      usedQuestions.add(pair.questionId);
      picked.push(pair);
      progressed = true;
    }
    if (!progressed) break;
  }
  return picked;
}

// A dùng đúng hàm dựng prompt của hệ thống thật; B bỏ chủ đề và giải thích soạn sẵn khỏi dữ liệu
export function buildEvalPrompt(
  config: EvalConfig,
  template: string,
  question: QuestionForExplain,
  selectedOption: OptionKey,
) {
  if (config === 'A') return buildExplainPrompt(template, question, selectedOption);
  const input = {
    part: question.part,
    passage: question.passage,
    question: question.content,
    options: question.options,
    correctOption: question.correctOption,
    selectedOption,
  };
  return `${template.trim()}\n\nDữ liệu:\n\`\`\`json\n${JSON.stringify(input, null, 2)}\n\`\`\``;
}

export interface GeneratedResult {
  content: Explanation;
  inputTokens: number;
  outputTokens: number;
}

export type ResultEntry = GeneratedResult | { failed: true; reason: string };

// Tiến độ sinh, ghi ra file sau mỗi kết quả để chạy lại thì đi tiếp
export interface EvalProgress {
  createdAt: string;
  model: string;
  prompts: Record<EvalConfig, string>;
  pairs: Pair[];
  // Khóa: `${questionId}:${selectedOption}:${config}`
  results: Record<string, ResultEntry>;
}

export const resultKey = (pair: Pair, config: EvalConfig) => `${pairKey(pair)}:${config}`;

export function pendingTasks(progress: EvalProgress) {
  return progress.pairs.flatMap((pair) =>
    EVAL_CONFIGS.filter((config) => !progress.results[resultKey(pair, config)]).map((config) => ({ pair, config })),
  );
}

export interface KeyRow {
  config: EvalConfig;
  questionId: string;
  selectedOption: OptionKey;
  inputTokens: number;
  outputTokens: number;
}

// File khóa: ánh xạ mã dòng sang cấu hình; số token chỉ để ở đây vì token của B ít hơn sẽ làm lộ cấu hình
export interface EvalKey {
  createdAt: string;
  model: string;
  prompts: Record<EvalConfig, string>;
  rows: Record<string, KeyRow>;
  failures: { config: EvalConfig; questionId: string; selectedOption: OptionKey; reason: string }[];
}

export const formatExplanation = (content: Explanation) =>
  [
    `Vì sao đúng: ${content.whyCorrect}`,
    `Vì sao sai: ${content.whyWrong}`,
    `Điểm kiến thức: ${content.keyPoint}`,
    `Ví dụ tương tự: ${content.similarExample}`,
  ].join('\n');

// Xáo trộn mọi dòng của A và B rồi gán mã theo thứ tự sau khi xáo, để mã dòng không lộ cấu hình
export function buildBlindRows(
  progress: EvalProgress,
  questions: ReadonlyMap<string, QuestionForExplain>,
  random: RandomInt = randomInt,
) {
  const generated: (KeyRow & { content: Explanation; question: QuestionForExplain })[] = [];
  const failures: EvalKey['failures'] = [];
  for (const pair of progress.pairs) {
    for (const config of EVAL_CONFIGS) {
      const entry = progress.results[resultKey(pair, config)];
      const question = questions.get(pair.questionId);
      if (!entry || 'failed' in entry || !question) {
        const reason = !question ? 'câu hỏi không còn trong CSDL' : entry && 'failed' in entry ? entry.reason : 'chưa sinh';
        failures.push({ config, ...pair, reason });
        continue;
      }
      generated.push({ config, ...pair, ...entry, question });
    }
  }

  const width = Math.max(3, String(generated.length).length);
  const key: EvalKey = {
    createdAt: progress.createdAt,
    model: progress.model,
    prompts: progress.prompts,
    rows: {},
    failures,
  };
  const rows = shuffle(generated, random).map((item, index): Record<string, string> => {
    const code = `R${String(index + 1).padStart(width, '0')}`;
    const { question } = item;
    key.rows[code] = {
      config: item.config,
      questionId: item.questionId,
      selectedOption: item.selectedOption,
      inputTokens: item.inputTokens,
      outputTokens: item.outputTokens,
    };
    return {
      ma_dong: code,
      part: question.part,
      chu_de: question.topic.name,
      doan_van: question.passage ? `${question.passage.title}\n${question.passage.content}` : '',
      cau_hoi: question.content,
      lua_chon_a: question.options[0] ?? '',
      lua_chon_b: question.options[1] ?? '',
      lua_chon_c: question.options[2] ?? '',
      lua_chon_d: question.options[3] ?? '',
      dap_an_dung: question.correctOption,
      dap_an_hoc_vien_chon: item.selectedOption,
      giai_thich_soan_san: question.explanation ?? '',
      loi_giai_thich: formatExplanation(item.content),
      dung_noi_dung: '',
      de_hieu: '',
      huu_ich: '',
      ghi_chu: '',
    };
  });
  return { rows, key };
}

export interface Pricing {
  model?: string;
  inputUsdPerMillion: number | null;
  outputUsdPerMillion: number | null;
  nguon?: string;
  ngay?: string;
}

const isPrice = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

export function readPricing(text: string): Pricing | null {
  const data = JSON.parse(text) as Partial<Pricing>;
  if (!isPrice(data.inputUsdPerMillion) || !isPrice(data.outputUsdPerMillion)) return null;
  return data as Pricing;
}

export interface CriterionStat {
  mean: number;
  // null khi chỉ có một dòng, không tính được độ lệch chuẩn mẫu
  sd: number | null;
}

export interface ConfigReport {
  config: EvalConfig;
  rated: number;
  criteria: Record<EvalCriterion, CriterionStat | null>;
  contentErrorRate: number | null;
  generated: number;
  avgInputTokens: number | null;
  avgOutputTokens: number | null;
  // USD mỗi lượt sinh; null khi chưa nhập giá
  avgCostUsd: number | null;
  failures: number;
}

export interface EvalReport {
  configs: ConfigReport[];
  errors: string[];
  totalRows: number;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

// Độ lệch chuẩn mẫu, chia cho n - 1
export function sampleSd(values: number[]) {
  if (values.length < 2) return null;
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1));
}

// Dòng thiếu điểm, ngoài thang 1–5, trùng mã hoặc không có trong file khóa bị loại và báo lại để sửa
export function computeEvalReport(csvText: string, key: EvalKey, pricing: Pricing | null): EvalReport {
  const [header = [], ...rows] = parseCsv(csvText);
  const column = (name: string) => header.indexOf(name);
  const missing = ['ma_dong', ...EVAL_CRITERIA].filter((name) => column(name) < 0);
  if (missing.length > 0) {
    return { configs: [], errors: [`Thiếu cột: ${missing.join(', ')}`], totalRows: rows.length };
  }

  const errors: string[] = [];
  const seen = new Set<string>();
  const scores = new Map<EvalConfig, number[][]>(EVAL_CONFIGS.map((config) => [config, []]));
  for (const cells of rows) {
    const code = (cells[column('ma_dong')] ?? '').trim();
    const keyRow = key.rows[code];
    if (!keyRow) {
      errors.push(`${code || '(trống)'}: mã dòng không có trong file khóa`);
      continue;
    }
    if (seen.has(code)) {
      errors.push(`${code}: mã dòng bị trùng`);
      continue;
    }
    seen.add(code);
    const values = EVAL_CRITERIA.map((name) => Number((cells[column(name)] ?? '').trim() || NaN));
    if (!values.every((value) => Number.isInteger(value) && value >= 1 && value <= 5)) {
      errors.push(`${code}: điểm phải là số nguyên từ 1 đến 5 ở cả ba cột`);
      continue;
    }
    scores.get(keyRow.config)!.push(values);
  }

  const configs = EVAL_CONFIGS.map((config): ConfigReport => {
    const rated = scores.get(config)!;
    const generated = Object.values(key.rows).filter((row) => row.config === config);
    const avgInputTokens = generated.length ? mean(generated.map((row) => row.inputTokens)) : null;
    const avgOutputTokens = generated.length ? mean(generated.map((row) => row.outputTokens)) : null;
    const avgCostUsd =
      pricing && avgInputTokens !== null && avgOutputTokens !== null
        ? (avgInputTokens * pricing.inputUsdPerMillion! + avgOutputTokens * pricing.outputUsdPerMillion!) / 1_000_000
        : null;
    return {
      config,
      rated: rated.length,
      criteria: Object.fromEntries(
        EVAL_CRITERIA.map((name, index) => {
          const values = rated.map((row) => row[index]);
          return [name, values.length ? { mean: mean(values), sd: sampleSd(values) } : null];
        }),
      ) as ConfigReport['criteria'],
      contentErrorRate: rated.length
        ? rated.filter((row) => row[0] <= CONTENT_ERROR_MAX).length / rated.length
        : null,
      generated: generated.length,
      avgInputTokens,
      avgOutputTokens,
      avgCostUsd,
      failures: key.failures.filter((failure) => failure.config === config).length,
    };
  });
  return { configs, errors, totalRows: rows.length };
}

// Số thập phân dùng dấu phẩy theo cách viết tiếng Việt
const decimal = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
const statText = (stat: CriterionStat | null) =>
  stat ? `${decimal(stat.mean, 2)} ± ${stat.sd === null ? '–' : decimal(stat.sd, 2)}` : '–';
const percentText = (value: number | null) => (value === null ? '–' : `${decimal(value * 100, 1)}%`);
const tokenText = (value: number | null) => (value === null ? '–' : decimal(value, 0));
const costText = (value: number | null) => (value === null ? 'chưa có giá' : decimal(value, 6));

const CRITERION_LABELS: Record<EvalCriterion, string> = {
  dung_noi_dung: 'Đúng nội dung (TB ± ĐLC)',
  de_hieu: 'Dễ hiểu (TB ± ĐLC)',
  huu_ich: 'Hữu ích (TB ± ĐLC)',
};

function tableRows(report: EvalReport) {
  const [a, b] = report.configs;
  const row = (label: string, pick: (item: ConfigReport) => string) => [label, pick(a), pick(b)];
  return [
    row('Số lời giải thích đã chấm', (item) => String(item.rated)),
    ...EVAL_CRITERIA.map((name) => row(CRITERION_LABELS[name], (item) => statText(item.criteria[name]))),
    row(`Tỷ lệ có lỗi nội dung (điểm đúng nội dung ≤ ${CONTENT_ERROR_MAX})`, (item) => percentText(item.contentErrorRate)),
    row('Token vào trung bình mỗi lượt', (item) => tokenText(item.avgInputTokens)),
    row('Token ra trung bình mỗi lượt (gồm token suy nghĩ)', (item) => tokenText(item.avgOutputTokens)),
    row('Chi phí trung bình mỗi lượt (USD)', (item) => costText(item.avgCostUsd)),
    row('Số lần sinh thất bại', (item) => String(item.failures)),
  ];
}

const LATEX_SPECIAL: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '%': '\\%',
  _: '\\_',
  '&': '\\&',
  '#': '\\#',
  $: '\\$',
  '{': '\\{',
  '}': '\\}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
};

// ± và ≤ không có sẵn trong pdflatex với utf8 nên đổi sang chế độ toán sau khi thoát ký tự
export const escapeLatex = (text: string) =>
  text
    .replace(/[\\%_&#${}~^]/g, (char) => LATEX_SPECIAL[char])
    .replaceAll('±', '$\\pm$')
    .replaceAll('≤', '$\\le$');

export function renderLatexTable(report: EvalReport, meta: { source: string; model: string }) {
  const body = tableRows(report)
    .map((cells) => `    ${cells.map(escapeLatex).join(' & ')} \\\\ \\hline`)
    .join('\n');
  return `% Sinh tự động bởi npm run eval:report từ ${escapeLatex(meta.source)}; không sửa tay, chạy lại lệnh để cập nhật.
\\begin{table}[htbp]
  \\centering
  \\caption{Kết quả đánh giá mù lời giải thích AI theo hai cấu hình prompt (A: đầy đủ, B: rút gọn), mô hình ${escapeLatex(meta.model)}}
  \\label{table:eval}
  \\begin{tabular}{|p{7cm}|p{3.3cm}|p{3.3cm}|}
    \\hline
    \\textbf{Chỉ số} & \\textbf{Cấu hình A} & \\textbf{Cấu hình B} \\\\ \\hline
${body}
  \\end{tabular}
\\end{table}
`;
}

export function renderMarkdown(
  report: EvalReport,
  meta: { source: string; key: EvalKey; pricing: Pricing | null; date: string },
) {
  const lines = [
    '# Kết quả đánh giá lời giải thích AI',
    '',
    `Sinh bằng \`npm run eval:report\` ngày ${meta.date} từ \`${meta.source}\`. Không sửa tay.`,
    '',
    `- Mô hình: \`${meta.key.model}\`.`,
    `- Cấu hình A: prompt \`${meta.key.prompts.A}\` (có chủ đề và giải thích soạn sẵn). Cấu hình B: prompt \`${meta.key.prompts.B}\` (không có hai thông tin này).`,
    `- Số dòng trong CSV: ${report.totalRows}. Thang điểm 1–5; lỗi nội dung là điểm đúng nội dung ≤ ${CONTENT_ERROR_MAX}.`,
    meta.pricing
      ? `- Bảng giá: vào ${meta.pricing.inputUsdPerMillion} USD, ra ${meta.pricing.outputUsdPerMillion} USD mỗi triệu token${meta.pricing.nguon ? `, nguồn ${meta.pricing.nguon}` : ''}${meta.pricing.ngay ? `, ngày ${meta.pricing.ngay}` : ''}.`
      : '- Bảng giá: chưa nhập trong `data/eval/pricing.json`.',
    '',
    '| Chỉ số | Cấu hình A | Cấu hình B |',
    '|---|---|---|',
    ...tableRows(report).map((cells) => `| ${cells.join(' | ')} |`),
  ];
  if (report.errors.length > 0) {
    lines.push('', `## Dòng bị loại (${report.errors.length})`, '', ...report.errors.map((error) => `- ${error}`));
  }
  return `${lines.join('\n')}\n`;
}
