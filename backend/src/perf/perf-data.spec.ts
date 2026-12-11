import { createRng, isPerfEmail, perfStudentEmail, pickItems, randomAnswers } from './perf-data.js';

describe('dữ liệu đo hiệu năng', () => {
  it('đặt email học viên test theo số thứ tự, thuộc tên miền perf.test', () => {
    expect(perfStudentEmail(0)).toBe('perf-001@perf.test');
    expect(perfStudentEmail(49)).toBe('perf-050@perf.test');
    expect(isPerfEmail('PERF-001@Perf.Test')).toBe(true);
    expect(isPerfEmail('hv@perf.test.example.com')).toBe(false);
    expect(isPerfEmail('perf@example.com')).toBe(false);
  });

  it('cùng seed cho cùng dãy số, khác seed cho dãy khác', () => {
    const a = createRng(1);
    const b = createRng(1);
    const sequence = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(sequence);
    expect(createRng(2)()).not.toBe(sequence[0]);
    expect(sequence.every((value) => value >= 0 && value < 1)).toBe(true);
  });

  it('chọn phần tử không trùng và không quá số có sẵn', () => {
    const items = Array.from({ length: 30 }, (_, index) => index);
    const picked = pickItems(items, 20, createRng(3));
    expect(picked).toHaveLength(20);
    expect(new Set(picked).size).toBe(20);
    expect(pickItems([1, 2], 20, createRng(3)).sort((a, b) => a - b)).toEqual([1, 2]);
    expect(items).toHaveLength(30);
  });

  it('sinh câu trả lời A–D hoặc bỏ trống cho mọi câu', () => {
    const ids = Array.from({ length: 200 }, (_, index) => `q${index}`);
    const answers = randomAnswers(ids, createRng(4));
    expect([...answers.keys()]).toEqual(ids);
    const values = [...answers.values()];
    expect(values.every((value) => value === null || ['A', 'B', 'C', 'D'].includes(value))).toBe(true);
    // Tỷ lệ bỏ trống khoảng 10%
    const blank = values.filter((value) => value === null).length;
    expect(blank).toBeGreaterThan(5);
    expect(blank).toBeLessThan(40);
  });
});
