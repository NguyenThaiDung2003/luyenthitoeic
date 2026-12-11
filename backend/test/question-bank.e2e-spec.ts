import { ExplanationStatus } from '../src/generated/prisma/client.js';
import {
  type BankExplanation,
  importExplanations,
  importQuestions,
  type QuestionBank,
} from '../src/questions/question-bank.js';
import { createTestApp, resetDatabase, TestContext } from './helpers.js';

const content = {
  whyCorrect: 'Thông tin nằm ở câu thứ hai của đoạn văn.',
  whyWrong: 'Đoạn văn không nhắc tới văn phòng ở Hải Phòng.',
  keyPoint: 'Tìm từ đồng nghĩa với cụm trong câu hỏi.',
  similarExample: 'The office will open next month.',
};

const bank: QuestionBank = {
  version: 1,
  exportedAt: '2026-12-11',
  questions: [
    {
      part: 'PART_5',
      question: 'Submit the report _____ Friday.',
      options: ['by', 'to', 'for', 'in'],
      correct: 'A',
      topic: 'Giới từ',
      difficulty: 'EASY',
      explanation: 'By chỉ thời hạn.',
      source: 'Tự biên soạn',
      license: 'CC0-1.0',
    },
    {
      part: 'PART_7',
      question: 'What is indicated about the new center?',
      options: ['It opens soon', 'It is closed', 'It moved', 'It is small'],
      correct: 'A',
      topic: 'Câu hỏi chi tiết',
      difficulty: 'MEDIUM',
      explanation: 'Đoạn văn nói trung tâm sắp mở.',
      source: 'Tự biên soạn',
      license: 'CC0-1.0',
      passage: { title: 'Thông báo nội bộ', content: 'The new center opens next month.' },
    },
  ],
  explanations: [
    {
      question: 'What is indicated about the new center?',
      passageTitle: 'Thông báo nội bộ',
      selectedOption: 'C',
      content,
      model: 'gemini-3.5-flash-lite',
      promptVersion: 'explain-answer',
      inputTokens: 300,
      outputTokens: 180,
      reviewedAt: '2026-12-10T08:00:00.000Z',
    },
  ],
};

describe('Nạp gói ngân hàng câu hỏi (e2e)', () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
  });

  afterAll(async () => {
    await context.app.close();
  });

  const load = (explanations: BankExplanation[] = bank.explanations) =>
    context.prisma.$transaction(async (tx) => ({
      questions: await importQuestions(tx, bank.questions),
      explanations: await importExplanations(tx, explanations),
    }));

  it('nạp câu hỏi và gắn lời giải thích đã duyệt vào đúng câu', async () => {
    const result = await load();
    expect(result).toEqual({
      questions: { created: 2, skipped: 0 },
      explanations: { created: 1, skipped: 0 },
    });

    const stored = await context.prisma.aiExplanation.findFirstOrThrow({ include: { question: true } });
    expect(stored.question.content).toBe('What is indicated about the new center?');
    expect(stored).toMatchObject({
      selectedOption: 'C',
      status: ExplanationStatus.APPROVED,
      reviewedById: null,
      content,
      inputTokens: 300,
    });
    expect(stored.reviewedAt?.toISOString()).toBe('2026-12-10T08:00:00.000Z');
  });

  it('nạp lần hai không tạo bản trùng', async () => {
    await load();
    const again = await load();

    expect(again).toEqual({
      questions: { created: 0, skipped: 2 },
      explanations: { created: 0, skipped: 1 },
    });
    expect(await context.prisma.question.count()).toBe(2);
    expect(await context.prisma.passage.count()).toBe(1);
    expect(await context.prisma.aiExplanation.count()).toBe(1);
  });

  it('không tìm thấy câu của lời giải thích thì hủy cả giao dịch', async () => {
    const orphan = { ...bank.explanations[0], passageTitle: 'Đoạn văn không có' };

    await expect(load([orphan])).rejects.toThrow(/Không tìm thấy câu hỏi/);
    expect(await context.prisma.question.count()).toBe(0);
    expect(await context.prisma.aiExplanation.count()).toBe(0);
  });
});
