// Hàm thuần cho nhận xét sau bài: dựng dữ liệu gửi AI, kiểm tra đầu ra, dựng nhận xét dự phòng.
// Dữ liệu chỉ gồm số liệu đã tính sẵn; không có tên, email hay id của học viên.

export const MAX_FEEDBACK_CHARS = 1200;
export const TREND_SIZE = 5;
const MAX_FOCUS_TOPICS = 2;
// Số đếm nhỏ ("2 chủ đề", "lần 1") và thang điểm 495 được dùng tự do, không coi là bịa
const FREE_NUMBERS = [0, 1, 2, 3, 4, 5, 10, 100, 495];

export interface TopicResult {
  chu_de: string;
  dung: number;
  tong: number;
  ty_le_dung: number;
}

export interface FeedbackInput {
  diem_uoc_luong: number;
  so_cau_dung: number;
  tong_so_cau: number;
  ty_le_dung: number;
  theo_chu_de: TopicResult[];
  // Từ cũ tới mới, phần tử cuối là lượt đang xem
  xu_huong_gan_nhat: { diem: number; ty_le_dung: number }[];
  // Chênh lệch điểm so với lượt trước; null nếu đây là lượt đầu tiên
  chenh_lech_diem_so_voi_lan_truoc: number | null;
  chu_de_goi_y_on: { chu_de: string; ty_le_dung_tich_luy: number }[];
}

export const percentOf = (correct: number, total: number) =>
  total ? Math.round((1000 * correct) / total) / 10 : 0;

export function buildFeedbackInput(data: {
  estimatedScore: number;
  correctCount: number;
  totalQuestions: number;
  topics: { name: string; correct: number; total: number }[];
  trend: { estimatedScore: number; correctCount: number; totalQuestions: number }[];
  weakTopics: { name: string; accuracy: number }[];
}): FeedbackInput {
  const trend = data.trend.map((item) => ({
    diem: item.estimatedScore,
    ty_le_dung: percentOf(item.correctCount, item.totalQuestions),
  }));
  const previous = trend.at(-2);
  return {
    diem_uoc_luong: data.estimatedScore,
    so_cau_dung: data.correctCount,
    tong_so_cau: data.totalQuestions,
    ty_le_dung: percentOf(data.correctCount, data.totalQuestions),
    theo_chu_de: data.topics
      .map((topic) => ({
        chu_de: topic.name,
        dung: topic.correct,
        tong: topic.total,
        ty_le_dung: percentOf(topic.correct, topic.total),
      }))
      .sort((a, b) => a.ty_le_dung - b.ty_le_dung || b.tong - a.tong),
    xu_huong_gan_nhat: trend,
    chenh_lech_diem_so_voi_lan_truoc: previous ? data.estimatedScore - previous.diem : null,
    chu_de_goi_y_on: data.weakTopics.map((topic) => ({
      chu_de: topic.name,
      ty_le_dung_tich_luy: topic.accuracy,
    })),
  };
}

export const FEEDBACK_JSON_SCHEMA = {
  type: 'object',
  properties: { nhan_xet: { type: 'string' } },
  required: ['nhan_xet'],
};

// Mô hình có thể trả sai cấu trúc hoặc quá dài nên phải kiểm tra lại
export function parseFeedback(text: string): string | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const value = (data as { nhan_xet?: unknown } | null)?.nhan_xet;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= MAX_FEEDBACK_CHARS ? trimmed : null;
}

const numbersIn = (text: string) =>
  (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((raw) => Number(raw.replace(',', '.')));

function collectNumbers(value: unknown, into: Set<number>) {
  if (typeof value === 'number') {
    into.add(Math.abs(value));
    into.add(Math.round(Math.abs(value)));
  } else if (typeof value === 'string') {
    // Tên chủ đề có thể chứa số, ví dụ "Part 5"
    for (const number of numbersIn(value)) into.add(number);
  } else if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, into);
  } else if (typeof value === 'object' && value !== null) {
    for (const item of Object.values(value)) collectNumbers(item, into);
  }
}

// Mọi số trong nhận xét phải có trong dữ liệu đầu vào (cho phép làm tròn tới số nguyên),
// nếu không thì coi là bịa số và dùng nhận xét dự phòng
export function numbersAreGrounded(text: string, input: FeedbackInput) {
  const allowed = new Set(FREE_NUMBERS);
  collectNumbers(input, allowed);
  return numbersIn(text).every((number) => allowed.has(number));
}

const formatPercent = (value: number) => `${String(value).replace('.', ',')}%`;
const joinNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} và ${names.at(-1)}`;

// Chủ đề cần ôn: ưu tiên chủ đề thuật toán gợi ý, thiếu thì lấy chủ đề yếu nhất của lượt này
export function focusTopics(input: FeedbackInput) {
  const names = input.chu_de_goi_y_on.map((topic) => topic.chu_de);
  for (const topic of input.theo_chu_de) {
    if (topic.dung < topic.tong && !names.includes(topic.chu_de)) names.push(topic.chu_de);
  }
  return names.slice(0, MAX_FOCUS_TOPICS);
}

// Nhận xét dựng từ thống kê, dùng khi không gọi được AI hoặc đã hết lượt trong ngày
export function buildFallbackFeedback(input: FeedbackInput) {
  const sentences = [
    `Bạn đạt ${input.diem_uoc_luong}/495 điểm ước lượng, đúng ${input.so_cau_dung}/${input.tong_so_cau} câu (${formatPercent(input.ty_le_dung)}).`,
  ];

  const strongest = [...input.theo_chu_de]
    .filter((topic) => topic.dung > 0)
    .sort((a, b) => b.ty_le_dung - a.ty_le_dung || b.tong - a.tong)[0];
  if (strongest) {
    sentences.push(
      `Chủ đề làm tốt nhất trong bài là ${strongest.chu_de} với ${strongest.dung}/${strongest.tong} câu đúng.`,
    );
  }

  const change = input.chenh_lech_diem_so_voi_lan_truoc;
  if (change !== null) {
    sentences.push(
      change === 0
        ? 'Điểm giữ nguyên so với lần làm trước.'
        : `So với lần làm trước, điểm ${change > 0 ? 'tăng' : 'giảm'} ${Math.abs(change)} điểm.`,
    );
  }

  const focus = focusTopics(input);
  if (focus.length > 0) {
    sentences.push(
      `${focus.length === 1 ? 'Chủ đề' : 'Hai chủ đề'} nên ôn tiếp là ${joinNames(focus)}.`,
      'Hãy làm bộ ôn tập gợi ý để luyện thêm các chủ đề này và đọc kỹ giải thích ở những câu chọn sai.',
    );
  } else {
    sentences.push('Bạn chưa có chủ đề yếu rõ rệt, hãy làm thêm đề mới để hệ thống có thêm dữ liệu.');
  }
  return sentences.join(' ');
}
