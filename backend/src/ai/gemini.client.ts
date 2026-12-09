import { Injectable, Logger } from '@nestjs/common';

const API_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 20_000;
const TRANSIENT_STATUSES = new Set([500, 503]);
const RETRY_DELAYS_MS = [1000, 3000];

export type GeminiErrorKind = 'not_configured' | 'unavailable' | 'quota_exceeded';

export class GeminiError extends Error {
  constructor(readonly kind: GeminiErrorKind) {
    super(`Gemini: ${kind}`);
  }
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
        const parts = data?.candidates?.[0]?.content?.parts ?? [];
        const usage: GeminiUsage = {
          promptTokens: data?.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: data?.usageMetadata?.candidatesTokenCount ?? 0,
          thoughtTokens: data?.usageMetadata?.thoughtsTokenCount ?? 0,
          totalTokens: data?.usageMetadata?.totalTokenCount ?? 0,
        };
        return { text: parts.map((part) => part.text ?? '').join(''), usage };
      }

      this.logger.warn(`Gemini trả mã ${response.status}`);
      // Hết hạn mức thì dừng ngay, thử lại chỉ tốn thêm lượt và không thành công
      if (response.status === 429) throw new GeminiError('quota_exceeded');
      // Thử lại lỗi tạm thời vì đo thực tế model hay trả 503 khi quá tải
      const delay = RETRY_DELAYS_MS[attempt];
      if (!TRANSIENT_STATUSES.has(response.status) || delay === undefined) {
        throw new GeminiError('unavailable');
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  private async send(prompt: string, schema: object, model: string, options: GenerateOptions) {
    try {
      return await fetch(`${API_URL}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY ?? '',
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: schema,
            temperature: options.temperature ?? 0.3,
          },
        }),
        signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      });
    } catch (error) {
      // Không thử lại khi timeout để học viên không phải chờ quá lâu
      this.logger.warn(`Không gọi được Gemini: ${(error as Error).name}`);
      throw new GeminiError('unavailable');
    }
  }
}
