import { buildExplainPrompt, findMissing, pairKey } from './explanation-generation.js';
import { EXPLAIN_ANSWER_JSON_SCHEMA, parseExplainAnswer } from './explanation.schema.js';
import { GeminiClient, GeminiError, readBatchResult } from './gemini.client.js';
import { loadPrompt } from './request-explanation.js';

const vietnamese = { vi_sao_dung: 'a', vi_sao_sai: 'b', diem_kien_thuc: 'c', vi_du_tuong_tu: 'd' };
const stored = { whyCorrect: 'a', whyWrong: 'b', keyPoint: 'c', similarExample: 'd' };
const responseOf = (text: string, usageMetadata?: object) => ({
  candidates: [{ content: { parts: [{ text }] } }],
  usageMetadata,
});

describe('parseExplainAnswer', () => {
  it('đổi khóa tiếng Việt sang dạng lưu chung', () => {
    expect(parseExplainAnswer(JSON.stringify({ ...vietnamese, vi_sao_sai: ' b ' }))).toEqual(stored);
  });

  it.each([
    ['không phải JSON', 'xin chào'],
    ['dùng khóa cũ', JSON.stringify(stored)],
    ['thiếu trường', JSON.stringify({ vi_sao_dung: 'a' })],
    ['trường rỗng', JSON.stringify({ ...vietnamese, diem_kien_thuc: '' })],
    ['quá số từ', JSON.stringify({ ...vietnamese, vi_sao_dung: Array.from({ length: 201 }, () => 'từ').join(' ') })],
  ])('từ chối khi %s', (_, text) => {
    expect(parseExplainAnswer(text)).toBeNull();
  });

  it('schema yêu cầu đúng bốn trường tiếng Việt', () => {
    expect(EXPLAIN_ANSWER_JSON_SCHEMA.required).toEqual(Object.keys(vietnamese));
  });
});

describe('findMissing', () => {
  const questions = [
    { id: 'q1', correctOption: 'A' as const },
    { id: 'q2', correctOption: 'C' as const },
  ];

  it('mỗi câu ba cặp với các đáp án sai', () => {
    expect(findMissing(questions, []).map(pairKey)).toEqual(['q1:B', 'q1:C', 'q1:D', 'q2:A', 'q2:B', 'q2:D']);
  });

  it('bỏ cặp đã có và cặp đang chờ Batch', () => {
    const missing = findMissing(
      questions,
      [{ questionId: 'q1', selectedOption: 'B' }],
      [{ questionId: 'q2', selectedOption: 'D' }],
    );
    expect(missing.map(pairKey)).toEqual(['q1:C', 'q1:D', 'q2:A', 'q2:B']);
  });
});

describe('buildExplainPrompt', () => {
  it('có đủ dữ liệu đầu vào theo prompt explain-answer', () => {
    const template = loadPrompt('explain-answer');
    const prompt = buildExplainPrompt(
      template,
      {
        id: 'q1',
        part: 'PART_7',
        content: 'What is the memo about?',
        options: ['a', 'b', 'c', 'd'],
        correctOption: 'A',
        explanation: 'Giải thích soạn sẵn',
        topic: { name: 'Đọc hiểu' },
        passage: { title: 'Memo', content: 'Nội dung' },
      },
      'C',
    );
    for (const field of Object.keys(vietnamese)) expect(template).toContain(field);
    expect(prompt).toContain('"selectedOption": "C"');
    expect(prompt).toContain('"preparedExplanation": "Giải thích soạn sẵn"');
    expect(prompt).toContain('"passage"');
    expect(prompt).toContain('"topic": "Đọc hiểu"');
  });
});

describe('readBatchResult', () => {
  it('đọc kết quả ở response.inlinedResponses lồng hai lớp, trạng thái ở metadata', () => {
    const result = readBatchResult({
      name: 'batches/1',
      done: true,
      metadata: { state: 'BATCH_STATE_SUCCEEDED' },
      response: {
        inlinedResponses: {
          inlinedResponses: [
            {
              metadata: { key: 'q1:B' },
              response: responseOf('{"x":1}', {
                promptTokenCount: 10,
                candidatesTokenCount: 5,
                thoughtsTokenCount: 2,
                totalTokenCount: 17,
              }),
            },
            { metadata: { key: 'q1:C' }, error: { code: 400, message: 'lỗi' } },
          ],
        },
      },
    });
    expect(result).toMatchObject({ name: 'batches/1', state: 'BATCH_STATE_SUCCEEDED', done: true, succeeded: true });
    expect(result.responses).toEqual([
      { key: 'q1:B', text: '{"x":1}', usage: { promptTokens: 10, outputTokens: 5, thoughtTokens: 2, totalTokens: 17 } },
      { key: 'q1:C', error: 'lỗi' },
    ]);
  });

  it('đọc kết quả ở dest.inlinedResponses, trạng thái ở state', () => {
    const result = readBatchResult({
      name: 'batches/2',
      state: 'JOB_STATE_SUCCEEDED',
      dest: { inlinedResponses: [{ metadata: { key: 'k' }, response: responseOf('t') }] },
    });
    expect(result.succeeded).toBe(true);
    expect(result.responses[0]).toMatchObject({ key: 'k', text: 't' });
  });

  it.each([
    ['BATCH_STATE_PENDING', false, false],
    ['JOB_STATE_RUNNING', false, false],
    ['BATCH_STATE_FAILED', true, false],
    ['JOB_STATE_EXPIRED', true, false],
    ['BATCH_STATE_CANCELLED', true, false],
  ])('trạng thái %s: done=%s', (state, done, succeeded) => {
    expect(readBatchResult({ name: 'batches/3', metadata: { state } })).toMatchObject({ done, succeeded, responses: [] });
  });

  it('không lỗi với dữ liệu rác', () => {
    expect(readBatchResult(null)).toMatchObject({ state: 'UNKNOWN', done: false, responses: [] });
  });
});

describe('GeminiClient Batch', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'khoa-test';
    process.env.GEMINI_MODEL = 'model-test';
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gửi yêu cầu nội tuyến kèm key và schema tới model ghi đè', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ name: 'batches/abc', metadata: { state: 'BATCH_STATE_PENDING' } })),
    );

    const result = await new GeminiClient().createBatch([{ key: 'q1:B', prompt: 'P' }], { type: 'object' }, {
      model: 'model-batch',
    });

    expect(result).toMatchObject({ name: 'batches/abc', done: false });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/model-batch:batchGenerateContent');
    const body = JSON.parse(init.body as string);
    expect(body.batch.inputConfig.requests.requests[0]).toMatchObject({
      metadata: { key: 'q1:B' },
      request: {
        contents: [{ parts: [{ text: 'P' }] }],
        generationConfig: { responseJsonSchema: { type: 'object' } },
      },
    });
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('khoa-test');
  });

  it('báo lỗi kèm thông báo của Google để người chạy script biết lý do', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Batch API không hỗ trợ gói này' } }), { status: 400 }),
    );

    const error = await new GeminiClient().createBatch([{ key: 'k', prompt: 'P' }], {}).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(GeminiError);
    expect((error as GeminiError).detail).toBe('HTTP 400: Batch API không hỗ trợ gói này');
  });

  it('429 được báo là hết hạn mức', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 429 }));
    await expect(new GeminiClient().getBatch('batches/x')).rejects.toMatchObject({ kind: 'quota_exceeded' });
  });

  it('chặn tên job lạ để không gọi sang đường dẫn khác', async () => {
    await expect(new GeminiClient().getBatch('../models/x')).rejects.toBeInstanceOf(GeminiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
