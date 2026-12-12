import { BANK_VERSION, parseBankFile } from './question-bank.js';

const content = {
  whyCorrect: 'Cần giới từ chỉ thời hạn.',
  whyWrong: 'To chỉ hướng, không chỉ thời hạn.',
  keyPoint: 'By + mốc thời gian.',
  similarExample: 'Submit it by Monday.',
};

const question = {
  part: 'PART_5',
  question: 'Submit the report _____ Friday.',
  options: ['by', 'to', 'for', 'in'],
  correct: 'A',
  topic: 'Giới từ',
  difficulty: 'EASY',
  explanation: 'By chỉ thời hạn.',
  source: 'Tự biên soạn',
  license: 'CC0-1.0',
};

const explanation = {
  question: question.question,
  passageTitle: null,
  selectedOption: 'B',
  content,
  model: 'gemini-3.5-flash-lite',
  promptVersion: 'explain-answer',
  inputTokens: 300,
  outputTokens: 200,
  reviewedAt: '2026-12-10T08:00:00.000Z',
};

const file = (overrides: object = {}) =>
  JSON.stringify({ version: BANK_VERSION, exportedAt: '2026-12-11', questions: [question], explanations: [explanation], ...overrides });

describe('parseBankFile', () => {
  it('chấp nhận gói hợp lệ, kể cả có BOM ở đầu', () => {
    const { bank, errors } = parseBankFile(`﻿${file()}`);
    expect(errors).toEqual([]);
    expect(bank?.questions).toHaveLength(1);
    expect(bank?.explanations[0].selectedOption).toBe('B');
  });

  it('báo lỗi JSON hỏng và sai phiên bản', () => {
    expect(parseBankFile('{').errors[0]).toMatch(/JSON không hợp lệ/);
    expect(parseBankFile(file({ version: 2 })).errors).toEqual(['"version" phải là 1']);
    expect(parseBankFile('[]').bank).toBeNull();
  });

  it('dùng lại bộ kiểm tra câu hỏi của import:questions', () => {
    const { bank, errors } = parseBankFile(file({ questions: [{ ...question, options: ['a', 'b'] }] }));
    expect(bank).toBeNull();
    expect(errors).toContain('questions: câu 1: "options" phải có đúng 4 lựa chọn không rỗng');
  });

  it('từ chối lời giải thích cho đáp án đúng', () => {
    const { errors } = parseBankFile(file({ explanations: [{ ...explanation, selectedOption: 'A' }] }));
    expect(errors).toEqual([
      'explanations[1]: lời giải thích phải dành cho lựa chọn sai, không phải đáp án đúng',
    ]);
  });

  it('từ chối lời giải thích của câu không có trong gói', () => {
    const { errors } = parseBankFile(file({ explanations: [{ ...explanation, passageTitle: 'Đoạn khác' }] }));
    expect(errors).toEqual(['explanations[1]: câu hỏi không có trong "questions"']);
  });

  it('từ chối nội dung sai cấu trúc và trường sai kiểu', () => {
    const { errors } = parseBankFile(
      file({
        explanations: [
          { ...explanation, content: { whyCorrect: 'x' }, selectedOption: 'E', inputTokens: -1, reviewedAt: 'không phải ngày' },
        ],
      }),
    );
    expect(errors).toEqual([
      'explanations[1]: "selectedOption" phải là A, B, C hoặc D',
      'explanations[1]: số token phải là số nguyên không âm hoặc null',
      'explanations[1]: "reviewedAt" không phải thời điểm hợp lệ',
      'explanations[1]: "content" phải có đủ bốn phần và không quá giới hạn số từ',
    ]);
  });
});
