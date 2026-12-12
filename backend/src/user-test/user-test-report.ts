// Tính điểm SUS và thống kê bảng hỏi người dùng thử từ CSV xuất từ Google Form,
// rồi xuất bảng Markdown và LaTeX cho báo cáo. Nội dung câu hỏi khớp với docs/user-test/bang-hoi.md.
import { escapeLatex } from '../ai/eval-ab.js';

export interface SurveyItem {
  code: string;
  text: string;
}

// 10 câu SUS giữ đúng thứ tự bản gốc: câu lẻ mang ý tích cực, câu chẵn mang ý tiêu cực
export const SUS_ITEMS: readonly SurveyItem[] = [
  { code: 'S1', text: 'Tôi nghĩ rằng tôi muốn sử dụng hệ thống này thường xuyên.' },
  { code: 'S2', text: 'Tôi thấy hệ thống phức tạp một cách không cần thiết.' },
  { code: 'S3', text: 'Tôi thấy hệ thống dễ sử dụng.' },
  {
    code: 'S4',
    text: 'Tôi nghĩ rằng tôi cần sự hỗ trợ của người có chuyên môn kỹ thuật để có thể sử dụng hệ thống này.',
  },
  { code: 'S5', text: 'Tôi thấy các chức năng trong hệ thống được kết hợp tốt với nhau.' },
  { code: 'S6', text: 'Tôi thấy hệ thống có quá nhiều điểm không nhất quán.' },
  { code: 'S7', text: 'Tôi nghĩ rằng hầu hết mọi người sẽ học cách sử dụng hệ thống này rất nhanh.' },
  { code: 'S8', text: 'Tôi thấy hệ thống rất rườm rà và khó thao tác.' },
  { code: 'S9', text: 'Tôi cảm thấy rất tự tin khi sử dụng hệ thống.' },
  { code: 'S10', text: 'Tôi cần học nhiều thứ trước khi có thể bắt đầu sử dụng hệ thống này.' },
];

export const AI_ITEMS: readonly SurveyItem[] = [
  { code: 'A1', text: 'Lời giải thích của AI giúp tôi hiểu vì sao đáp án đúng và vì sao các phương án khác sai.' },
  { code: 'A2', text: 'Lời giải thích của AI chính xác, không mâu thuẫn với đáp án.' },
  { code: 'A3', text: 'Nhận xét của AI sau bài làm phản ánh đúng điểm mạnh và điểm yếu của tôi.' },
  { code: 'A4', text: 'Nhận xét và gợi ý ôn tập giúp tôi biết nên ôn gì tiếp theo.' },
];

export const OPEN_ITEMS: readonly SurveyItem[] = [
  { code: 'M1', text: 'Điều bạn thấy hữu ích nhất khi dùng hệ thống là gì?' },
  { code: 'M2', text: 'Điều gì cần cải thiện, nhất là ở phần giải thích và nhận xét của AI?' },
];

const ALL_ITEMS = [...SUS_ITEMS, ...AI_ITEMS, ...OPEN_ITEMS];

// Tìm cột theo mã ở đầu tiêu đề câu hỏi, ví dụ "S1. Tôi nghĩ...". Mã phải theo sau bởi dấu chấm
// để "S1" không khớp nhầm với "S10".
export function findColumns(header: string[]) {
  const columns: Record<string, number> = {};
  const missing: string[] = [];
  for (const item of ALL_ITEMS) {
    const prefix = `${item.code}.`.toLowerCase();
    const index = header.findIndex((title) => title.trim().toLowerCase().startsWith(prefix));
    if (index === -1) missing.push(item.code);
    else columns[item.code] = index;
  }
  if (missing.length > 0) {
    throw new Error(
      `CSV thiếu cột cho các câu: ${missing.join(', ')}. Tiêu đề câu hỏi trong form phải bắt đầu bằng mã, ví dụ "S1. ...".`,
    );
  }
  return columns;
}

export interface SurveyResponse {
  // Số dòng trong file CSV (dòng tiêu đề là 1) để người dùng tra lại khi có cảnh báo
  line: number;
  // null nếu bỏ trống hoặc không hợp lệ
  scores: Record<string, number | null>;
  open: Record<string, string>;
}

export interface ParsedSurvey {
  responses: SurveyResponse[];
  warnings: string[];
}

const parseScore = (cell: string | undefined) => {
  const value = (cell ?? '').trim();
  return /^[1-5]$/.test(value) ? Number(value) : null;
};

export function parseResponses(rows: string[][]): ParsedSurvey {
  if (rows.length === 0) throw new Error('CSV rỗng.');
  const columns = findColumns(rows[0]);
  const responses: SurveyResponse[] = [];
  const warnings: string[] = [];

  rows.slice(1).forEach((row, index) => {
    const line = index + 2;
    // Bỏ qua dòng trống ở cuối file
    if (row.every((cell) => cell.trim() === '')) return;
    const scores: Record<string, number | null> = {};
    for (const item of [...SUS_ITEMS, ...AI_ITEMS]) {
      const raw = (row[columns[item.code]] ?? '').trim();
      scores[item.code] = parseScore(raw);
      if (raw !== '' && scores[item.code] === null) {
        warnings.push(`Dòng ${line}: câu ${item.code} có giá trị "${raw}" ngoài thang 1–5, bỏ qua.`);
      }
    }
    const open: Record<string, string> = {};
    for (const item of OPEN_ITEMS) open[item.code] = (row[columns[item.code]] ?? '').trim();

    const missingSus = SUS_ITEMS.filter((item) => scores[item.code] === null).map((item) => item.code);
    if (missingSus.length > 0) {
      warnings.push(`Dòng ${line}: thiếu ${missingSus.join(', ')}, không tính điểm SUS cho dòng này.`);
    }
    responses.push({ line, scores, open });
  });
  return { responses, warnings };
}

// Điểm SUS 0–100: câu lẻ đóng góp (x − 1), câu chẵn đóng góp (5 − x), tổng nhân 2,5
export function susScore(scores: Record<string, number | null>) {
  let total = 0;
  for (const [index, item] of SUS_ITEMS.entries()) {
    const value = scores[item.code];
    if (value === null || value === undefined) return null;
    total += index % 2 === 0 ? value - 1 : 5 - value;
  }
  return total * 2.5;
}

// Giá trị t tới hạn cho khoảng tin cậy 95% hai phía theo bậc tự do (bảng phân phối t chuẩn).
// Với bậc tự do không có trong bảng thì dùng mốc nhỏ hơn gần nhất, cho khoảng tin cậy hơi rộng hơn (thận trọng).
const T_95: [number, number][] = [
  [1, 12.706], [2, 4.303], [3, 3.182], [4, 2.776], [5, 2.571], [6, 2.447], [7, 2.365], [8, 2.306],
  [9, 2.262], [10, 2.228], [11, 2.201], [12, 2.179], [13, 2.16], [14, 2.145], [15, 2.131], [16, 2.12],
  [17, 2.11], [18, 2.101], [19, 2.093], [20, 2.086], [21, 2.08], [22, 2.074], [23, 2.069], [24, 2.064],
  [25, 2.06], [26, 2.056], [27, 2.052], [28, 2.048], [29, 2.045], [30, 2.042], [40, 2.021], [60, 2.0],
  [120, 1.98],
];

export function tCritical95(df: number) {
  if (df < 1) return null;
  if (df > 120) return 1.96;
  let value = T_95[0][1];
  for (const [degrees, t] of T_95) if (degrees <= df) value = t;
  return value;
}

export interface Descriptive {
  n: number;
  mean: number | null;
  // Độ lệch chuẩn mẫu (chia n − 1); null khi n < 2
  sd: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  // Khoảng tin cậy 95% của trung bình; null khi n < 2
  ci95: [number, number] | null;
}

export function describeValues(values: number[]): Descriptive {
  const n = values.length;
  if (n === 0) return { n, mean: null, sd: null, median: null, min: null, max: null, ci95: null };
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  const middle = Math.floor(n / 2);
  const median = n % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  let sd: number | null = null;
  let ci95: [number, number] | null = null;
  if (n >= 2) {
    sd = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1));
    const margin = (tCritical95(n - 1) ?? 0) * (sd / Math.sqrt(n));
    ci95 = [mean - margin, mean + margin];
  }
  return { n, mean, sd, median, min: sorted[0], max: sorted[n - 1], ci95 };
}

export interface ItemStat extends Descriptive {
  code: string;
  text: string;
  // Tỷ lệ chọn 4 hoặc 5 (đồng ý, hoàn toàn đồng ý); null khi không có câu trả lời
  agreeRate: number | null;
}

export interface SurveySummary {
  totalResponses: number;
  sus: Descriptive;
  susItems: ItemStat[];
  aiItems: ItemStat[];
  openAnswers: Record<string, string[]>;
}

function itemStat(item: SurveyItem, values: number[]): ItemStat {
  const agree = values.filter((value) => value >= 4).length;
  return { ...describeValues(values), code: item.code, text: item.text, agreeRate: values.length ? agree / values.length : null };
}

export function summarize(responses: SurveyResponse[]): SurveySummary {
  // Chỉ dòng trả lời đủ 10 câu SUS mới được tính, cả cho điểm tổng lẫn điểm từng câu SUS,
  // để hai phần cùng một mẫu
  const complete = responses.filter((response) => susScore(response.scores) !== null);
  const scoresOf = (list: SurveyResponse[], code: string) =>
    list.map((response) => response.scores[code]).filter((value): value is number => value !== null);
  const openAnswers: Record<string, string[]> = {};
  for (const item of OPEN_ITEMS) {
    openAnswers[item.code] = responses.map((response) => response.open[item.code]).filter((text) => text !== '');
  }
  return {
    totalResponses: responses.length,
    sus: describeValues(complete.map((response) => susScore(response.scores) as number)),
    susItems: SUS_ITEMS.map((item) => itemStat(item, scoresOf(complete, item.code))),
    aiItems: AI_ITEMS.map((item) => itemStat(item, scoresOf(responses, item.code))),
    openAnswers,
  };
}

// Số thập phân dùng dấu phẩy theo cách viết tiếng Việt
const decimal = (value: number | null, digits: number) =>
  value === null ? '–' : value.toFixed(digits).replace('.', ',');
const percent = (value: number | null) => (value === null ? '–' : `${decimal(value * 100, 1)}%`);
const interval = (ci: [number, number] | null) => (ci ? `${decimal(ci[0], 1)} – ${decimal(ci[1], 1)}` : '–');
const range = (stat: Descriptive) => (stat.min === null ? '–' : `${decimal(stat.min, 1)} – ${decimal(stat.max, 1)}`);

export interface ReportMeta {
  source: string;
  // Ngày xuất, dạng YYYY-MM-DD
  date: string;
}

const susSummaryRows = (summary: SurveySummary): [string, string][] => [
  ['Số phiếu hợp lệ (đủ 10 câu SUS)', `${summary.sus.n}/${summary.totalResponses}`],
  ['Điểm SUS trung bình', decimal(summary.sus.mean, 1)],
  ['Độ lệch chuẩn', decimal(summary.sus.sd, 1)],
  ['Trung vị', decimal(summary.sus.median, 1)],
  ['Thấp nhất – cao nhất', range(summary.sus)],
  ['Khoảng tin cậy 95% của trung bình', interval(summary.sus.ci95)],
];

const markdownCell = (text: string) => text.replaceAll('|', '\\|').replace(/\s*\r?\n\s*/g, ' ');

export function renderUserTestMarkdown(summary: SurveySummary, meta: ReportMeta) {
  const lines = [
    '# Kết quả người dùng thử',
    '',
    `Sinh tự động bởi \`npm run user-test:report\` từ \`${meta.source}\` ngày ${meta.date}; không sửa tay, chạy lại lệnh để cập nhật.`,
    'Bảng hỏi và cách tổ chức: [bang-hoi.md](bang-hoi.md), [README.md](README.md).',
    '',
    '## Điểm SUS',
    '',
    '| Chỉ số | Giá trị |',
    '|---|---|',
    ...susSummaryRows(summary).map(([label, value]) => `| ${label} | ${value} |`),
    '',
    'Điểm SUS mỗi phiếu = 2,5 × [tổng (điểm − 1) của câu lẻ + tổng (5 − điểm) của câu chẵn], thang 0–100.',
    '',
    '## Từng câu SUS (thang 1–5)',
    '',
    '| Mã | Câu hỏi | n | Trung bình | Độ lệch chuẩn | Tỷ lệ chọn 4–5 |',
    '|---|---|---|---|---|---|',
    ...summary.susItems.map(
      (item) =>
        `| ${item.code} | ${markdownCell(item.text)} | ${item.n} | ${decimal(item.mean, 2)} | ${decimal(item.sd, 2)} | ${percent(item.agreeRate)} |`,
    ),
    '',
    'Câu chẵn mang ý tiêu cực nên điểm thấp là tốt.',
    '',
    '## Độ hữu ích của giải thích và nhận xét AI (thang 1–5)',
    '',
    '| Mã | Câu hỏi | n | Trung bình | Độ lệch chuẩn | Tỷ lệ chọn 4–5 |',
    '|---|---|---|---|---|---|',
    ...summary.aiItems.map(
      (item) =>
        `| ${item.code} | ${markdownCell(item.text)} | ${item.n} | ${decimal(item.mean, 2)} | ${decimal(item.sd, 2)} | ${percent(item.agreeRate)} |`,
    ),
    '',
    '## Câu trả lời mở',
  ];
  for (const item of OPEN_ITEMS) {
    const answers = summary.openAnswers[item.code];
    lines.push('', `### ${item.code}. ${item.text}`, '');
    if (answers.length === 0) lines.push('Không có câu trả lời.');
    else lines.push(...answers.map((answer) => `- ${markdownCell(answer)}`));
  }
  return `${lines.join('\n')}\n`;
}

export function renderUserTestLatex(summary: SurveySummary, meta: ReportMeta) {
  const susItemRows = summary.susItems
    .map(
      (item) =>
        `    ${item.code} & ${escapeLatex(item.text)} & ${decimal(item.mean, 2)} & ${decimal(item.sd, 2)} \\\\ \\hline`,
    )
    .join('\n');
  const susSummary = susSummaryRows(summary)
    .map(([label, value]) => `    \\multicolumn{2}{|l|}{${escapeLatex(label)}} & \\multicolumn{2}{r|}{${escapeLatex(value)}} \\\\ \\hline`)
    .join('\n');
  const aiRows = summary.aiItems
    .map(
      (item) =>
        `    ${item.code} & ${escapeLatex(item.text)} & ${item.n} & ${decimal(item.mean, 2)} & ${decimal(item.sd, 2)} & ${escapeLatex(percent(item.agreeRate))} \\\\ \\hline`,
    )
    .join('\n');
  return `% Sinh tự động bởi npm run user-test:report từ ${escapeLatex(meta.source)} ngày ${meta.date}; không sửa tay, chạy lại lệnh để cập nhật.
\\begin{table}[htbp]
  \\centering
  \\footnotesize
  \\caption{Kết quả thang đo SUS của người dùng thử (${summary.sus.n} phiếu hợp lệ; thang 1--5, câu chẵn mang ý tiêu cực; TB: trung bình, ĐLC: độ lệch chuẩn)}
  \\label{table:user_test_sus}
  \\begin{tabular}{|l|p{8.8cm}|r|r|}
    \\hline
    \\textbf{Mã} & \\textbf{Câu hỏi} & \\textbf{TB} & \\textbf{ĐLC} \\\\ \\hline
${susItemRows}
    \\hline
${susSummary}
  \\end{tabular}
\\end{table}

\\begin{table}[htbp]
  \\centering
  \\footnotesize
  \\caption{Đánh giá của người dùng thử về giải thích và nhận xét của AI (thang 1--5; TB: trung bình, ĐLC: độ lệch chuẩn)}
  \\label{table:user_test_ai}
  \\begin{tabular}{|l|p{7.2cm}|r|r|r|r|}
    \\hline
    \\textbf{Mã} & \\textbf{Câu hỏi} & \\textbf{n} & \\textbf{TB} & \\textbf{ĐLC} & \\textbf{Tỷ lệ 4--5} \\\\ \\hline
${aiRows}
  \\end{tabular}
\\end{table}
`;
}
