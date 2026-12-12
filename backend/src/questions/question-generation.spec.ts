import type { ImportQuestion } from './import-validator.js';
import {
  type Batch,
  type CorpusDoc,
  buildGenerationPrompt,
  findCopiedPhrase,
  fingerprint,
  isDuplicate,
  outputFileName,
  parseCorpusFile,
  parseGenerationConfig,
  planBatches,
  removeDuplicates,
  similarity,
  splitPart7,
  toImportQuestions,
  validateBatchOutput,
} from './question-generation.js';

const TOPICS = ['Giới từ', 'Từ vựng', 'Câu hỏi chi tiết', 'Câu hỏi suy luận'];
const corpus: CorpusDoc = {
  name: 'a.txt',
  source: 'Tài liệu mẫu, https://example.org',
  license: 'CC0-1.0',
  text: 'Office text',
};

function batch(overrides: Partial<Batch> = {}): Batch {
  return {
    index: 0,
    part: 'PART_5',
    difficulty: 'EASY',
    questionCount: 1,
    corpus,
    ...overrides,
  };
}

function part5(overrides: Partial<ImportQuestion> = {}): ImportQuestion {
  return {
    part: 'PART_5',
    question: 'All reports must be submitted _____ Friday.',
    options: ['by', 'at', 'during', 'among'],
    correct: 'A',
    topic: 'Giới từ',
    difficulty: 'EASY',
    explanation: 'By chỉ thời hạn cuối cùng.',
    source: 'Sinh bởi m từ: x',
    license: 'CC0-1.0',
    ...overrides,
  };
}

const PART6_PASSAGE = {
  title: 'Notice: Office Move',
  content: 'The [1] of our office will start soon. Please [2] your desk. Crews will [3] all boxes. The new office [4] on Monday.',
};

function part6Group(): ImportQuestion[] {
  return [1, 2, 3, 4].map((n) => ({
    ...part5({ topic: 'Từ vựng' }),
    part: 'PART_6' as const,
    question: `Choose the word that best completes blank [${n}].`,
    options: [`a${n}`, `b${n}`, `c${n}`, `d${n}`],
    passage: PART6_PASSAGE,
  }));
}

const PART7_PASSAGE = {
  title: 'Email: Order 4471',
  content:
    'Dear Mr. Ross, your order of forty office chairs will arrive on August 12 because the port closed during the storm. We will refund the shipping fee.',
};

function part7Group(count: number): ImportQuestion[] {
  const questions = [
    'What is the main purpose of the email?',
    'What will the company refund to the customer?',
    'Why did the delivery date change?',
    'How many chairs did Mr. Ross order?',
    'Who most likely wrote the email?',
  ];
  return questions.slice(0, count).map((question, index) => ({
    ...part5({ topic: 'Câu hỏi chi tiết' }),
    part: 'PART_7' as const,
    question,
    options: [`option a ${index}`, `option b ${index}`, `option c ${index}`, `option d ${index}`],
    passage: PART7_PASSAGE,
  }));
}

describe('parseCorpusFile', () => {
  it('đọc nguồn, giấy phép và nội dung', () => {
    const { doc } = parseCorpusFile('a.txt', '﻿Nguồn: Báo cáo X, https://x.gov | Giấy phép: PUBLIC-DOMAIN\r\nNội dung.\r\n');
    expect(doc).toEqual({
      name: 'a.txt',
      source: 'Báo cáo X, https://x.gov',
      license: 'PUBLIC-DOMAIN',
      text: 'Nội dung.',
    });
  });

  it.each([
    ['thiếu dòng nguồn', 'Nội dung không có nguồn'],
    ['giấy phép không được phép', 'Nguồn: Sách X | Giấy phép: All-Rights-Reserved\nNội dung'],
    ['không có nội dung', 'Nguồn: X | Giấy phép: CC0-1.0\n  '],
  ])('báo lỗi khi %s', (_name, text) => {
    const result = parseCorpusFile('a.txt', text);
    expect(result.doc).toBeUndefined();
    expect(result.error).toContain('a.txt');
  });
});

describe('parseGenerationConfig', () => {
  it('nhận cấu hình hợp lệ, batchSize mặc định 5', () => {
    const { config, errors } = parseGenerationConfig(
      { items: [{ part: 'PART_5', topic: 'Giới từ', difficulty: 'EASY', count: 3 }] },
      TOPICS,
    );
    expect(errors).toEqual([]);
    expect(config?.batchSize).toBe(5);
  });

  it('gom mọi lỗi: topic ngoài bảng topics, Part 6 không chia hết cho 4, Part 7 một câu', () => {
    const { config, errors } = parseGenerationConfig(
      {
        batchSize: 50,
        items: [
          { part: 'PART_5', topic: 'Không có', difficulty: 'EASY', count: 2 },
          { part: 'PART_6', difficulty: 'MEDIUM', count: 6 },
          { part: 'PART_7', difficulty: 'HARD', count: 1 },
          { part: 'PART_4', difficulty: 'SUPER', count: 0 },
        ],
      },
      TOPICS,
    );
    expect(config).toBeUndefined();
    expect(errors).toHaveLength(7);
  });

  it('từ chối cấu hình không phải đối tượng hoặc không có items', () => {
    expect(parseGenerationConfig([], TOPICS).errors).toHaveLength(1);
    expect(parseGenerationConfig({ items: [] }, TOPICS).errors).toHaveLength(1);
  });
});

describe('planBatches', () => {
  it('chia Part 7 thành đoạn 2–4 câu, không để đoạn 1 câu', () => {
    expect(splitPart7(2)).toEqual([2]);
    expect(splitPart7(5)).toEqual([3, 2]);
    expect(splitPart7(9)).toEqual([4, 3, 2]);
    expect(splitPart7(8)).toEqual([4, 4]);
  });

  it('Part 5 theo batchSize, Part 6 mỗi lô 4 câu, xoay vòng văn bản nguồn', () => {
    const other = { ...corpus, name: 'b.txt' };
    const batches = planBatches(
      {
        batchSize: 4,
        items: [
          { part: 'PART_5', difficulty: 'EASY', count: 10 },
          { part: 'PART_6', difficulty: 'MEDIUM', count: 8 },
          { part: 'PART_7', difficulty: 'HARD', count: 5 },
        ],
      },
      [corpus, other],
    );
    expect(batches.map((item) => [item.part, item.questionCount])).toEqual([
      ['PART_5', 4],
      ['PART_5', 4],
      ['PART_5', 2],
      ['PART_6', 4],
      ['PART_6', 4],
      ['PART_7', 3],
      ['PART_7', 2],
    ]);
    expect(batches.map((item) => item.corpus.name).slice(0, 3)).toEqual(['a.txt', 'b.txt', 'a.txt']);
  });

  it('không có văn bản nguồn thì không có lô nào', () => {
    expect(planBatches({ batchSize: 5, items: [{ part: 'PART_5', difficulty: 'EASY', count: 3 }] }, [])).toEqual([]);
  });
});

describe('buildGenerationPrompt', () => {
  it('đặt yêu cầu và văn bản nguồn trong khối dữ liệu, sau phần chỉ dẫn', () => {
    const prompt = buildGenerationPrompt(
      'CHỈ DẪN',
      batch({ corpus: { ...corpus, text: 'x'.repeat(5000) }, topic: 'Giới từ' }),
      TOPICS,
    );
    expect(prompt.startsWith('CHỈ DẪN')).toBe(true);
    const data = JSON.parse(prompt.slice(prompt.indexOf('{'), prompt.lastIndexOf('}') + 1));
    expect(data).toMatchObject({ part: 'PART_5', requiredTopic: 'Giới từ', allowedTopics: TOPICS });
    expect(data.sourceText).toHaveLength(4000);
  });
});

describe('toImportQuestions', () => {
  it('tự điền part, source, license và gắn chung passage', () => {
    const raw = JSON.stringify({
      passage: PART7_PASSAGE,
      questions: [{ question: 'Q?', options: ['a', 'b', 'c', 'd'], correct: 'B', topic: 'Từ vựng', difficulty: 'HARD', explanation: 'Vì' }],
    });
    const { items } = toImportQuestions(raw, batch({ part: 'PART_7' }), 'model-x');
    expect(items?.[0]).toMatchObject({
      part: 'PART_7',
      source: 'Sinh bởi model-x từ: Tài liệu mẫu, https://example.org',
      license: 'CC0-1.0',
      passage: PART7_PASSAGE,
    });
  });

  it('Part 5 không giữ passage dù mô hình trả về', () => {
    const raw = JSON.stringify({ passage: PART7_PASSAGE, questions: [part5()] });
    expect(toImportQuestions(raw, batch(), 'm').items?.[0]).not.toHaveProperty('passage');
  });

  it.each([
    ['không phải JSON', 'xin chào'],
    ['thiếu questions', '{"passage":null}'],
  ])('báo lỗi khi %s', (_name, raw) => {
    expect(toImportQuestions(raw, batch(), 'm').error).toBeTruthy();
  });
});

describe('validateBatchOutput', () => {
  it('nhận lô Part 5, 6, 7 hợp lệ', () => {
    expect(validateBatchOutput([part5()], batch(), TOPICS)).toEqual([]);
    expect(
      validateBatchOutput(part6Group(), batch({ part: 'PART_6', questionCount: 4 }), TOPICS),
    ).toEqual([]);
    expect(
      validateBatchOutput(part7Group(3), batch({ part: 'PART_7', questionCount: 3 }), TOPICS),
    ).toEqual([]);
  });

  it('dùng validator import: bắt lựa chọn trùng và thiếu trường', () => {
    const errors = validateBatchOutput(
      [part5({ options: ['by', 'by', 'at', 'on'], explanation: '' })],
      batch(),
      TOPICS,
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('lựa chọn trùng'),
        expect.stringContaining('explanation'),
      ]),
    );
  });

  it.each([
    ['không có chỗ trống', 'All reports must be submitted on Friday.'],
    ['hai chỗ trống', 'All _____ must be submitted _____ Friday.'],
  ])('Part 5 %s thì lỗi', (_name, question) => {
    expect(validateBatchOutput([part5({ question })], batch(), TOPICS)).toEqual([
      expect.stringContaining('đúng một chỗ trống'),
    ]);
  });

  it('bắt topic ngoài bảng topics, sai topic yêu cầu, sai độ khó, giải thích không phải tiếng Việt', () => {
    const errors = validateBatchOutput(
      [part5({ topic: 'Ngữ pháp', difficulty: 'HARD', explanation: 'Because by means deadline.' })],
      batch({ topic: 'Giới từ' }),
      TOPICS,
    );
    expect(errors).toHaveLength(4);
  });

  it('bắt sai số câu so với yêu cầu', () => {
    expect(validateBatchOutput([part5(), part5()], batch(), TOPICS)).toEqual([
      expect.stringContaining('cần 1 câu'),
    ]);
  });

  it('Part 6: đoạn văn thiếu chỗ trống và câu không nhắc đúng số chỗ trống', () => {
    const group = part6Group().map((item) => ({
      ...item,
      passage: { ...PART6_PASSAGE, content: 'The [1] of our office. Please [2] your desk. Crews [3] boxes.' },
    }));
    group[1] = { ...group[1], question: 'Choose the best word.' };
    const errors = validateBatchOutput(group, batch({ part: 'PART_6', questionCount: 4 }), TOPICS);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('chỗ trống [2]'),
        expect.stringContaining('[4], có 0'),
      ]),
    );
  });

  it('Part 6, 7: các câu phải dùng chung một đoạn văn', () => {
    const group = part7Group(2);
    group[1] = { ...group[1], passage: { title: 'Khác', content: 'Đoạn khác' } };
    expect(validateBatchOutput(group, batch({ part: 'PART_7', questionCount: 2 }), TOPICS)).toEqual([
      expect.stringContaining('chung một đoạn văn'),
    ]);
  });

  it('bắt lựa chọn có nhãn chữ cái ở đầu', () => {
    const errors = validateBatchOutput(
      [part5({ options: ['A. by', 'B. at', 'C. during', 'D. among'] })],
      batch(),
      TOPICS,
    );
    expect(errors).toEqual([expect.stringContaining('nhãn A., B., C., D.')]);
  });

  it('bắt đoạn văn chép liền 8 từ từ văn bản nguồn, cho phép cụm ngắn hơn', () => {
    const source = 'Venture capital firms invest money in exchange for equity and request a seat on the board.';
    const copied = part7Group(2).map((item) => ({
      ...item,
      passage: { ...PART7_PASSAGE, content: `Note. Venture capital firms invest money in exchange for equity today.` },
    }));
    const errors = validateBatchOutput(
      copied,
      batch({ part: 'PART_7', questionCount: 2, corpus: { ...corpus, text: source } }),
      TOPICS,
    );
    expect(errors).toEqual([expect.stringContaining('"venture capital firms invest money in exchange for"')]);
    expect(findCopiedPhrase('They asked for a seat on the board yesterday.', source)).toBeNull();
  });

  it.each([1, 5])('Part 7 có %i câu thì lỗi', (count) => {
    const errors = validateBatchOutput(
      part7Group(count),
      batch({ part: 'PART_7', questionCount: count }),
      TOPICS,
    );
    expect(errors).toEqual([expect.stringContaining('Part 7 cần 2–4 câu')]);
  });
});

describe('loại trùng', () => {
  it('similarity bỏ qua hoa thường, dấu câu và khoảng trắng', () => {
    expect(similarity('All reports, by Friday!', '  all REPORTS by   friday')).toBe(1);
    expect(similarity('abc', 'xyz')).toBe(0);
  });

  it('câu đổi một từ vẫn bị coi là trùng, câu khác hẳn thì không', () => {
    const original = fingerprint(part5());
    const oneWord = fingerprint(part5({ question: 'All reports must be submitted _____ Monday.' }));
    const different = fingerprint(
      part5({
        question: 'The manager _____ the budget proposal yesterday afternoon.',
        options: ['approve', 'approved', 'approving', 'approves'],
      }),
    );
    const sameOptions = fingerprint(part5({ question: 'The conference will be held _____ the Grand Hotel.' }));
    expect(isDuplicate(original, oneWord)).toBe(true);
    expect(isDuplicate(original, different)).toBe(false);
    expect(isDuplicate(original, sameOptions)).toBe(false);
  });

  it('ngưỡng là cận dưới: đạt đúng ngưỡng thì tính là trùng', () => {
    const a = fingerprint(part5());
    const b = fingerprint(part5({ question: 'All reports must be submitted _____ Monday.' }));
    const score = similarity(
      `${part5().question} ${part5().options.join(' ')}`,
      `All reports must be submitted _____ Monday. ${part5().options.join(' ')}`,
    );
    expect(isDuplicate(a, b, score)).toBe(true);
    expect(isDuplicate(a, b, score + 0.001)).toBe(false);
  });

  it('các câu khác nhau trên cùng đoạn văn không bị coi là trùng', () => {
    const [first, second] = part7Group(2).map(fingerprint);
    expect(isDuplicate(first, second)).toBe(false);
  });

  it('câu giống nhau nhưng đoạn văn khác thì không trùng; câu Part 5 không so với câu có đoạn văn', () => {
    const question = part7Group(1)[0];
    const otherPassage = { ...question, passage: { title: 'T', content: 'A completely unrelated memo about parking spaces.' } };
    expect(isDuplicate(fingerprint(question), fingerprint(otherPassage))).toBe(false);
    expect(isDuplicate(fingerprint(part5()), fingerprint({ ...part5(), passage: PART7_PASSAGE }))).toBe(false);
  });

  it('loại câu trùng với dữ liệu cũ và trùng nhau trong cùng lần chạy', () => {
    const old = part5();
    const fresh = part5({
      question: 'Ms. Lee asked _____ assistant to book a meeting room.',
      options: ['she', 'her', 'hers', 'herself'],
    });
    const { kept, duplicates } = removeDuplicates(
      [[part5({ question: 'all reports must be submitted _____ friday' })], [fresh], [{ ...fresh }]],
      [fingerprint(old)],
    );
    expect(kept).toEqual([[fresh]]);
    expect(duplicates).toHaveLength(2);
  });

  it('một câu trùng thì loại cả đoạn văn để không còn đoạn thiếu câu', () => {
    const group = part7Group(3);
    const { kept, duplicates } = removeDuplicates([group], [fingerprint(group[1])]);
    expect(kept).toEqual([]);
    expect(duplicates).toHaveLength(3);
  });

  it('hai câu gần giống nhau trong cùng một đoạn văn thì loại đoạn đó', () => {
    const group = part7Group(2);
    group[1] = { ...group[1], question: group[0].question, options: group[0].options };
    expect(removeDuplicates([group], []).kept).toEqual([]);
  });
});

describe('outputFileName', () => {
  it('đặt tên theo ngày, có số 0 đứng trước', () => {
    expect(outputFileName(new Date(2026, 0, 5))).toBe('2026-01-05.json');
  });
});
