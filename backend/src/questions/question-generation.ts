// Logic thuần cho script sinh câu hỏi (scripts/generate-questions.ts).
// Tách khỏi script để test được mà không gọi mạng hay CSDL.
import type { GeminiUsage } from '../ai/gemini.client.js';
import { type ImportQuestion, parseImportFile } from './import-validator.js';

export type Part = ImportQuestion['part'];
export type Difficulty = ImportQuestion['difficulty'];

const PARTS: Part[] = ['PART_5', 'PART_6', 'PART_7'];
const DIFFICULTIES: Difficulty[] = ['EASY', 'MEDIUM', 'HARD'];

// Chỉ nhận văn bản nguồn có giấy phép cho phép tạo tác phẩm phái sinh
export const ALLOWED_LICENSES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'PUBLIC-DOMAIN'];
export const DEFAULT_BATCH_SIZE = 5;
export const MAX_BATCH_SIZE = 10;
// Đo ngày 2026-12-10 trên câu Part 5: đổi một từ được 0,85, đổi thêm một lựa chọn được 0,73,
// hai câu khác nhau dù cùng bộ lựa chọn không quá 0,22. Ngưỡng 0,7 bắt được câu chép gần nguyên văn
// mà vẫn cách xa câu khác nhau; câu viết lại hoàn toàn (khoảng 0,4) không bị bắt.
export const DUPLICATE_THRESHOLD = 0.7;
// Cắt văn bản nguồn để prompt không quá dài và tốn token
export const MAX_SOURCE_CHARS = 4000;

const PART6_QUESTIONS = 4;
const PART7_MIN = 2;
const PART7_MAX = 4;

export interface CorpusDoc {
  name: string;
  source: string;
  license: string;
  text: string;
}

export interface GenerationItem {
  part: Part;
  // Bỏ trống thì mô hình tự chọn topic trong danh sách của bảng topics
  topic?: string;
  difficulty: Difficulty;
  count: number;
}

export interface GenerationConfig {
  batchSize: number;
  items: GenerationItem[];
}

export interface Batch {
  index: number;
  part: Part;
  topic?: string;
  difficulty: Difficulty;
  questionCount: number;
  corpus: CorpusDoc;
}

// Dòng đầu: "Nguồn: <mô tả hoặc URL> | Giấy phép: <mã SPDX>"
const HEADER = /^Nguồn:\s*(.+?)\s*\|\s*Giấy phép:\s*(\S+)\s*$/;

export function parseCorpusFile(name: string, raw: string): { doc?: CorpusDoc; error?: string } {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const newline = text.indexOf('\n');
  const header = (newline === -1 ? text : text.slice(0, newline)).trim();
  const body = newline === -1 ? '' : text.slice(newline + 1).trim();
  const match = HEADER.exec(header);
  if (!match) return { error: `${name}: dòng đầu phải là "Nguồn: ... | Giấy phép: ..."` };
  const [, source, license] = match;
  if (!ALLOWED_LICENSES.includes(license)) {
    return { error: `${name}: giấy phép "${license}" không nằm trong ${ALLOWED_LICENSES.join(', ')}` };
  }
  if (!body) return { error: `${name}: không có nội dung sau dòng nguồn` };
  return { doc: { name, source, license, text: body } };
}

// count luôn là số câu hỏi. Part 6 phải là bội của 4 vì mỗi đoạn văn có 4 chỗ trống.
export function parseGenerationConfig(value: unknown, topics: string[]) {
  const errors: string[] = [];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { errors: ['Cấu hình phải là một đối tượng JSON'] };
  }
  const record = value as Record<string, unknown>;
  const batchSize = record.batchSize ?? DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(batchSize) || (batchSize as number) < 1 || (batchSize as number) > MAX_BATCH_SIZE) {
    errors.push(`"batchSize" phải là số nguyên từ 1 đến ${MAX_BATCH_SIZE}`);
  }
  if (!Array.isArray(record.items) || record.items.length === 0) {
    return { errors: [...errors, '"items" phải là mảng không rỗng'] };
  }

  record.items.forEach((raw: unknown, index) => {
    const where = `items[${index}]`;
    const item = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    if (!PARTS.includes(item.part as Part)) errors.push(`${where}: "part" không hợp lệ`);
    if (!DIFFICULTIES.includes(item.difficulty as Difficulty)) {
      errors.push(`${where}: "difficulty" không hợp lệ`);
    }
    if (item.topic !== undefined && !topics.includes(item.topic as string)) {
      errors.push(`${where}: topic ${JSON.stringify(item.topic)} không có trong bảng topics`);
    }
    const count = item.count as number;
    if (!Number.isInteger(count) || count < 1) {
      errors.push(`${where}: "count" phải là số nguyên dương`);
    } else if (item.part === 'PART_6' && count % PART6_QUESTIONS !== 0) {
      errors.push(`${where}: Part 6 cần số câu là bội của ${PART6_QUESTIONS}`);
    } else if (item.part === 'PART_7' && count < PART7_MIN) {
      errors.push(`${where}: Part 7 cần ít nhất ${PART7_MIN} câu`);
    }
  });
  if (errors.length > 0) return { errors };
  return { config: { batchSize: batchSize as number, items: record.items as GenerationItem[] }, errors };
}

// Chia số câu Part 7 thành các đoạn 2–4 câu, không để đoạn cuối chỉ còn 1 câu
export function splitPart7(count: number) {
  const sizes: number[] = [];
  let remaining = count;
  while (remaining > 0) {
    const size = remaining <= PART7_MAX ? remaining : remaining === PART7_MAX + 1 ? 3 : PART7_MAX;
    sizes.push(size);
    remaining -= size;
  }
  return sizes;
}

// Mỗi lô là một lần gọi mô hình. Văn bản nguồn được chia lần lượt cho các lô.
export function planBatches(config: GenerationConfig, corpus: CorpusDoc[]): Batch[] {
  if (corpus.length === 0) return [];
  const batches: Batch[] = [];
  const push = (item: GenerationItem, questionCount: number) => {
    batches.push({
      index: batches.length,
      part: item.part,
      topic: item.topic,
      difficulty: item.difficulty,
      questionCount,
      corpus: corpus[batches.length % corpus.length],
    });
  };
  for (const item of config.items) {
    if (item.part === 'PART_5') {
      for (let left = item.count; left > 0; left -= config.batchSize) {
        push(item, Math.min(config.batchSize, left));
      }
    } else if (item.part === 'PART_6') {
      for (let i = 0; i < item.count / PART6_QUESTIONS; i += 1) push(item, PART6_QUESTIONS);
    } else {
      for (const size of splitPart7(item.count)) push(item, size);
    }
  }
  return batches;
}

const QUESTION_SCHEMA = {
  type: 'object',
  properties: {
    question: { type: 'string' },
    options: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 },
    correct: { type: 'string', enum: ['A', 'B', 'C', 'D'] },
    topic: { type: 'string' },
    difficulty: { type: 'string', enum: DIFFICULTIES },
    explanation: { type: 'string' },
  },
  required: ['question', 'options', 'correct', 'topic', 'difficulty', 'explanation'],
};

const PASSAGE_SCHEMA = {
  type: 'object',
  properties: { title: { type: 'string' }, content: { type: 'string' } },
  required: ['title', 'content'],
};

// source, license và part do script tự điền, không để mô hình tự khai
export function generationSchema(part: Part) {
  const questions = { type: 'array', items: QUESTION_SCHEMA };
  return part === 'PART_5'
    ? { type: 'object', properties: { questions }, required: ['questions'] }
    : {
        type: 'object',
        properties: { passage: PASSAGE_SCHEMA, questions },
        required: ['passage', 'questions'],
      };
}

export function buildGenerationPrompt(template: string, batch: Batch, topics: string[]) {
  const data = {
    part: batch.part,
    numberOfQuestions: batch.questionCount,
    difficulty: batch.difficulty,
    requiredTopic: batch.topic ?? null,
    allowedTopics: topics,
    sourceText: batch.corpus.text.slice(0, MAX_SOURCE_CHARS),
  };
  return `${template.trim()}\n\nDữ liệu:\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``;
}

// Đổi đầu ra của mô hình thành định dạng import; mọi câu của một đoạn văn dùng chung passage
export function toImportQuestions(
  text: string,
  batch: Batch,
  model: string,
): { items?: ImportQuestion[]; error?: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'đầu ra không phải JSON' };
  }
  const record = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
  if (!Array.isArray(record.questions)) return { error: 'đầu ra thiếu mảng "questions"' };

  const passage = record.passage as ImportQuestion['passage'];
  const items = record.questions.map((raw: unknown) => {
    const question = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    return {
      part: batch.part,
      question: question.question,
      options: question.options,
      correct: question.correct,
      topic: question.topic,
      difficulty: question.difficulty,
      explanation: question.explanation,
      source: `Sinh bởi ${model} từ: ${batch.corpus.source}`,
      license: batch.corpus.license,
      ...(batch.part === 'PART_5' ? {} : { passage }),
    } as ImportQuestion;
  });
  return { items };
}

const BLANK_PART5 = /_{3,}/g;
// Mô hình đôi khi tự đánh nhãn lựa chọn như "A. regular", làm lặp nhãn khi hiển thị
const OPTION_LABEL = /^\(?[A-D][.)]\s/;
// Chép liền 8 từ trở lên từ văn bản nguồn bị coi là sao chép. Đo ngày 2026-12-10:
// cụm thông dụng dài nhất trùng với nguồn là 6 từ ("a seat on the board of directors").
export const COPY_WORDS = 8;
const VIETNAMESE = /[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;

// Kiểm tra một lô: trước hết bằng validator import hiện có, sau đó các luật riêng của dữ liệu sinh
export function validateBatchOutput(items: ImportQuestion[], batch: Batch, topics: string[]) {
  const errors = parseImportFile(JSON.stringify(items)).errors.map((error) => error.message);

  if (items.length !== batch.questionCount) {
    errors.push(`cần ${batch.questionCount} câu nhưng nhận ${items.length}`);
  }
  items.forEach((item, index) => {
    const where = `câu ${index + 1}`;
    if (typeof item.topic === 'string' && !topics.includes(item.topic)) {
      errors.push(`${where}: topic "${item.topic}" không có trong bảng topics`);
    }
    if (batch.topic && item.topic !== batch.topic) {
      errors.push(`${where}: topic phải là "${batch.topic}"`);
    }
    if (item.difficulty !== batch.difficulty) {
      errors.push(`${where}: độ khó phải là ${batch.difficulty}`);
    }
    if (typeof item.explanation === 'string' && !VIETNAMESE.test(item.explanation)) {
      errors.push(`${where}: giải thích phải viết bằng tiếng Việt`);
    }
    if (Array.isArray(item.options) && item.options.some((option) => OPTION_LABEL.test(String(option)))) {
      errors.push(`${where}: lựa chọn không được có nhãn A., B., C., D. ở đầu`);
    }
    if (batch.part === 'PART_5' && typeof item.question === 'string') {
      const blanks = item.question.match(BLANK_PART5)?.length ?? 0;
      if (blanks !== 1) errors.push(`${where}: Part 5 cần đúng một chỗ trống "_____", có ${blanks}`);
    }
    if (batch.part === 'PART_6' && typeof item.question === 'string' && !item.question.includes(`[${index + 1}]`)) {
      errors.push(`${where}: câu Part 6 phải nhắc tới chỗ trống [${index + 1}]`);
    }
  });

  if (batch.part !== 'PART_5') {
    const passages = new Set(items.map((item) => JSON.stringify(item.passage ?? null)));
    if (passages.size > 1) errors.push('các câu cùng lô phải dùng chung một đoạn văn');
  }
  const content = items[0]?.passage?.content;
  if (batch.part === 'PART_6' && typeof content === 'string') {
    for (let blank = 1; blank <= PART6_QUESTIONS; blank += 1) {
      const occurrences = content.split(`[${blank}]`).length - 1;
      if (occurrences !== 1) errors.push(`đoạn văn Part 6 cần đúng một chỗ trống [${blank}], có ${occurrences}`);
    }
  }
  if (batch.part === 'PART_7' && (items.length < PART7_MIN || items.length > PART7_MAX)) {
    errors.push(`Part 7 cần ${PART7_MIN}–${PART7_MAX} câu cho một đoạn văn`);
  }

  const generatedText = [
    content ?? '',
    ...items.flatMap((item) => [item.question, ...(Array.isArray(item.options) ? item.options : [])]),
  ].join('\n');
  const copied = findCopiedPhrase(generatedText, batch.corpus.text);
  if (copied) errors.push(`chép nguyên văn từ văn bản nguồn: "${copied}"`);
  return errors;
}

const words = (text: string) => normalizeText(text).split(' ').filter(Boolean);

// Trả về cụm COPY_WORDS từ liên tiếp đầu tiên xuất hiện ở cả hai văn bản, không có thì trả null
export function findCopiedPhrase(text: string, source: string, size = COPY_WORDS) {
  const sourceWords = words(source);
  const phrases = new Set<string>();
  for (let i = 0; i + size <= sourceWords.length; i += 1) {
    phrases.add(sourceWords.slice(i, i + size).join(' '));
  }
  // Tách theo dòng để không ghép từ cuối câu hỏi này với từ đầu lựa chọn khác
  for (const line of text.split('\n')) {
    const lineWords = words(line);
    for (let i = 0; i + size <= lineWords.length; i += 1) {
      const phrase = lineWords.slice(i, i + size).join(' ');
      if (phrases.has(phrase)) return phrase;
    }
  }
  return null;
}

// Chuẩn hóa để so gần giống: chữ thường, bỏ dấu câu, gộp khoảng trắng
export function normalizeText(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trigrams(text: string) {
  const padded = ` ${normalizeText(text)} `;
  const grams = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i += 1) grams.add(padded.slice(i, i + 3));
  return grams;
}

function jaccard(a: Set<string>, b: Set<string>) {
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared += 1;
  const union = a.size + b.size - shared;
  return union === 0 ? 1 : shared / union;
}

// Độ tương đồng Jaccard trên tập 3-gram ký tự, từ 0 (khác hẳn) đến 1 (giống hệt)
export function similarity(a: string, b: string) {
  return jaccard(trigrams(a), trigrams(b));
}

export interface Fingerprint {
  question: Set<string>;
  passage: Set<string> | null;
}

export function fingerprint(item: Pick<ImportQuestion, 'question' | 'options' | 'passage'>): Fingerprint {
  return {
    question: trigrams(`${item.question} ${item.options.join(' ')}`),
    passage: item.passage ? trigrams(item.passage.content) : null,
  };
}

// Câu có đoạn văn chỉ coi là trùng khi cả đoạn văn lẫn câu hỏi đều gần giống,
// vì các câu khác nhau trên cùng một đoạn văn là bình thường.
export function isDuplicate(a: Fingerprint, b: Fingerprint, threshold = DUPLICATE_THRESHOLD) {
  if ((a.passage === null) !== (b.passage === null)) return false;
  if (jaccard(a.question, b.question) < threshold) return false;
  return a.passage === null || jaccard(a.passage, b.passage as Set<string>) >= threshold;
}

// Mỗi nhóm là một lô Part 5 tách từng câu, hoặc trọn một đoạn văn Part 6/7.
// Nhóm có câu trùng bị loại cả nhóm để không để lại đoạn văn thiếu câu.
// Nhóm được nhận sẽ thành dữ liệu so sánh cho các nhóm sau.
export function removeDuplicates(
  groups: ImportQuestion[][],
  existing: Fingerprint[],
  threshold = DUPLICATE_THRESHOLD,
) {
  const pool = [...existing];
  const kept: ImportQuestion[][] = [];
  const duplicates: ImportQuestion[] = [];
  for (const group of groups) {
    const prints = group.map(fingerprint);
    const groupPool = [...pool];
    const clash = prints.some((print, index) => {
      // So cả với các câu đứng trước trong cùng nhóm
      const others = [...groupPool, ...prints.slice(0, index)];
      return others.some((other) => isDuplicate(print, other, threshold));
    });
    if (clash) {
      duplicates.push(...group);
    } else {
      kept.push(group);
      pool.push(...prints);
    }
  }
  return { kept, duplicates };
}

export function sumUsage(total: GeminiUsage, usage: GeminiUsage): GeminiUsage {
  return {
    promptTokens: total.promptTokens + usage.promptTokens,
    outputTokens: total.outputTokens + usage.outputTokens,
    thoughtTokens: total.thoughtTokens + usage.thoughtTokens,
    totalTokens: total.totalTokens + usage.totalTokens,
  };
}

// Tên file theo ngày giờ máy: data/generated/2026-12-10.json
export function outputFileName(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}
