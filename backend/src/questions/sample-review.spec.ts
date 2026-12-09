import { toCsv } from '../ai/evaluation.js';
import type { ImportQuestion } from './import-validator.js';
import {
  QUALITY_DOC_INTRO,
  REVIEW_COLUMNS,
  buildReviewRows,
  formatRate,
  renderQualitySection,
  sampleSize,
  scoreReview,
  upsertQualitySection,
} from './sample-review.js';

const part5 = (n: number): ImportQuestion => ({
  part: 'PART_5',
  question: `Question ${n} _____ here.`,
  options: [`a${n}`, `b${n}`, `c${n}`, `d${n}`],
  correct: 'B',
  topic: 'Giới từ',
  difficulty: 'EASY',
  explanation: 'Giải thích',
  source: 'nguồn',
  license: 'PUBLIC-DOMAIN',
});

const part7: ImportQuestion = {
  ...part5(99),
  part: 'PART_7',
  question: 'What is the memo about?',
  passage: { title: 'Memo', content: 'Line one.\nLine two.' },
};

// Dựng CSV đã chấm từ danh sách [id, part, dap_an, ngu_phap, chu_de, ghi_chu]
const graded = (rows: string[][]) =>
  toCsv(
    rows.map(([id, part, a, b, c, note = '']) => ({
      id,
      part,
      dap_an_dung: a,
      ngu_phap_dung: b,
      chu_de_dung: c,
      ghi_chu: note,
    })),
    REVIEW_COLUMNS,
  );

describe('sampleSize', () => {
  it('làm tròn lên và tối thiểu một câu', () => {
    expect(sampleSize(17, 25)).toBe(5);
    expect(sampleSize(4, 25)).toBe(1);
    expect(sampleSize(1, 25)).toBe(1);
    expect(sampleSize(10, 100)).toBe(10);
    expect(sampleSize(0, 25)).toBe(0);
  });

  it('báo lỗi khi phần trăm ngoài khoảng (0, 100]', () => {
    for (const percent of [0, -5, 101, Number.NaN]) {
      expect(() => sampleSize(10, percent)).toThrow();
    }
  });
});

describe('buildReviewRows', () => {
  const items = [...Array.from({ length: 16 }, (_, i) => part5(i + 1)), part7];

  it('lấy đúng cỡ mẫu, id không lặp và theo thứ tự trong file', () => {
    const rows = buildReviewRows(items, '2026-12-10', 25);
    expect(rows).toHaveLength(5);
    const indexes = rows.map((row) => Number(row.id.split('#')[1]));
    expect(new Set(indexes).size).toBe(5);
    expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
    for (const row of rows) {
      expect(row.id.startsWith('2026-12-10#')).toBe(true);
      const item = items[Number(row.id.split('#')[1]) - 1];
      expect(row.cau_hoi).toBe(item.question);
    }
  });

  it('tách 4 lựa chọn, để trống cột chấm, chỉ câu có đoạn văn mới có doan_van', () => {
    const rows = buildReviewRows([part5(1), part7], 'f', 100);
    expect(rows[0]).toMatchObject({
      id: 'f#1',
      lua_chon_a: 'a1',
      lua_chon_b: 'b1',
      lua_chon_c: 'c1',
      lua_chon_d: 'd1',
      dap_an: 'B',
      doan_van: '',
      dap_an_dung: '',
      ngu_phap_dung: '',
      chu_de_dung: '',
      ghi_chu: '',
    });
    expect(rows[1].doan_van).toBe('Memo\nLine one.\nLine two.');
  });

  it('ô có dấu phẩy, xuống dòng, ngoặc kép vẫn qua được CSV rồi chấm', () => {
    const tricky: ImportQuestion = { ...part7, question: 'Why, "exactly",\nnow?' };
    const rows = buildReviewRows([tricky], 'f', 100).map((row) => ({
      ...row,
      dap_an_dung: 'Y',
      ngu_phap_dung: 'N',
      chu_de_dung: 'Y',
      ghi_chu: 'lỗi "a", dòng\nhai',
    }));
    const result = scoreReview(toCsv(rows, REVIEW_COLUMNS));
    expect(result.errors).toEqual([]);
    expect(result.failed).toEqual([
      { id: 'f#1', part: 'PART_7', criteria: ['ngu_phap_dung'], note: 'lỗi "a", dòng\nhai' },
    ]);
  });
});

describe('scoreReview', () => {
  it('tính tỷ lệ lỗi theo tiêu chí và theo part', () => {
    const result = scoreReview(
      graded([
        ['f#1', 'PART_5', 'Y', 'Y', 'Y'],
        ['f#2', 'PART_5', 'N', 'N', 'Y', 'hai lỗi'],
        ['f#3', 'PART_5', 'Y', 'Y', 'N'],
        ['f#4', 'PART_7', 'N', 'Y', 'Y'],
      ]),
    );
    expect(result.overall.total).toBe(4);
    expect(result.overall.criteria.dap_an_dung).toEqual({ errors: 2, total: 4 });
    expect(result.overall.criteria.ngu_phap_dung).toEqual({ errors: 1, total: 4 });
    expect(result.overall.criteria.chu_de_dung).toEqual({ errors: 1, total: 4 });
    // Câu f#2 có hai lỗi chỉ tính một lần
    expect(result.overall.anyError).toEqual({ errors: 3, total: 4 });
    expect(result.byPart.PART_5.anyError).toEqual({ errors: 2, total: 3 });
    expect(result.byPart.PART_7.criteria.dap_an_dung).toEqual({ errors: 1, total: 1 });
    expect(result.failed.map((item) => item.id)).toEqual(['f#2', 'f#3', 'f#4']);
    expect(result.failed[0]).toMatchObject({ criteria: ['dap_an_dung', 'ngu_phap_dung'], note: 'hai lỗi' });
  });

  it('chấp nhận chữ thường và khoảng trắng', () => {
    const result = scoreReview(graded([['f#1', 'PART_5', 'y', ' n ', 'Y ']]));
    expect(result.errors).toEqual([]);
    expect(result.overall.criteria.ngu_phap_dung).toEqual({ errors: 1, total: 1 });
  });

  it('báo và loại dòng chưa chấm hoặc chấm sai giá trị', () => {
    const result = scoreReview(
      graded([
        ['f#1', 'PART_5', 'Y', 'Y', 'Y'],
        ['f#2', 'PART_5', '', '', ''],
        ['f#3', 'PART_5', 'Y', 'X', 'Y'],
      ]),
    );
    expect(result.overall.total).toBe(1);
    expect(result.skipped).toBe(2);
    expect(result.errors).toEqual([
      'f#2: dap_an_dung, ngu_phap_dung, chu_de_dung phải là Y hoặc N',
      'f#3: ngu_phap_dung phải là Y hoặc N',
    ]);
  });

  it('báo khi thiếu cột', () => {
    const result = scoreReview('id,part,dap_an_dung\r\nf#1,PART_5,Y\r\n');
    expect(result.errors).toEqual(['Thiếu cột: ngu_phap_dung, chu_de_dung']);
    expect(result.skipped).toBe(1);
  });

  it('đọc được CSV Excel lưu bằng dấu chấm phẩy', () => {
    const text = '﻿id;part;dap_an_dung;ngu_phap_dung;chu_de_dung;ghi_chu\r\nf#1;PART_6;N;Y;Y;sai đáp án\r\n';
    const result = scoreReview(text);
    expect(result.byPart.PART_6.criteria.dap_an_dung).toEqual({ errors: 1, total: 1 });
    expect(result.failed[0].note).toBe('sai đáp án');
  });
});

describe('formatRate', () => {
  it('ghi số lỗi trên số câu kèm phần trăm', () => {
    expect(formatRate({ errors: 1, total: 3 })).toBe('1/3 (33,3%)');
    expect(formatRate({ errors: 0, total: 5 })).toBe('0/5 (0%)');
    expect(formatRate({ errors: 0, total: 0 })).toBe('0/0');
  });
});

describe('upsertQualitySection', () => {
  const result = scoreReview(graded([['f#1', 'PART_5', 'N', 'Y', 'Y', 'a | b']]));
  const sectionA = renderQualitySection('a.csv', result, '2026-12-10');
  const sectionB = renderQualitySection('b.csv', result, '2026-12-11');

  it('mục có bảng theo tiêu chí, theo part và danh sách câu lỗi', () => {
    expect(sectionA).toContain('## a.csv');
    expect(sectionA).toContain('| Đáp án sai | 1/1 (100%) |');
    expect(sectionA).toContain('| PART_5 | 1 |');
    expect(sectionA).toContain('`f#1` (PART_5): đáp án sai. Ghi chú: a \\| b');
  });

  it('tài liệu rỗng thì thêm phần mở đầu', () => {
    const doc = upsertQualitySection('', sectionA, 'a.csv');
    expect(doc.startsWith(QUALITY_DOC_INTRO.trimEnd())).toBe(true);
    expect(doc).toContain('## a.csv');
  });

  it('thêm mục mới và thay mục cùng tên, giữ mục khác', () => {
    let doc = upsertQualitySection('', sectionA, 'a.csv');
    doc = upsertQualitySection(doc, sectionB, 'b.csv');
    const regraded = renderQualitySection('a.csv', scoreReview(graded([['f#1', 'PART_5', 'Y', 'Y', 'Y']])), '2026-12-12');
    doc = upsertQualitySection(doc, regraded, 'a.csv');
    expect(doc.match(/## a\.csv/g)).toHaveLength(1);
    expect(doc).toContain('Chấm ngày 2026-12-12');
    expect(doc).not.toContain('Chấm ngày 2026-12-10');
    expect(doc).toContain('## b.csv');
    expect(doc).toContain('Chấm ngày 2026-12-11');
    expect(doc).not.toContain('\n\n\n');
  });
});
