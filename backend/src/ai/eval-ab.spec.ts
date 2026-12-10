import { OptionKey } from '../generated/prisma/client.js';
import {
  buildBlindRows,
  buildEvalPrompt,
  computeEvalReport,
  escapeLatex,
  EVAL_COLUMNS,
  type EvalKey,
  type EvalProgress,
  pendingTasks,
  readPricing,
  renderLatexTable,
  renderMarkdown,
  resultKey,
  sampleSd,
  selectBalancedPairs,
} from './eval-ab.js';
import { runEvalGeneration } from './eval-ab.runner.js';
import { toCsv } from './evaluation.js';
import type { QuestionForExplain } from './explanation-generation.js';
import { GeminiError } from './gemini.client.js';
import { loadPrompt } from './request-explanation.js';

const question = (id: string, part: string, topic: string, extra: Partial<QuestionForExplain> = {}): QuestionForExplain => ({
  id,
  part,
  content: `Câu ${id}`,
  options: ['a', 'b', 'c', 'd'],
  correctOption: OptionKey.A,
  explanation: `Giải thích soạn sẵn ${id}`,
  topic: { name: topic },
  passage: null,
  ...extra,
});

// Ngân hàng lệch: Part 5 nhiều câu hơn hẳn Part 6, 7
const bank = [
  ...Array.from({ length: 8 }, (_, i) => question(`p5-${i}`, 'PART_5', i % 2 ? 'Thì' : 'Từ loại')),
  question('p6-0', 'PART_6', 'Liên từ'),
  question('p7-0', 'PART_7', 'Email'),
  question('p7-1', 'PART_7', 'Quảng cáo'),
];
const fixedRandom = () => 0;

describe('selectBalancedPairs', () => {
  it('chia đều theo part, part thiếu cặp thì phần còn lại chia cho part khác', () => {
    const pairs = selectBalancedPairs(bank, 12, fixedRandom);
    const partOf = (id: string) => id.split('-')[0];
    const count = (prefix: string) => pairs.filter((pair) => partOf(pair.questionId) === prefix).length;
    expect(pairs).toHaveLength(12);
    // 4 vòng đầu mỗi part một cặp; Part 6 chỉ có 3 cặp nên Part 5 và 7 nhận phần dư
    expect(count('p6')).toBe(3);
    expect(count('p5')).toBe(5);
    expect(count('p7')).toBe(4);
  });

  it('xoay vòng chủ đề trong part và ưu tiên câu chưa được chọn', () => {
    const pairs = selectBalancedPairs(bank, 30, fixedRandom).filter((pair) => pair.questionId.startsWith('p5'));
    const firstEight = pairs.slice(0, 8).map((pair) => pair.questionId);
    expect(new Set(firstEight).size).toBe(8);
    const topics = firstEight.map((id) => Number(id.split('-')[1]) % 2);
    expect(topics.filter((value) => value === 0)).toHaveLength(4);
  });

  it('không trùng cặp, ngân hàng nhỏ thì lấy hết', () => {
    const pairs = selectBalancedPairs(bank, 100);
    expect(pairs).toHaveLength(bank.length * 3);
    expect(new Set(pairs.map((pair) => `${pair.questionId}:${pair.selectedOption}`)).size).toBe(pairs.length);
    expect(pairs.every((pair) => pair.selectedOption !== OptionKey.A)).toBe(true);
  });
});

describe('buildEvalPrompt', () => {
  const item = question('q1', 'PART_5', 'Chủ đề riêng');

  it('A có chủ đề và giải thích soạn sẵn, B không có', () => {
    const a = buildEvalPrompt('A', loadPrompt('explain-answer'), item, OptionKey.B);
    const b = buildEvalPrompt('B', loadPrompt('explain-answer-short'), item, OptionKey.B);
    expect(a).toContain('Chủ đề riêng');
    expect(a).toContain('Giải thích soạn sẵn q1');
    expect(b).not.toContain('Chủ đề riêng');
    expect(b).not.toContain('Giải thích soạn sẵn');
    expect(b).not.toContain('preparedExplanation');
    expect(b).toContain('"selectedOption": "B"');
  });
});

const content = { whyCorrect: 'Đúng vì', whyWrong: 'Sai vì', keyPoint: 'Ghi nhớ', similarExample: 'Example.' };
const usage = { promptTokens: 300, outputTokens: 80, thoughtTokens: 20, totalTokens: 400 };
const modelText = JSON.stringify({
  vi_sao_dung: 'Đúng vì',
  vi_sao_sai: 'Sai vì',
  diem_kien_thuc: 'Ghi nhớ',
  vi_du_tuong_tu: 'Example.',
});

const newProgress = (pairs = selectBalancedPairs(bank.slice(8), 4, fixedRandom)): EvalProgress => ({
  createdAt: '2026-12-10T00:00:00.000Z',
  model: 'model-test',
  prompts: { A: 'explain-answer', B: 'explain-answer-short' },
  pairs,
  results: {},
});
const byId = new Map(bank.map((item) => [item.id, item]));
const templates = { A: 'Mẫu A', B: 'Mẫu B' };

describe('runEvalGeneration', () => {
  it('dừng khi hết hạn mức, chạy lại thì đi tiếp không gọi lại cặp đã xong', async () => {
    const progress = newProgress();
    const save = vi.fn();
    const client = { generateJsonWithUsage: vi.fn() };
    client.generateJsonWithUsage
      .mockResolvedValueOnce({ text: modelText, usage })
      .mockResolvedValueOnce({ text: modelText, usage })
      .mockRejectedValueOnce(new GeminiError('quota_exceeded'));

    const first = await runEvalGeneration(client, byId, progress, { templates, save });
    expect(first).toMatchObject({ generated: 2, stoppedByQuota: true, remaining: 6 });
    expect(save).toHaveBeenCalledTimes(2);

    client.generateJsonWithUsage.mockReset();
    client.generateJsonWithUsage.mockResolvedValue({ text: modelText, usage });
    const second = await runEvalGeneration(client, byId, progress, { templates, save });
    expect(second).toMatchObject({ generated: 6, remaining: 0 });
    expect(client.generateJsonWithUsage).toHaveBeenCalledTimes(6);
    expect(pendingTasks(progress)).toEqual([]);

    // Gọi đúng model của lần chọn mẫu, token ra gồm cả token suy nghĩ
    expect(client.generateJsonWithUsage.mock.calls[0][2]).toEqual({ model: 'model-test' });
    expect(progress.results[resultKey(progress.pairs[0], 'A')]).toEqual({ content, inputTokens: 300, outputTokens: 100 });
  });

  it('sai định dạng hai lần thì ghi thất bại; lỗi kết nối thì để lần sau thử lại', async () => {
    const progress = newProgress(newProgress().pairs.slice(0, 1));
    const client = { generateJsonWithUsage: vi.fn() };
    client.generateJsonWithUsage
      .mockResolvedValueOnce({ text: 'hỏng', usage })
      .mockResolvedValueOnce({ text: '{}', usage })
      .mockRejectedValueOnce(new GeminiError('unavailable'));

    const summary = await runEvalGeneration(client, byId, progress, { templates, save: vi.fn() });
    expect(summary).toMatchObject({ generated: 0, formatFailures: 1, unavailable: 1, remaining: 1 });
    expect(progress.results[resultKey(progress.pairs[0], 'A')]).toEqual({ failed: true, reason: 'sai định dạng' });
  });
});

function finishedProgress() {
  const progress = newProgress();
  for (const pair of progress.pairs) {
    progress.results[resultKey(pair, 'A')] = { content, inputTokens: 300, outputTokens: 100 };
    progress.results[resultKey(pair, 'B')] = { content, inputTokens: 200, outputTokens: 90 };
  }
  // Một lượt B thất bại
  progress.results[resultKey(progress.pairs[3], 'B')] = { failed: true, reason: 'sai định dạng' };
  return progress;
}

describe('buildBlindRows', () => {
  it('CSV không lộ cấu hình, mã dòng duy nhất, file khóa khớp từng dòng', () => {
    const progress = finishedProgress();
    const { rows, key } = buildBlindRows(progress, byId);
    expect(rows).toHaveLength(7);
    expect(Object.keys(rows[0])).toEqual([...EVAL_COLUMNS]);

    const csv = toCsv(rows, EVAL_COLUMNS);
    expect(csv).not.toMatch(/explain-answer|cấu hình|config|token/i);
    expect(new Set(rows.map((row) => row.ma_dong)).size).toBe(7);
    expect(rows.every((row) => !row.dung_noi_dung && !row.de_hieu && !row.huu_ich)).toBe(true);

    for (const row of rows) {
      const keyRow = key.rows[row.ma_dong];
      expect(keyRow.selectedOption).toBe(row.dap_an_hoc_vien_chon);
      expect(byId.get(keyRow.questionId)?.content).toBe(row.cau_hoi);
    }
    const configs = Object.values(key.rows).map((row) => row.config);
    expect(configs.filter((config) => config === 'A')).toHaveLength(4);
    expect(key.failures).toEqual([{ config: 'B', ...progress.pairs[3], reason: 'sai định dạng' }]);
  });

  it('xáo thứ tự nên dòng A và B không nằm theo khối cố định', () => {
    const seen = new Set<string>();
    for (let run = 0; run < 20; run += 1) {
      const { key } = buildBlindRows(finishedProgress(), byId);
      seen.add(Object.values(key.rows).map((row) => row.config).join(''));
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('computeEvalReport', () => {
  const key: EvalKey = {
    createdAt: '',
    model: 'model-test',
    prompts: { A: 'explain-answer', B: 'explain-answer-short' },
    rows: {
      R1: { config: 'A', questionId: 'q1', selectedOption: OptionKey.B, inputTokens: 300, outputTokens: 100 },
      R2: { config: 'B', questionId: 'q1', selectedOption: OptionKey.B, inputTokens: 200, outputTokens: 80 },
      R3: { config: 'A', questionId: 'q2', selectedOption: OptionKey.C, inputTokens: 500, outputTokens: 120 },
      R4: { config: 'B', questionId: 'q2', selectedOption: OptionKey.C, inputTokens: 220, outputTokens: 100 },
      R5: { config: 'A', questionId: 'q3', selectedOption: OptionKey.D, inputTokens: 400, outputTokens: 110 },
    },
    failures: [{ config: 'B', questionId: 'q3', selectedOption: OptionKey.D, reason: 'sai định dạng' }],
  };
  const csv = [
    'ma_dong;loi_giai_thich;dung_noi_dung;de_hieu;huu_ich;ghi_chu',
    'R1;x;5;4;3;',
    'R3;x;2;4;5;',
    'R5;x;5;5;4;',
    'R2;x;1;3;2;sai quy tắc',
    'R4;x;4;;3;',
    'R9;x;5;5;5;',
  ].join('\n');
  const pricing = { inputUsdPerMillion: 0.1, outputUsdPerMillion: 0.4 };

  it('tính trung bình, độ lệch chuẩn, tỷ lệ lỗi, token và chi phí theo cấu hình', () => {
    const report = computeEvalReport(csv, key, pricing);
    const [a, b] = report.configs;
    expect(a.rated).toBe(3);
    expect(a.criteria.dung_noi_dung!.mean).toBe(4);
    // Điểm 5, 2, 5: độ lệch chuẩn mẫu = căn(3) ≈ 1,732
    expect(a.criteria.dung_noi_dung!.sd).toBeCloseTo(Math.sqrt(3), 6);
    expect(a.contentErrorRate).toBeCloseTo(1 / 3, 6);
    expect(a.avgInputTokens).toBe(400);
    expect(a.avgOutputTokens).toBe(110);
    expect(a.avgCostUsd).toBeCloseTo((400 * 0.1 + 110 * 0.4) / 1e6, 12);
    expect(a.failures).toBe(0);

    // R4 thiếu điểm nên B chỉ còn một dòng, không tính được độ lệch chuẩn
    expect(b.rated).toBe(1);
    expect(b.criteria.dung_noi_dung).toEqual({ mean: 1, sd: null });
    expect(b.contentErrorRate).toBe(1);
    expect(b.generated).toBe(2);
    expect(b.failures).toBe(1);

    expect(report.errors).toEqual([
      'R4: điểm phải là số nguyên từ 1 đến 5 ở cả ba cột',
      'R9: mã dòng không có trong file khóa',
    ]);
  });

  it('báo mã trùng và thiếu cột', () => {
    const duplicated = computeEvalReport('ma_dong,dung_noi_dung,de_hieu,huu_ich\nR1,5,5,5\nR1,4,4,4\n', key, null);
    expect(duplicated.errors).toEqual(['R1: mã dòng bị trùng']);
    expect(computeEvalReport('ma_dong,de_hieu\nR1,5\n', key, null).errors[0]).toContain('Thiếu cột');
  });

  it('chưa nhập giá thì ghi "chưa có giá"', () => {
    expect(readPricing('{"inputUsdPerMillion": null, "outputUsdPerMillion": 0.4}')).toBeNull();
    expect(readPricing('{"inputUsdPerMillion": 0.1, "outputUsdPerMillion": 0.4}')).not.toBeNull();
    const report = computeEvalReport(csv, key, null);
    expect(report.configs[0].avgCostUsd).toBeNull();
    expect(renderLatexTable(report, { source: 'x.csv', model: 'm' })).toContain('chưa có giá');
  });

  it('xuất bảng LaTeX có nhãn, số dùng dấu phẩy, thoát ký tự đặc biệt', () => {
    const report = computeEvalReport(csv, key, pricing);
    const latex = renderLatexTable(report, { source: '2026_12_10.csv', model: 'gemini_lite' });
    expect(latex).toContain('\\label{table:eval}');
    expect(latex).toContain('4,00 $\\pm$ 1,73');
    expect(latex).toContain('$\\le$ 2');
    expect(latex).not.toMatch(/[±≤]/);
    expect(latex).toContain('33,3\\%');
    expect(latex).toContain('gemini\\_lite');
    expect(escapeLatex('50% a_b & #1')).toBe('50\\% a\\_b \\& \\#1');

    const markdown = renderMarkdown(report, { source: 'x.csv', key, pricing: null, date: '2026-12-10' });
    expect(markdown).toContain('| Số lời giải thích đã chấm | 3 | 1 |');
    expect(markdown).toContain('## Dòng bị loại (2)');
  });

  it('độ lệch chuẩn mẫu chia cho n - 1', () => {
    expect(sampleSd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    expect(sampleSd([3])).toBeNull();
  });
});
