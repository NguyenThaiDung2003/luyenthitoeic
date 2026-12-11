import { JwtService } from '@nestjs/jwt';
import { cleanupPerfData, PerfDataExistsError, setupPerfData } from '../src/perf/perf-data.js';
import { createExam, createTestApp, createUser, resetDatabase, TestContext } from './helpers.js';

const SECRET = process.env.JWT_SECRET ?? '';
const OPTIONS = { students: 4, submitters: 2, historyPerStudent: 3, questionsPerExam: 5, seed: 7 };

describe('Dữ liệu đo hiệu năng (e2e)', () => {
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

  it('tạo tài khoản, đề, lịch sử và token dùng được với API thật', async () => {
    const teacher = await createUser(context, 'TEACHER');
    await createExam(context, teacher.id, [{ topic: 'Giới từ', correctOption: 'A' }, { topic: 'Giới từ', correctOption: 'B' }, { topic: 'Từ loại', correctOption: 'C' }, { topic: 'Từ loại', correctOption: 'D' }, { topic: 'Đại từ', correctOption: 'A' }, { topic: 'Đại từ', correctOption: 'B' }]);

    const data = await setupPerfData(context.prisma, SECRET, OPTIONS);

    expect(data.students).toHaveLength(4);
    expect(data.questionCount).toBe(5);
    expect(data.students.filter((student) => student.submitAttemptId)).toHaveLength(2);
    expect(await context.prisma.attempt.count({ where: { status: 'SUBMITTED' } })).toBe(4 * 3);
    const payload = new JwtService({ secret: SECRET }).verify<{ role: string }>(data.students[0].token);
    expect(payload.role).toBe('STUDENT');

    // Token ký sẵn dùng được như cookie đăng nhập: thống kê có dữ liệu lịch sử, nộp bài thành công
    const cookie = `access_token=${data.students[0].token}`;
    const overview = await context.http().get('/api/stats/me/overview').set('Cookie', cookie).expect(200);
    expect(overview.body.completedExams).toBe(3);
    await context
      .http()
      .post(`/api/attempts/${data.students[0].submitAttemptId}/submit`)
      .set('Cookie', cookie)
      .expect(200);
    await context.http().post(`/api/exams/${data.exams.draft}/attempts`).set('Cookie', cookie).expect(201);
  });

  it('từ chối setup khi còn dữ liệu cũ', async () => {
    const teacher = await createUser(context, 'TEACHER');
    await createExam(context, teacher.id, [{ topic: 'Giới từ', correctOption: 'A' }, { topic: 'Từ loại', correctOption: 'B' }]);
    await setupPerfData(context.prisma, SECRET, OPTIONS);

    await expect(setupPerfData(context.prisma, SECRET, OPTIONS)).rejects.toBeInstanceOf(PerfDataExistsError);
  });

  it('cleanup chỉ xóa dữ liệu test, giữ người dùng, đề và câu hỏi thật', async () => {
    const teacher = await createUser(context, 'TEACHER');
    const student = await createUser(context);
    const { exam } = await createExam(context, teacher.id, [
      { topic: 'Giới từ', correctOption: 'A' },
      { topic: 'Từ loại', correctOption: 'B' },
      { topic: 'Đại từ', correctOption: 'C' },
    ]);
    const data = await setupPerfData(context.prisma, SECRET, OPTIONS);
    // Lượt của học viên thật trên đề thật phải còn nguyên sau cleanup
    await context.http().post(`/api/exams/${exam.id}/attempts`).set('Cookie', student.cookie).expect(201);

    const result = await cleanupPerfData(context.prisma);

    expect(result).toEqual({ attempts: 4 * 3 + 2, exams: 2, users: 5 });
    expect(await context.prisma.user.count({ where: { email: { endsWith: '@perf.test' } } })).toBe(0);
    expect(await context.prisma.user.count()).toBe(2);
    expect(await context.prisma.exam.count()).toBe(1);
    expect(await context.prisma.attempt.count()).toBe(1);
    expect(await context.prisma.question.count()).toBe(3);
    expect(data.exams.draft).not.toBe(exam.id);
  });
});
