import { runExplanationGeneration } from '../src/ai/explanation-generation.js';
import type { BatchRequest, GeminiClient } from '../src/ai/gemini.client.js';
import { ExplanationStatus, OptionKey, Role } from '../src/generated/prisma/client.js';
import { createExam, createTestApp, createUser, resetDatabase, TestContext } from './helpers.js';

const { A, B, C } = OptionKey;
const content = {
  whyCorrect: 'Vì đúng',
  whyWrong: 'Vì sai',
  keyPoint: 'Ghi nhớ',
  similarExample: 'She arrived early.',
};
// Đầu ra của mô hình theo prompt explain-answer dùng khóa tiếng Việt
const modelOutput = JSON.stringify({
  vi_sao_dung: 'Vì đúng',
  vi_sao_sai: 'Vì sai',
  diem_kien_thuc: 'Ghi nhớ',
  vi_du_tuong_tu: 'She arrived early.',
});
const usage = { promptTokens: 100, outputTokens: 40, thoughtTokens: 10, totalTokens: 150 };

describe('AI giải thích đáp án (e2e)', () => {
  let context: TestContext;
  let teacher: Awaited<ReturnType<typeof createUser>>;
  let student: Awaited<ReturnType<typeof createUser>>;
  let exam: Awaited<ReturnType<typeof createExam>>;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(context.prisma);
    teacher = await createUser(context, Role.TEACHER);
    student = await createUser(context);
    // Câu 1 chọn sai (B), câu 2 chọn đúng, câu 3 bỏ trống, câu 4 chọn sai (B)
    exam = await createExam(context, teacher.id, [
      { topic: 'T', correctOption: A },
      { topic: 'T', correctOption: A },
      { topic: 'T', correctOption: A },
      { topic: 'T', correctOption: A },
    ]);
  });

  afterAll(async () => {
    await context.app.close();
  });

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
        answers: [
          { questionId: exam.questions[0].id, selectedOption: B },
          { questionId: exam.questions[1].id, selectedOption: A },
          { questionId: exam.questions[3].id, selectedOption: B },
        ],
      })
      .expect(200);
    if (submit) {
      await context
        .http()
        .post(`/api/attempts/${attemptId}/submit`)
        .set('Cookie', user.cookie)
        .expect(200);
    }
    return attemptId;
  }

  const addExplanation = (status: ExplanationStatus, selectedOption: OptionKey = B, index = 0, promptVersion = 'explain-answer') =>
    context.prisma.aiExplanation.create({
      data: {
        questionId: exam.questions[index].id,
        selectedOption,
        content,
        model: 'model-test',
        promptVersion,
        status,
      },
    });

  const explain = (attemptId: string, index = 0, user = student) =>
    context
      .http()
      .get(`/api/attempts/${attemptId}/questions/${exam.questions[index].id}/explanation`)
      .set('Cookie', user.cookie);
  const vote = (id: string, helpful: unknown, user = student) =>
    context
      .http()
      .post(`/api/ai-explanations/${id}/feedback`)
      .set('Cookie', user.cookie)
      .send({ helpful });
  const teacherApi = (method: 'get' | 'patch' | 'post', path: string, user = teacher) =>
    context.http()[method](`/api/teacher/ai-explanations${path}`).set('Cookie', user.cookie);

  describe('học viên xem giải thích', () => {
    it('trả bản đã duyệt kèm giải thích soạn sẵn', async () => {
      const approved = await addExplanation(ExplanationStatus.APPROVED);

      const response = await explain(await takeExam()).expect(200);

      expect(response.body).toEqual({
        explanation: { id: approved.id, content, helpful: null },
        prepared: 'Giải thích 1',
      });
    });

    it('không trả bản PENDING hay REJECTED', async () => {
      await addExplanation(ExplanationStatus.PENDING);
      await addExplanation(ExplanationStatus.REJECTED, B, 0, 'explanation-v1');
      const attemptId = await takeExam();

      const response = await explain(attemptId).expect(200);

      expect(response.body).toEqual({ explanation: null, prepared: 'Giải thích 1' });
    });

    it('chỉ trả bản của đúng lựa chọn học viên đã chọn', async () => {
      await addExplanation(ExplanationStatus.APPROVED, C);

      const response = await explain(await takeExam()).expect(200);

      expect(response.body.explanation).toBeNull();
    });

    it('chưa nộp bài thì không xem được, kể cả khi đã có bản duyệt', async () => {
      await addExplanation(ExplanationStatus.APPROVED);
      const response = await explain(await takeExam(student, false)).expect(409);
      expect(JSON.stringify(response.body)).not.toContain('Vì đúng');
    });

    it('chỉ xem được câu đã chọn sai', async () => {
      const attemptId = await takeExam();
      await explain(attemptId, 1).expect(422);
      await explain(attemptId, 2).expect(422);
    });

    it('không xem được qua lượt của người khác', async () => {
      const other = await createUser(context);
      await explain(await takeExam(), 0, other).expect(403);
    });

    it('học viên không gọi được API của giáo viên', async () => {
      const pending = await addExplanation(ExplanationStatus.PENDING);
      await teacherApi('get', '', student).expect(403);
      await teacherApi('post', `/${pending.id}/approve`, student).expect(403);
      expect((await context.prisma.aiExplanation.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe(
        ExplanationStatus.PENDING,
      );
    });
  });

  describe('giáo viên duyệt', () => {
    it('liệt kê theo trạng thái và chủ đề', async () => {
      await addExplanation(ExplanationStatus.PENDING);
      await addExplanation(ExplanationStatus.APPROVED, C);

      const pending = await teacherApi('get', '?status=PENDING').expect(200);
      expect(pending.body.total).toBe(1);
      expect(pending.body.items[0]).toMatchObject({
        selectedOption: 'B',
        status: 'PENDING',
        question: { content: 'Câu 1', correctOption: 'A', topic: { name: 'T' } },
      });

      const otherTopic = await context.prisma.topic.create({ data: { name: 'Khác' } });
      const byTopic = await teacherApi('get', `?topicId=${otherTopic.id}`).expect(200);
      expect(byTopic.body.total).toBe(0);
      await teacherApi('get', '?status=SAI').expect(400);
    });

    it('duyệt rồi học viên mới thấy', async () => {
      const pending = await addExplanation(ExplanationStatus.PENDING);
      const attemptId = await takeExam();
      expect((await explain(attemptId).expect(200)).body.explanation).toBeNull();

      const approved = await teacherApi('post', `/${pending.id}/approve`).expect(200);

      expect(approved.body).toMatchObject({ status: 'APPROVED', reviewedBy: { fullName: teacher.fullName } });
      expect((await explain(attemptId).expect(200)).body.explanation.id).toBe(pending.id);
    });

    it('loại thì học viên không thấy nữa', async () => {
      const approved = await addExplanation(ExplanationStatus.APPROVED);
      const attemptId = await takeExam();

      await teacherApi('post', `/${approved.id}/reject`).expect(200);

      expect((await explain(attemptId).expect(200)).body.explanation).toBeNull();
    });

    it('sửa nội dung và kiểm tra dữ liệu', async () => {
      const pending = await addExplanation(ExplanationStatus.PENDING);
      const edited = { ...content, keyPoint: '  Điểm mới  ' };

      const response = await teacherApi('patch', `/${pending.id}`).send({ content: edited }).expect(200);

      expect(response.body.content.keyPoint).toBe('Điểm mới');
      expect(response.body.status).toBe('PENDING');
      await teacherApi('patch', `/${pending.id}`).send({ content: { ...content, whyWrong: '' } }).expect(400);
      await teacherApi('patch', `/${pending.id}`)
        .send({ content: { ...content, whyWrong: Array.from({ length: 250 }, () => 'từ').join(' ') } })
        .expect(400);
      await teacherApi('patch', '/00000000-0000-4000-8000-000000000000').send({ content }).expect(404);
    });
  });

  describe('phản hồi', () => {
    it('mỗi người một phiếu, đổi ý thì cập nhật số đếm', async () => {
      const approved = await addExplanation(ExplanationStatus.APPROVED);
      const attemptId = await takeExam();

      await vote(approved.id, true).expect(200);
      await vote(approved.id, true).expect(200);
      await vote(approved.id, false).expect(200);

      const stored = await context.prisma.aiExplanation.findUniqueOrThrow({ where: { id: approved.id } });
      expect(stored).toMatchObject({ helpfulCount: 0, notHelpfulCount: 1 });
      expect((await explain(attemptId).expect(200)).body.explanation.helpful).toBe(false);
    });

    it('không đánh giá được bản chưa duyệt', async () => {
      const pending = await addExplanation(ExplanationStatus.PENDING);
      await takeExam();
      await vote(pending.id, true).expect(404);
    });

    it('người chưa chọn đáp án đó không đánh giá được', async () => {
      const other = await createUser(context);
      const approved = await addExplanation(ExplanationStatus.APPROVED);
      await takeExam();
      await vote(approved.id, true, other).expect(403);
    });

    it('kiểm tra dữ liệu đầu vào', async () => {
      const approved = await addExplanation(ExplanationStatus.APPROVED);
      await takeExam();
      await vote(approved.id, 'co').expect(400);
    });
  });

  describe('script sinh sẵn', () => {
    // 4 câu × 3 đáp án sai = 12 cặp
    const TOTAL_PAIRS = 12;
    const fakeClient = () => {
      const batches = new Map<string, BatchRequest[]>();
      const client = {
        generateJsonWithUsage: vi.fn(async () => ({ text: modelOutput, usage })),
        createBatch: vi.fn(async (requests: BatchRequest[]) => {
          const name = `batches/job${batches.size + 1}`;
          batches.set(name, requests);
          return { name, state: 'BATCH_STATE_PENDING', done: false, succeeded: false, responses: [] };
        }),
        getBatch: vi.fn(async (name: string) => ({
          name,
          state: 'BATCH_STATE_SUCCEEDED',
          done: true,
          succeeded: true,
          responses: (batches.get(name) ?? []).map((request) => ({ key: request.key, text: modelOutput, usage })),
        })),
      };
      return client as typeof client & Pick<GeminiClient, 'generateJsonWithUsage' | 'createBatch' | 'getBatch'>;
    };
    const run = (client: ReturnType<typeof fakeClient>, mode: 'sync' | 'batch') =>
      runExplanationGeneration(context.prisma, client, { mode, template: 'Prompt', model: 'model-test', limit: 100 });

    it('chế độ đồng bộ: chạy hai lần không tạo bản trùng', async () => {
      const client = fakeClient();

      const first = await run(client, 'sync');
      const second = await run(client, 'sync');

      expect(first).toMatchObject({ missing: TOTAL_PAIRS, saved: TOTAL_PAIRS, failed: 0 });
      expect(second).toMatchObject({ missing: 0, saved: 0 });
      expect(client.generateJsonWithUsage).toHaveBeenCalledTimes(TOTAL_PAIRS);
      expect(await context.prisma.aiExplanation.count()).toBe(TOTAL_PAIRS);
      const stored = await context.prisma.aiExplanation.findFirstOrThrow();
      expect(stored).toMatchObject({
        status: ExplanationStatus.PENDING,
        model: 'model-test',
        promptVersion: 'explain-answer',
        inputTokens: 100,
        outputTokens: 50,
        content,
      });
    });

    it('chế độ Batch: gửi, thu kết quả, lần sau không gửi lại', async () => {
      const client = fakeClient();

      const submitted = await run(client, 'batch');
      expect(submitted).toMatchObject({ submitted: TOTAL_PAIRS, saved: 0 });
      expect(await context.prisma.aiBatchJob.count()).toBe(1);

      const collected = await run(client, 'batch');
      expect(collected).toMatchObject({ saved: TOTAL_PAIRS, missing: 0, submitted: 0 });

      const again = await run(client, 'batch');
      expect(again).toMatchObject({ saved: 0, missing: 0, submitted: 0 });
      expect(client.createBatch).toHaveBeenCalledTimes(1);
      expect(await context.prisma.aiExplanation.count()).toBe(TOTAL_PAIRS);
      expect((await context.prisma.aiBatchJob.findFirstOrThrow()).finishedAt).not.toBeNull();
    });

    it('bỏ qua cặp đã có lời giải thích ở bất kỳ trạng thái nào', async () => {
      await addExplanation(ExplanationStatus.REJECTED, B, 0, 'explanation-v1');
      const client = fakeClient();

      const summary = await run(client, 'sync');

      expect(summary.saved).toBe(TOTAL_PAIRS - 1);
      expect(await context.prisma.aiExplanation.count()).toBe(TOTAL_PAIRS);
    });

    it('không sinh cho câu đã lưu trữ và không gửi lại cặp đang chờ Batch', async () => {
      await context.prisma.question.update({ where: { id: exam.questions[3].id }, data: { archivedAt: new Date() } });
      const client = fakeClient();
      client.getBatch.mockImplementation(async (name: string) => ({
        name,
        state: 'BATCH_STATE_RUNNING',
        done: false,
        succeeded: false,
        responses: [],
      }));

      expect((await run(client, 'batch')).submitted).toBe(9);
      const second = await run(client, 'batch');

      expect(second).toMatchObject({ submitted: 0, missing: 0, pendingJobs: 1 });
      expect(client.createBatch).toHaveBeenCalledTimes(1);
    });
  });
});
