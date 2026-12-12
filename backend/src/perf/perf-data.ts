// Tạo và dọn dữ liệu cho bài đo hiệu năng (perf/load-test.js).
// Mọi dữ liệu test nhận diện được qua email @perf.test (tên miền dành riêng cho thử nghiệm, RFC 2606)
// và tiêu đề đề thi bắt đầu bằng [PERF], nên cleanup không đụng tới dữ liệu thật.
// File này được chép vào image production (xem Dockerfile) nên chỉ import những file cũng được chép theo.
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { gradeAnswers } from '../attempts/scoring.js';
import type { OptionKey, PrismaClient } from '../generated/prisma/client.js';

export const PERF_DOMAIN = 'perf.test';
export const PERF_EXAM_PREFIX = '[PERF]';
export const PERF_TEACHER_EMAIL = `perf-teacher@${PERF_DOMAIN}`;
const OPTION_KEYS: OptionKey[] = ['A', 'B', 'C', 'D'];

export interface PerfOptions {
  students: number;
  // Số học viên có sẵn một lượt đang làm để đo nộp bài
  submitters: number;
  // Số lượt đã nộp trong lịch sử của mỗi học viên, để API thống kê có dữ liệu thật
  historyPerStudent: number;
  questionsPerExam: number;
  seed: number;
}

export const DEFAULT_PERF_OPTIONS: PerfOptions = {
  students: 50,
  submitters: 20,
  historyPerStudent: 5,
  questionsPerExam: 20,
  seed: 20261211,
};

export interface PerfData {
  createdAt: string;
  exams: { draft: string; submit: string };
  questionCount: number;
  // Học viên theo thứ tự; submitAttemptId chỉ có ở các học viên dùng cho kịch bản nộp bài
  students: { email: string; token: string; submitAttemptId: string | null }[];
}

export const perfStudentEmail = (index: number) =>
  `perf-${String(index + 1).padStart(3, '0')}@${PERF_DOMAIN}`;

export const isPerfEmail = (email: string) => email.toLowerCase().endsWith(`@${PERF_DOMAIN}`);

// Sinh số ngẫu nhiên có seed (mulberry32) để hai lần setup cho cùng dữ liệu, dễ so sánh kết quả đo
export function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Chọn tối đa count phần tử khác nhau, giữ thứ tự xáo trộn theo rng
export function pickItems<T>(items: T[], count: number, rng: () => number) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(count, copy.length));
}

// Câu trả lời giả lập: khoảng 90% câu có chọn, mỗi lựa chọn có xác suất như nhau
export function randomAnswers(questionIds: string[], rng: () => number, answerRate = 0.9) {
  return new Map<string, OptionKey | null>(
    questionIds.map((id) => [id, rng() < answerRate ? OPTION_KEYS[Math.floor(rng() * 4)] : null]),
  );
}

export class PerfDataExistsError extends Error {
  constructor() {
    super('Đã có dữ liệu đo hiệu năng từ lần trước. Chạy npm run perf:cleanup trước khi setup lại.');
  }
}

export async function setupPerfData(
  prisma: PrismaClient,
  jwtSecret: string,
  options: PerfOptions = DEFAULT_PERF_OPTIONS,
): Promise<PerfData> {
  if (await prisma.user.count({ where: { email: { endsWith: `@${PERF_DOMAIN}` } } })) {
    throw new PerfDataExistsError();
  }
  const rng = createRng(options.seed);
  const bank = await prisma.question.findMany({
    where: { archivedAt: null },
    select: { id: true, correctOption: true },
    orderBy: { id: 'asc' },
  });
  if (bank.length === 0) throw new Error('Ngân hàng câu hỏi trống, hãy nạp câu hỏi trước khi đo.');
  const questions = pickItems(bank, options.questionsPerExam, rng);
  const questionIds = questions.map((question) => question.id);

  // Mật khẩu ngẫu nhiên không ai biết; bài đo dùng JWT ký sẵn nên không cần đăng nhập
  const passwordHash = await bcrypt.hash(randomBytes(24).toString('hex'), 10);
  const now = Date.now();

  const created = await prisma.$transaction(
    async (tx) => {
      const teacher = await tx.user.create({
        data: { email: PERF_TEACHER_EMAIL, passwordHash, fullName: 'Giáo viên đo hiệu năng', role: 'TEACHER' },
      });
      const examData = (title: string, durationMinutes: number) => ({
        title: `${PERF_EXAM_PREFIX} ${title}`,
        status: 'PUBLISHED' as const,
        durationMinutes,
        createdById: teacher.id,
        questions: { create: questionIds.map((questionId, index) => ({ questionId, position: index + 1 })) },
      });
      const draftExam = await tx.exam.create({ data: examData('Lưu nháp', 120) });
      const submitExam = await tx.exam.create({ data: examData('Nộp bài', 60) });

      const students: { id: string; email: string; submitAttemptId: string | null }[] = [];
      for (let index = 0; index < options.students; index += 1) {
        const student = await tx.user.create({
          data: { email: perfStudentEmail(index), passwordHash, fullName: `Học viên đo ${index + 1}` },
        });

        // Lịch sử: các lượt đã nộp cách nhau một ngày, chấm bằng đúng hàm chấm của hệ thống
        for (let day = options.historyPerStudent; day >= 1; day -= 1) {
          const startedAt = new Date(now - day * 86_400_000);
          const result = gradeAnswers(questions, randomAnswers(questionIds, rng));
          await tx.attempt.create({
            data: {
              userId: student.id,
              examId: submitExam.id,
              status: 'SUBMITTED',
              startedAt,
              expiresAt: new Date(startedAt.getTime() + 60 * 60_000),
              submittedAt: new Date(startedAt.getTime() + 40 * 60_000),
              totalQuestions: questions.length,
              correctCount: result.correctCount,
              estimatedScore: result.estimatedScore,
              answers: {
                create: result.graded.map((item) => ({
                  questionId: item.questionId,
                  selectedOption: item.selectedOption,
                  isCorrect: item.isCorrect,
                })),
              },
            },
          });
        }

        // Lượt đang làm đã chọn đáp án, để kịch bản nộp bài chỉ đo thời gian chấm
        let submitAttemptId: string | null = null;
        if (index < options.submitters) {
          const attempt = await tx.attempt.create({
            data: {
              userId: student.id,
              examId: submitExam.id,
              startedAt: new Date(now),
              expiresAt: new Date(now + 60 * 60_000),
              totalQuestions: questions.length,
              answers: {
                create: [...randomAnswers(questionIds, rng)].map(([questionId, selectedOption]) => ({
                  questionId,
                  selectedOption,
                })),
              },
            },
          });
          submitAttemptId = attempt.id;
        }
        students.push({ id: student.id, email: student.email, submitAttemptId });
      }
      return { draftExam, submitExam, students };
    },
    { timeout: 300_000 },
  );

  // Token có cùng dạng với token đăng nhập thật (sub, role), sống 2 giờ, đủ cho một lần đo
  const jwt = new JwtService({ secret: jwtSecret, signOptions: { expiresIn: 7200 } });
  return {
    createdAt: new Date(now).toISOString(),
    exams: { draft: created.draftExam.id, submit: created.submitExam.id },
    questionCount: questions.length,
    students: await Promise.all(
      created.students.map(async (student) => ({
        email: student.email,
        token: await jwt.signAsync({ sub: student.id, role: 'STUDENT' }),
        submitAttemptId: student.submitAttemptId,
      })),
    ),
  };
}

// Xóa theo thứ tự ràng buộc: lượt làm bài (kéo theo câu trả lời, nhận xét) → đề [PERF] → tài khoản @perf.test
export async function cleanupPerfData(prisma: PrismaClient) {
  return prisma.$transaction(
    async (tx) => {
      const perfUser = { email: { endsWith: `@${PERF_DOMAIN}` } };
      const perfExam = { title: { startsWith: PERF_EXAM_PREFIX }, createdBy: perfUser };
      const attempts = await tx.attempt.deleteMany({
        where: { OR: [{ user: perfUser }, { exam: perfExam }] },
      });
      // Bộ ôn tập do học viên test tạo trong lúc đo (nếu có) cũng thuộc về tài khoản test
      const exams = await tx.exam.deleteMany({ where: { OR: [perfExam, { createdBy: perfUser }] } });
      const users = await tx.user.deleteMany({ where: perfUser });
      await tx.loginFailure.deleteMany({ where: { email: { endsWith: `@${PERF_DOMAIN}` } } });
      return { attempts: attempts.count, exams: exams.count, users: users.count };
    },
    { timeout: 120_000 },
  );
}
