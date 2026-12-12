import { GeminiClient, GeminiError } from '../src/ai/gemini.client.js';
import { OptionKey, Role } from '../src/generated/prisma/client.js';
import { createExam, createTestApp, createUser, resetDatabase, TestContext } from './helpers.js';

const { A, B } = OptionKey;
const usage = { promptTokens: 200, outputTokens: 60, thoughtTokens: 15, totalTokens: 275 };
// Chỉ dùng số có trong dữ liệu: điểm 250, 2/4 câu đúng
const aiText = 'Bạn đạt 250 điểm với 2/4 câu đúng. Chủ đề Từ loại làm tốt. Hãy ôn Thì động từ.';

// GeminiClient thật được thay bằng mock để test không gọi mạng
const gemini = {
  isConfigured: true,
  model: 'model-test',
  generateJsonWithUsage: vi.fn(),
};

describe('Nhận xét của AI sau bài (e2e)', () => {
  let context: TestContext;
  let teacher: Awaited<ReturnType<typeof createUser>>;
  let student: Awaited<ReturnType<typeof createUser>>;
  let exam: Awaited<ReturnType<typeof createExam>>;

  beforeAll(async () => {
    context = await createTestApp((builder) => builder.overrideProvider(GeminiClient).useValue(gemini));
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    gemini.isConfigured = true;
    gemini.generateJsonWithUsage.mockReset();
    gemini.generateJsonWithUsage.mockResolvedValue({ text: JSON.stringify({ nhan_xet: aiText }), usage });
    teacher = await createUser(context, Role.TEACHER);
    student = await createUser(context);
    exam = await createExam(context, teacher.id, [
      { topic: 'Từ loại', correctOption: A },
      { topic: 'Từ loại', correctOption: A },
      { topic: 'Thì động từ', correctOption: A },
      { topic: 'Thì động từ', correctOption: A },
    ]);
  });

  afterAll(async () => {
    await context.app.close();
  });

  // Đúng 2 câu Từ loại, sai 2 câu Thì động từ
  async function takeExam(user = student, submit = true) {
    const started = await context
      .http()
      .post(`/api/exams/${exam.exam.id}/attempts`)
      .set('Cookie', user.cookie)
      .expect(201);
    const attemptId = started.body.id as string;
    await context
      .http()
      .put(`/api/attempts/${attemptId}/answers`)
      .set('Cookie', user.cookie)
      .send({
        answers: exam.questions.map((question, index) => ({
          questionId: question.id,
          selectedOption: index < 2 ? A : B,
        })),
      })
      .expect(200);
    if (submit) {
      await context.http().post(`/api/attempts/${attemptId}/submit`).set('Cookie', user.cookie).expect(200);
    }
    return attemptId;
  }

  const feedback = (attemptId: string, user = student) =>
    context.http().get(`/api/attempts/${attemptId}/feedback`).set('Cookie', user.cookie);

  it('gọi AI một lần rồi dùng bản đã lưu', async () => {
    const attemptId = await takeExam();
    const first = await feedback(attemptId).expect(200);
    expect(first.body).toEqual({ content: aiText, source: 'AI' });
    const second = await feedback(attemptId).expect(200);
    expect(second.body).toEqual({ content: aiText, source: 'AI' });
    expect(gemini.generateJsonWithUsage).toHaveBeenCalledTimes(1);

    const saved = await context.prisma.attemptFeedback.findUniqueOrThrow({ where: { attemptId } });
    expect(saved).toMatchObject({
      model: 'model-test',
      promptVersion: 'attempt-feedback',
      inputTokens: 200,
      outputTokens: 75,
    });
  });

  it('chỉ gửi số liệu, không gửi tên hay email của học viên', async () => {
    const attemptId = await takeExam();
    await feedback(attemptId).expect(200);
    const [prompt, , options] = gemini.generateJsonWithUsage.mock.calls[0] as [string, object, object];
    expect(prompt).not.toContain(student.email);
    expect(prompt).not.toContain(student.fullName);
    expect(prompt).not.toContain(student.id);
    expect(prompt).toContain('"diem_uoc_luong": 250');
    expect(prompt).toContain('Thì động từ');
    expect(options).toMatchObject({ timeoutMs: 15000, retry: false });
  });

  it('hết lượt trong ngày thì trả nhận xét dựng từ thống kê, không gọi AI', async () => {
    const attemptId = await takeExam();
    await context.prisma.$executeRaw`
      INSERT INTO ai_usage (user_id, date, count)
      VALUES (${student.id}::uuid, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 5)
    `;
    const response = await feedback(attemptId).expect(200);
    expect(response.body.source).toBe('FALLBACK');
    expect(response.body.content).toContain('250/495');
    expect(gemini.generateJsonWithUsage).not.toHaveBeenCalled();
    expect(await context.prisma.attemptFeedback.count()).toBe(0);
  });

  it('mỗi lượt gọi mới đều bị tính, tới giới hạn thì dừng gọi', async () => {
    gemini.generateJsonWithUsage.mockRejectedValue(new GeminiError('unavailable'));
    const attemptId = await takeExam();
    for (let index = 0; index < 6; index += 1) await feedback(attemptId).expect(200);
    expect(gemini.generateJsonWithUsage).toHaveBeenCalledTimes(5);
  });

  it('AI lỗi vẫn có nhận xét, lần sau AI chạy lại được thì lưu bản của AI', async () => {
    gemini.generateJsonWithUsage.mockRejectedValueOnce(new GeminiError('unavailable'));
    const attemptId = await takeExam();
    const failed = await feedback(attemptId).expect(200);
    expect(failed.body.source).toBe('FALLBACK');
    expect(failed.body.content).toContain('Thì động từ');
    expect(await context.prisma.attemptFeedback.count()).toBe(0);

    const retried = await feedback(attemptId).expect(200);
    expect(retried.body).toEqual({ content: aiText, source: 'AI' });
  });

  it('AI bịa số hoặc trả sai định dạng thì dùng nhận xét dự phòng', async () => {
    const attemptId = await takeExam();
    gemini.generateJsonWithUsage.mockResolvedValueOnce({
      text: JSON.stringify({ nhan_xet: 'Bạn tiến bộ 37% so với tháng trước.' }),
      usage,
    });
    expect((await feedback(attemptId).expect(200)).body.source).toBe('FALLBACK');
    gemini.generateJsonWithUsage.mockResolvedValueOnce({ text: 'không phải JSON', usage });
    expect((await feedback(attemptId).expect(200)).body.source).toBe('FALLBACK');
    expect(await context.prisma.attemptFeedback.count()).toBe(0);
  });

  it('chưa cấu hình Gemini thì trả nhận xét dự phòng và không tính lượt', async () => {
    gemini.isConfigured = false;
    const attemptId = await takeExam();
    expect((await feedback(attemptId).expect(200)).body.source).toBe('FALLBACK');
    expect(await context.prisma.aiUsage.count()).toBe(0);
  });

  it('không xem được nhận xét lượt của người khác hay lượt chưa nộp', async () => {
    const attemptId = await takeExam();
    const other = await createUser(context);
    await feedback(attemptId, other).expect(403);
    await feedback(attemptId, teacher).expect(403);

    const unfinished = await takeExam(other, false);
    await feedback(unfinished, other).expect(409);
    expect(gemini.generateJsonWithUsage).not.toHaveBeenCalled();
  });
});
