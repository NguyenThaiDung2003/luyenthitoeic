import { parseCsv } from '../ai/evaluation.js';
import {
  AI_ITEMS,
  describeValues,
  findColumns,
  OPEN_ITEMS,
  parseResponses,
  renderUserTestLatex,
  renderUserTestMarkdown,
  summarize,
  SUS_ITEMS,
  susScore,
  tCritical95,
} from './user-test-report.js';

// Tiêu đề giống Google Form: cột dấu thời gian, rồi từng câu có mã ở đầu
const HEADER = [
  'Dấu thời gian',
  ...[...SUS_ITEMS, ...AI_ITEMS, ...OPEN_ITEMS].map((item) => `${item.code}. ${item.text}`),
];

// Tạo một dòng CSV: 10 điểm SUS, 4 điểm AI, 2 câu mở
const row = (sus: (number | string)[], ai: (number | string)[] = [4, 4, 4, 4], open = ['', '']) => [
  '2026/12/20 9:00:00 SA GMT+7',
  ...sus.map(String),
  ...ai.map(String),
  ...open,
];

const scoresOf = (values: number[]) =>
  Object.fromEntries(SUS_ITEMS.map((item, index) => [item.code, values[index]]));

describe('susScore', () => {
  it('toàn bộ chọn 3 cho 50 điểm', () => {
    expect(susScore(scoresOf(Array(10).fill(3)))).toBe(50);
  });

  it('câu lẻ 5, câu chẵn 1 cho 100 điểm; ngược lại cho 0 điểm', () => {
    expect(susScore(scoresOf([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]))).toBe(100);
    expect(susScore(scoresOf([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]))).toBe(0);
  });

  it('bộ điểm hỗn hợp tính tay', () => {
    // Câu lẻ 4,5,4,3,4 góp 3+4+3+2+3 = 15; câu chẵn 2,1,2,2,3 góp 3+4+3+3+2 = 15; 30 × 2,5 = 75
    expect(susScore(scoresOf([4, 2, 5, 1, 4, 2, 3, 2, 4, 3]))).toBe(75);
  });

  it('thiếu một câu thì không tính', () => {
    const scores = scoresOf(Array(10).fill(3));
    scores.S7 = null as unknown as number;
    expect(susScore(scores)).toBeNull();
  });
});

describe('findColumns', () => {
  it('nhận cột theo mã, S1 không nhầm với S10 dù S10 đứng trước', () => {
    const header = ['Dấu thời gian', 'S10. b', ...HEADER.slice(1).filter((title) => !title.startsWith('S10.'))];
    const columns = findColumns(header);
    expect(columns.S10).toBe(1);
    expect(header[columns.S1]).toMatch(/^S1\. /);
  });

  it('báo lỗi nêu rõ mã còn thiếu', () => {
    expect(() => findColumns(HEADER.filter((title) => !/^(A3|M2)\./.test(title)))).toThrow(/A3, M2/);
  });
});

describe('parseResponses và summarize', () => {
  it('loại dòng thiếu câu SUS khỏi điểm SUS nhưng vẫn tính câu AI, bỏ dòng trống', () => {
    const rows = [
      HEADER,
      row([4, 2, 5, 1, 4, 2, 3, 2, 4, 3], [5, 4, 3, 2], ['Giải thích rõ', '']),
      row([3, 3, 3, 3, 3, '', 3, 3, 3, 3], [4, 4, '', 5], ['', 'Chậm khi tải']),
      row([5, 1, 5, 1, 5, 1, 5, 1, 5, 1], [5, 5, 5, 6]),
      Array(HEADER.length).fill(''),
    ];
    const { responses, warnings } = parseResponses(rows);
    expect(responses).toHaveLength(3);
    expect(warnings).toEqual([
      'Dòng 3: thiếu S6, không tính điểm SUS cho dòng này.',
      'Dòng 4: câu A4 có giá trị "6" ngoài thang 1–5, bỏ qua.',
    ]);

    const summary = summarize(responses);
    expect(summary.totalResponses).toBe(3);
    expect(summary.sus.n).toBe(2);
    expect(summary.sus.mean).toBe(87.5);
    // Điểm từng câu SUS chỉ lấy trên các phiếu hợp lệ
    expect(summary.susItems[0]).toMatchObject({ code: 'S1', n: 2, mean: 4.5, agreeRate: 1 });
    // A3: 3 và trống và 5; A4: 2, 5, còn 6 bị bỏ
    expect(summary.aiItems[2]).toMatchObject({ code: 'A3', n: 2, mean: 4, agreeRate: 0.5 });
    expect(summary.aiItems[3]).toMatchObject({ code: 'A4', n: 2, mean: 3.5 });
    expect(summary.openAnswers).toEqual({ M1: ['Giải thích rõ'], M2: ['Chậm khi tải'] });
  });

  it('đọc được CSV Google Form có BOM và ngoặc kép', () => {
    const quote = (cells: string[]) => cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',');
    const csv = `﻿${quote(HEADER)}\r\n${quote(row(Array(10).fill(3), [4, 4, 4, 4], ['Ý kiến, có dấu phẩy', '']))}\r\n`;
    const { responses } = parseResponses(parseCsv(csv));
    expect(susScore(responses[0].scores)).toBe(50);
    expect(responses[0].open.M1).toBe('Ý kiến, có dấu phẩy');
  });
});

describe('describeValues', () => {
  it('độ lệch chuẩn mẫu, trung vị và khoảng tin cậy theo t', () => {
    const stat = describeValues([70, 80, 90]);
    expect(stat.mean).toBe(80);
    expect(stat.sd).toBe(10);
    expect(stat.median).toBe(80);
    // t(2) = 4,303; sai số chuẩn 10/√3
    const margin = (4.303 * 10) / Math.sqrt(3);
    expect(stat.ci95?.[0]).toBeCloseTo(80 - margin, 6);
    expect(stat.ci95?.[1]).toBeCloseTo(80 + margin, 6);
  });

  it('n = 1 không có độ lệch chuẩn và khoảng tin cậy; n = 0 trả toàn null', () => {
    expect(describeValues([65])).toMatchObject({ n: 1, mean: 65, sd: null, ci95: null, median: 65 });
    expect(describeValues([])).toMatchObject({ n: 0, mean: null, min: null });
    expect(describeValues([1, 2, 3, 4]).median).toBe(2.5);
  });

  it('bậc tự do ngoài bảng dùng mốc nhỏ hơn gần nhất', () => {
    expect(tCritical95(9)).toBe(2.262);
    expect(tCritical95(45)).toBe(2.021);
    expect(tCritical95(500)).toBe(1.96);
    expect(tCritical95(0)).toBeNull();
  });
});

describe('xuất báo cáo', () => {
  const summary = summarize(
    parseResponses([
      HEADER,
      row([4, 2, 5, 1, 4, 2, 3, 2, 4, 3], [5, 4, 3, 2], ['Có | ký tự\nxuống dòng', '']),
      row([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]),
    ]).responses,
  );
  const meta = { source: 'phieu_tra_loi_01.csv', date: '2026-12-20' };

  it('LaTeX có hai bảng có nhãn, số thập phân dấu phẩy, escape ký tự đặc biệt', () => {
    const latex = renderUserTestLatex(summary, meta);
    expect(latex).toContain('\\label{table:user_test_sus}');
    expect(latex).toContain('\\label{table:user_test_ai}');
    expect(latex).toContain('phieu\\_tra\\_loi\\_01.csv');
    expect(latex).toContain('{Điểm SUS trung bình} & \\multicolumn{2}{r|}{87,5}');
    expect(latex).toContain('A1 & ');
    expect(latex).toContain('A3 & Nhận xét');
    expect(latex).toContain('3,50 & 0,71 & 50,0\\%');
  });

  it('Markdown giữ câu trả lời mở trên một dòng, escape dấu |', () => {
    const markdown = renderUserTestMarkdown(summary, meta);
    expect(markdown).toContain('| Điểm SUS trung bình | 87,5 |');
    expect(markdown).toContain('| Số phiếu hợp lệ (đủ 10 câu SUS) | 2/2 |');
    expect(markdown).toContain('- Có \\| ký tự xuống dòng');
    expect(markdown).toContain('Không có câu trả lời.');
  });
});
