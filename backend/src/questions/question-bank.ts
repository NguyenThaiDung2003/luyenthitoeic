// Gói ngân hàng câu hỏi và lời giải thích đã duyệt, dùng để chuyển dữ liệu từ CSDL này sang CSDL khác.
// Mã uuid khác nhau giữa hai CSDL nên lời giải thích gắn với câu hỏi theo nội dung câu và tiêu đề đoạn văn.
// File này được chép vào image production (xem Dockerfile) nên chỉ import những file cũng được chép theo.
import { parseExplanation, type Explanation } from '../ai/explanation.schema.js';
import type { Prisma } from '../generated/prisma/client.js';
import { type ImportQuestion, parseImportFile } from './import-validator.js';

const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;
export const BANK_VERSION = 1;

export interface BankExplanation {
  question: string;
  // null với câu Part 5 không có đoạn văn
  passageTitle: string | null;
  selectedOption: (typeof OPTION_KEYS)[number];
  content: Explanation;
  model: string;
  promptVersion: string;
  inputTokens: number | null;
  outputTokens: number | null;
  reviewedAt: string | null;
}

export interface QuestionBank {
  version: number;
  exportedAt: string;
  questions: ImportQuestion[];
  explanations: BankExplanation[];
}

// Khóa so khớp câu hỏi giữa hai CSDL
export const questionKey = (question: string, passageTitle: string | null | undefined) =>
  `${passageTitle ?? ''}\u0000${question}`;

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isCount = (value: unknown) =>
  value === null || value === undefined || (Number.isInteger(value) && (value as number) >= 0);

// Kiểm tra toàn bộ file và gom mọi lỗi, để sửa một lần rồi mới nạp
export function parseBankFile(text: string): { bank: QuestionBank | null; errors: string[] } {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch (error) {
    return { bank: null, errors: [`JSON không hợp lệ: ${(error as Error).message}`] };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { bank: null, errors: ['File phải là một đối tượng có "questions" và "explanations"'] };
  }
  const record = data as Record<string, unknown>;
  if (record.version !== BANK_VERSION) {
    return { bank: null, errors: [`"version" phải là ${BANK_VERSION}`] };
  }
  if (!Array.isArray(record.questions) || !Array.isArray(record.explanations)) {
    return { bank: null, errors: ['"questions" và "explanations" phải là mảng'] };
  }

  // Phần câu hỏi dùng chung bộ kiểm tra với import:questions
  const parsed = parseImportFile(JSON.stringify(record.questions));
  const errors = parsed.errors.map((error) => `questions: ${error.message}`);

  const correctByKey = new Map(
    parsed.items.map((item) => [questionKey(item.question, item.passage?.title), item.correct]),
  );
  record.explanations.forEach((raw: unknown, index) => {
    const prefix = `explanations[${index + 1}]`;
    if (typeof raw !== 'object' || raw === null) {
      errors.push(`${prefix}: phải là một đối tượng`);
      return;
    }
    const item = raw as Record<string, unknown>;
    if (!isText(item.question)) errors.push(`${prefix}: thiếu "question"`);
    if (item.passageTitle !== null && !isText(item.passageTitle)) {
      errors.push(`${prefix}: "passageTitle" phải là chuỗi hoặc null`);
    }
    if (!OPTION_KEYS.includes(item.selectedOption as never)) {
      errors.push(`${prefix}: "selectedOption" phải là A, B, C hoặc D`);
    }
    if (!isText(item.model) || !isText(item.promptVersion)) {
      errors.push(`${prefix}: thiếu "model" hoặc "promptVersion"`);
    }
    if (!isCount(item.inputTokens) || !isCount(item.outputTokens)) {
      errors.push(`${prefix}: số token phải là số nguyên không âm hoặc null`);
    }
    if (
      item.reviewedAt != null &&
      (typeof item.reviewedAt !== 'string' || Number.isNaN(Date.parse(item.reviewedAt)))
    ) {
      errors.push(`${prefix}: "reviewedAt" không phải thời điểm hợp lệ`);
    }
    // Nội dung phải qua đúng bộ kiểm tra như lúc sinh, tránh nạp bản sai cấu trúc
    if (!parseExplanation(JSON.stringify(item.content ?? null))) {
      errors.push(`${prefix}: "content" phải có đủ bốn phần và không quá giới hạn số từ`);
    }
    if (parsed.errors.length === 0 && isText(item.question)) {
      const correct = correctByKey.get(questionKey(item.question, item.passageTitle as string | null));
      if (!correct) {
        errors.push(`${prefix}: câu hỏi không có trong "questions"`);
      } else if (correct === item.selectedOption) {
        errors.push(`${prefix}: lời giải thích phải dành cho lựa chọn sai, không phải đáp án đúng`);
      }
    }
  });

  if (errors.length > 0) return { bank: null, errors };
  return {
    bank: {
      version: BANK_VERSION,
      exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : '',
      questions: parsed.items,
      explanations: record.explanations as BankExplanation[],
    },
    errors: [],
  };
}

// Nạp câu hỏi trong giao dịch đã mở; câu đã có (cùng nội dung và đoạn văn) thì bỏ qua
export async function importQuestions(tx: Prisma.TransactionClient, items: ImportQuestion[]) {
  let created = 0;
  let skipped = 0;
  for (const item of items) {
    const topic = await tx.topic.upsert({
      where: { name: item.topic.trim() },
      update: {},
      create: { name: item.topic.trim() },
    });

    let passageId: string | null = null;
    if (item.passage) {
      const passage =
        (await tx.passage.findFirst({
          where: { title: item.passage.title, content: item.passage.content },
        })) ??
        (await tx.passage.create({
          data: { ...item.passage, source: item.source, license: item.license },
        }));
      passageId = passage.id;
    }

    // Bỏ qua câu đã có để chạy lại script không tạo bản trùng
    const existing = await tx.question.findFirst({
      where: { content: item.question, passageId, archivedAt: null },
    });
    if (existing) {
      skipped += 1;
      continue;
    }

    await tx.question.create({
      data: {
        part: item.part,
        content: item.question,
        options: item.options,
        correctOption: item.correct,
        difficulty: item.difficulty,
        explanation: item.explanation,
        source: item.source,
        license: item.license,
        topicId: topic.id,
        passageId,
      },
    });
    created += 1;
  }
  return { created, skipped };
}

// Nạp lời giải thích đã duyệt; gọi sau importQuestions trong cùng giao dịch
export async function importExplanations(tx: Prisma.TransactionClient, items: BankExplanation[]) {
  let created = 0;
  let skipped = 0;
  for (const item of items) {
    const question = await tx.question.findFirst({
      where: {
        content: item.question,
        archivedAt: null,
        ...(item.passageTitle === null ? { passageId: null } : { passage: { title: item.passageTitle } }),
      },
      select: { id: true },
    });
    // Ném lỗi để cả giao dịch bị hủy, không nạp dở dang
    if (!question) throw new Error(`Không tìm thấy câu hỏi cho lời giải thích: ${item.question.slice(0, 80)}`);

    const existing = await tx.aiExplanation.findUnique({
      where: {
        questionId_selectedOption_promptVersion: {
          questionId: question.id,
          selectedOption: item.selectedOption,
          promptVersion: item.promptVersion,
        },
      },
      select: { id: true },
    });
    if (existing) {
      skipped += 1;
      continue;
    }

    await tx.aiExplanation.create({
      data: {
        questionId: question.id,
        selectedOption: item.selectedOption,
        content: item.content as unknown as Prisma.InputJsonValue,
        model: item.model,
        promptVersion: item.promptVersion,
        inputTokens: item.inputTokens,
        outputTokens: item.outputTokens,
        // Đã được giáo viên duyệt ở CSDL nguồn; người duyệt không có ở CSDL đích nên để trống
        status: 'APPROVED',
        reviewedAt: item.reviewedAt ? new Date(item.reviewedAt) : new Date(),
      },
    });
    created += 1;
  }
  return { created, skipped };
}
