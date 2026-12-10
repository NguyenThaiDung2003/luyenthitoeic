import { describe, expect, it } from 'vitest';
import {
  buildFallbackFeedback,
  buildFeedbackInput,
  focusTopics,
  numbersAreGrounded,
  parseFeedback,
} from './attempt-feedback.js';

const input = buildFeedbackInput({
  estimatedScore: 300,
  correctCount: 12,
  totalQuestions: 20,
  topics: [
    { name: 'Từ loại', correct: 6, total: 6 },
    { name: 'Thì động từ', correct: 2, total: 8 },
    { name: 'Giới từ', correct: 4, total: 6 },
  ],
  trend: [
    { estimatedScore: 250, correctCount: 10, totalQuestions: 20 },
    { estimatedScore: 300, correctCount: 12, totalQuestions: 20 },
  ],
  weakTopics: [{ name: 'Thì động từ', accuracy: 30.8 }],
});

describe('buildFeedbackInput', () => {
  it('tính tỷ lệ, chênh lệch điểm và xếp chủ đề từ yếu đến mạnh', () => {
    expect(input.ty_le_dung).toBe(60);
    expect(input.chenh_lech_diem_so_voi_lan_truoc).toBe(50);
    expect(input.theo_chu_de.map((topic) => topic.chu_de)).toEqual(['Thì động từ', 'Giới từ', 'Từ loại']);
    expect(input.theo_chu_de[1].ty_le_dung).toBe(66.7);
  });

  it('lượt đầu tiên không có chênh lệch', () => {
    const first = buildFeedbackInput({
      estimatedScore: 100,
      correctCount: 1,
      totalQuestions: 5,
      topics: [{ name: 'A', correct: 1, total: 5 }],
      trend: [{ estimatedScore: 100, correctCount: 1, totalQuestions: 5 }],
      weakTopics: [],
    });
    expect(first.chenh_lech_diem_so_voi_lan_truoc).toBeNull();
  });
});

describe('buildFallbackFeedback', () => {
  it('nêu điểm, chủ đề mạnh, xu hướng và 2 chủ đề cần ôn', () => {
    const text = buildFallbackFeedback(input);
    expect(text).toContain('300/495');
    expect(text).toContain('Từ loại với 6/6 câu đúng');
    expect(text).toContain('tăng 50 điểm');
    // Chủ đề gợi ý đứng trước, thiếu thì bổ sung chủ đề yếu của lượt
    expect(text).toContain('Thì động từ và Giới từ');
    expect(focusTopics(input)).toEqual(['Thì động từ', 'Giới từ']);
  });

  it('không có chủ đề yếu thì khuyên làm thêm đề', () => {
    const perfect = buildFeedbackInput({
      estimatedScore: 495,
      correctCount: 5,
      totalQuestions: 5,
      topics: [{ name: 'A', correct: 5, total: 5 }],
      trend: [{ estimatedScore: 495, correctCount: 5, totalQuestions: 5 }],
      weakTopics: [],
    });
    const text = buildFallbackFeedback(perfect);
    expect(text).toContain('chưa có chủ đề yếu');
    expect(text).not.toContain('lần làm trước');
  });

  it('nhận xét dự phòng luôn qua được bước kiểm tra số', () => {
    expect(numbersAreGrounded(buildFallbackFeedback(input), input)).toBe(true);
  });
});

describe('numbersAreGrounded', () => {
  it('chấp nhận số có trong dữ liệu, kể cả dấu phẩy thập phân và làm tròn', () => {
    expect(numbersAreGrounded('Bạn đạt 300 điểm, chủ đề Giới từ đúng 66,7%.', input)).toBe(true);
    expect(numbersAreGrounded('Thì động từ chỉ khoảng 31%, hãy ôn 2 chủ đề.', input)).toBe(true);
  });

  it('từ chối số không có trong dữ liệu', () => {
    expect(numbersAreGrounded('Bạn đã tiến bộ 75% so với tuần trước.', input)).toBe(false);
    expect(numbersAreGrounded('Hãy làm thêm 30 câu mỗi ngày.', input)).toBe(false);
  });
});

describe('parseFeedback', () => {
  it('lấy nội dung và bỏ khoảng trắng thừa', () => {
    expect(parseFeedback(JSON.stringify({ nhan_xet: '  Tốt.  ' }))).toBe('Tốt.');
  });

  it('loại đầu ra rỗng, sai cấu trúc hoặc quá dài', () => {
    expect(parseFeedback('không phải JSON')).toBeNull();
    expect(parseFeedback(JSON.stringify({ nhan_xet: '   ' }))).toBeNull();
    expect(parseFeedback(JSON.stringify({ text: 'Tốt' }))).toBeNull();
    expect(parseFeedback(JSON.stringify({ nhan_xet: 'a'.repeat(1201) }))).toBeNull();
  });
});
