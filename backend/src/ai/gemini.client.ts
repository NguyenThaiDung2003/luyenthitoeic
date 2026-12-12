import { Injectable, Logger } from '@nestjs/common';

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';
const API_URL = `${API_ROOT}/models`;
const TIMEOUT_MS = 20_000;
const TRANSIENT_STATUSES = new Set([500, 503]);
const RETRY_DELAYS_MS = [1000, 3000];

export type GeminiErrorKind = 'not_configured' | 'unavailable' | 'quota_exceeded';

export class GeminiError extends Error {
  // detail chỉ dùng cho log của script, không trả cho người dùng
  constructor(
    readonly kind: GeminiErrorKind,
    readonly detail?: string,
  ) {
    super(detail ? `Gemini: ${kind} (${detail})` : `Gemini: ${kind}`);
  }
}

export interface BatchRequest {
  key: string;
  prompt: string;
}

export interface BatchResponse {
  key: string;
  text?: string;
  usage?: GeminiUsage;
  error?: string;
}

export interface BatchResult {
  name: string;
  state: string;
  done: boolean;
  succeeded: boolean;
  responses: BatchResponse[];
}

const toUsage = (meta: GeminiResponse['usageMetadata']): GeminiUsage => ({
  promptTokens: meta?.promptTokenCount ?? 0,
  outputTokens: meta?.candidatesTokenCount ?? 0,
  thoughtTokens: meta?.thoughtsTokenCount ?? 0,
  totalTokens: meta?.totalTokenCount ?? 0,
});

const responseText = (data: GeminiResponse | null | undefined) =>
  (data?.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('');

type Json = Record<string, unknown>;
// Chỉ nhận chuỗi hoặc số; giá trị khác coi như không có
const pickText = (...values: unknown[]) => {
  const found = values.find((value) => typeof value === 'string' || typeof value === 'number');
  return found === undefined ? undefined : String(found);
};
const asObject = (value: unknown): Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : {};

// Danh sách kết quả có thể là mảng hoặc bọc thêm một lớp { inlinedResponses: [...] }
function inlinedList(container: unknown): unknown[] {
  const value = asObject(container).inlinedResponses;
  if (Array.isArray(value)) return value;
  const nested = asObject(value).inlinedResponses;
  return Array.isArray(nested) ? nested : [];
}

// Tài liệu Batch API ghi không thống nhất: trạng thái ở state hoặc metadata.state,
// kết quả ở response hoặc dest hoặc metadata.output, tên trạng thái JOB_STATE_* hoặc BATCH_STATE_*.
// Hàm này đọc được mọi dạng đó và không tin cấu trúc trả về.
export function readBatchResult(body: unknown): BatchResult {
  const root = asObject(body);
  const metadata = asObject(root.metadata);
  const name = pickText(root.name, metadata.name) ?? '';
  const state = pickText(metadata.state, root.state) ?? 'UNKNOWN';
  const succeeded = state.endsWith('_SUCCEEDED');
  const done =
    root.done === true || ['_SUCCEEDED', '_FAILED', '_CANCELLED', '_EXPIRED'].some((end) => state.endsWith(end));
  const containers = [root.response, root.dest, metadata.output, asObject(metadata.output).inlinedResponses, root];
  const list = containers.map(inlinedList).find((items) => items.length > 0) ?? [];
  const responses = list.map((raw): BatchResponse => {
    const item = asObject(raw);
    const key = pickText(asObject(item.metadata).key, item.key) ?? '';
    if (item.error) {
      const error = asObject(item.error);
      return { key, error: pickText(error.message, error.code) ?? 'lỗi không rõ' };
    }
    const response = asObject(item.response) as GeminiResponse;
    return { key, text: responseText(response), usage: toUsage(response.usageMetadata) };
  });
  return { name, state, done, succeeded, responses };
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    totalTokenCount?: number;
  };
}

export interface GeminiUsage {
  promptTokens: number;
  outputTokens: number;
  // Token suy nghĩ của model, vẫn tính phí nhưng không nằm trong outputTokens
  thoughtTokens: number;
  totalTokens: number;
}

export interface GenerateOptions {
  // Ghi đè GEMINI_MODEL, dùng cho script để không tranh hạn mức với production
  model?: string;
  timeoutMs?: number;
  temperature?: number;
  // false: không thử lại khi 503, dùng cho lời gọi người dùng đang chờ để không vượt timeout
  retry?: boolean;
}

function requestBody(prompt: string, schema: object, options: GenerateOptions) {
  return {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: schema,
      temperature: options.temperature ?? 0.3,
    },
  };
}

@Injectable()
export class GeminiClient {
  private readonly logger = new Logger(GeminiClient.name);

  get isConfigured() {
    return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL);
  }

  get model() {
    return process.env.GEMINI_MODEL ?? '';
  }

  // Lỗi từ Google chỉ ghi mã trạng thái, không trả nội dung cho người dùng
  async generateJson(prompt: string, schema: object) {
    return (await this.generateJsonWithUsage(prompt, schema)).text;
  }

  // Trả thêm số token để script sinh dữ liệu ghi log chi phí
  async generateJsonWithUsage(prompt: string, schema: object, options: GenerateOptions = {}) {
    const model = options.model ?? this.model;
    if (!process.env.GEMINI_API_KEY || !model) throw new GeminiError('not_configured');

    for (let attempt = 0; ; attempt += 1) {
      const response = await this.send(prompt, schema, model, options);
      if (response.ok) {
        const data = (await response.json().catch(() => null)) as GeminiResponse | null;
        return { text: responseText(data), usage: toUsage(data?.usageMetadata) };
      }

      this.logger.warn(`Gemini trả mã ${response.status}`);
      // Hết hạn mức thì dừng ngay, thử lại chỉ tốn thêm lượt và không thành công
      if (response.status === 429) throw new GeminiError('quota_exceeded');
      // Thử lại lỗi tạm thời vì đo thực tế model hay trả 503 khi quá tải
      const delay = options.retry === false ? undefined : RETRY_DELAYS_MS[attempt];
      if (!TRANSIENT_STATUSES.has(response.status) || delay === undefined) {
        throw new GeminiError('unavailable');
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  // Gửi một job Batch API với yêu cầu nội tuyến; trả kết quả ban đầu (có tên job batches/...)
  async createBatch(requests: BatchRequest[], schema: object, options: GenerateOptions & { displayName?: string } = {}) {
    const model = options.model ?? this.model;
    if (!process.env.GEMINI_API_KEY || !model) throw new GeminiError('not_configured');
    const body = {
      batch: {
        displayName: options.displayName ?? 'batch',
        inputConfig: {
          requests: {
            requests: requests.map((item) => ({
              request: requestBody(item.prompt, schema, options),
              metadata: { key: item.key },
            })),
          },
        },
      },
    };
    const data = await this.call(`${API_URL}/${encodeURIComponent(model)}:batchGenerateContent`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return readBatchResult(data);
  }

  async getBatch(name: string) {
    // Tên job do Google cấp có dạng batches/<id>; chặn mọi giá trị khác để không gọi sang đường dẫn lạ
    if (!/^batches\/[\w-]+$/.test(name)) throw new GeminiError('unavailable', `tên job không hợp lệ: ${name}`);
    if (!process.env.GEMINI_API_KEY) throw new GeminiError('not_configured');
    return readBatchResult(await this.call(`${API_ROOT}/${name}`, { method: 'GET' }));
  }

  // Lời gọi của script: ghi kèm thông báo lỗi của Google để người chạy biết lý do (ví dụ gói không hỗ trợ Batch)
  private async call(url: string, init: RequestInit) {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
        signal: AbortSignal.timeout(60_000),
      });
    } catch (error) {
      throw new GeminiError('unavailable', (error as Error).name);
    }
    const data = (await response.json().catch(() => null)) as unknown;
    if (response.ok) return data;
    const message = pickText(asObject(asObject(data).error).message) ?? '';
    const detail = `HTTP ${response.status}${message ? `: ${message}` : ''}`;
    throw new GeminiError(response.status === 429 ? 'quota_exceeded' : 'unavailable', detail);
  }

  private async send(prompt: string, schema: object, model: string, options: GenerateOptions) {
    try {
      return await fetch(`${API_URL}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY ?? '',
        },
        body: JSON.stringify(requestBody(prompt, schema, options)),
        signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      });
    } catch (error) {
      // Không thử lại khi timeout để học viên không phải chờ quá lâu
      this.logger.warn(`Không gọi được Gemini: ${(error as Error).name}`);
      throw new GeminiError('unavailable');
    }
  }
}
