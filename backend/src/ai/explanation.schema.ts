export const MAX_EXPLANATION_WORDS = 200;

const FIELDS = ['whyCorrect', 'whyWrong', 'keyPoint', 'similarExample'] as const;

export type Explanation = Record<(typeof FIELDS)[number], string>;

export const EXPLANATION_JSON_SCHEMA = {
  type: 'object',
  properties: Object.fromEntries(FIELDS.map((field) => [field, { type: 'string' }])),
  required: FIELDS,
};

const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

// Yêu cầu khoảng 150 từ, ngưỡng 200 chừa khoảng dung sai cho mô hình.
// Mô hình có thể trả sai cấu trúc nên phải kiểm tra lại, không tin đầu ra.
export function parseExplanation(text: string): Explanation | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;

  const record = data as Record<string, unknown>;
  const values = FIELDS.map((field) => record[field]);
  if (!values.every((value) => typeof value === 'string' && value.trim().length > 0)) return null;

  const explanation = Object.fromEntries(
    FIELDS.map((field) => [field, (record[field] as string).trim()]),
  ) as Explanation;
  const words = countWords(Object.values(explanation).join(' '));
  return words <= MAX_EXPLANATION_WORDS ? explanation : null;
}

// Khóa tiếng Việt theo prompt explain-answer, đổi về dạng lưu chung để bản cũ và bản mới hiển thị như nhau
const EXPLAIN_ANSWER_KEYS: Record<string, (typeof FIELDS)[number]> = {
  vi_sao_dung: 'whyCorrect',
  vi_sao_sai: 'whyWrong',
  diem_kien_thuc: 'keyPoint',
  vi_du_tuong_tu: 'similarExample',
};

export const EXPLAIN_ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: Object.fromEntries(Object.keys(EXPLAIN_ANSWER_KEYS).map((key) => [key, { type: 'string' }])),
  required: Object.keys(EXPLAIN_ANSWER_KEYS),
};

export function parseExplainAnswer(text: string): Explanation | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const record = data as Record<string, unknown>;
  const mapped = Object.fromEntries(
    Object.entries(EXPLAIN_ANSWER_KEYS).map(([from, to]) => [to, record[from]]),
  );
  return parseExplanation(JSON.stringify(mapped));
}

// Kiểm tra nội dung giáo viên sửa theo cùng luật với đầu ra của mô hình
export function validateExplanation(content: Explanation) {
  return parseExplanation(JSON.stringify(content));
}
