import { collectCases, renderTestCatalogLatex, repoPath, splitCases, type VitestReport } from './test-catalog.js';

const report: VitestReport = {
  testResults: [
    {
      name: 'D:/repo/backend/test/z.e2e-spec.ts',
      assertionResults: [{ ancestorTitles: ['Z (e2e)', 'nhóm'], title: 'ca cuối', status: 'passed' }],
    },
    {
      name: 'D:\\repo\\backend\\src\\a\\a.spec.ts',
      assertionResults: [
        { ancestorTitles: ['a'], title: '0/100 câu đúng được 5 điểm', status: 'passed' },
        { ancestorTitles: ['a'], title: 'có ký tự _ % và …', status: 'failed' },
      ],
    },
  ],
};

describe('test-catalog', () => {
  it('đổi đường dẫn tuyệt đối thành đường dẫn từ gốc repo', () => {
    expect(repoPath('D:\\x\\frontend\\components\\a.test.tsx', 'frontend')).toBe('frontend/components/a.test.tsx');
    expect(repoPath('/home/u/repo/backend/test/b.e2e-spec.ts', 'backend')).toBe('backend/test/b.e2e-spec.ts');
  });

  it('gom ca theo file, sắp theo tên file, nối các nhóm describe', () => {
    const cases = collectCases(report, 'backend');
    expect(cases.map((item) => item.file)).toEqual([
      'backend/src/a/a.spec.ts',
      'backend/src/a/a.spec.ts',
      'backend/test/z.e2e-spec.ts',
    ]);
    expect(cases[2].group).toBe('Z (e2e) / nhóm');
  });

  it('tách ca theo tên chính xác hoặc biểu thức chính quy', () => {
    const cases = collectCases(report, 'backend');
    const { inSection, remaining } = splitCases(cases, [
      { file: 'backend/src/a/a.spec.ts', title: /câu đúng được \d+ điểm$/ },
      { file: 'backend/test/z.e2e-spec.ts', title: 'ca cuối' },
    ]);
    expect(inSection).toHaveLength(2);
    expect(remaining.map((item) => item.title)).toEqual(['có ký tự _ % và …']);
  });

  it('báo lỗi khi một ca của mục 4.4 không còn khớp test nào', () => {
    const cases = collectCases(report, 'backend');
    expect(() => splitCases(cases, [{ file: 'backend/test/z.e2e-spec.ts', title: 'ca đã đổi tên' }])).toThrow(
      /ca đã đổi tên/,
    );
  });

  it('danh sách mục 4.4 mặc định khớp với test thật được kiểm tra khi chạy script, không ở đây', () => {
    // Test đơn vị không có kết quả Vitest thật; script report:tests gọi splitCases với danh sách mặc định
    expect(() => splitCases([])).toThrow(/không còn khớp/);
  });

  it('LaTeX có dòng tiêu đề theo file, đánh số liên tục, escape ký tự đặc biệt', () => {
    const latex = renderTestCatalogLatex(collectCases(report, 'backend'), { date: '2026-12-12', excluded: 5 });
    expect(latex).toContain('\\label{table:test_cases}');
    expect(latex).toContain('\\multicolumn{4}{|l|}{\\textbf{\\path{backend/src/a/a.spec.ts}} (2 ca)}');
    expect(latex).toContain('2 & a & có ký tự \\_ \\% và \\ldots{} & Không đạt');
    expect(latex).toContain('3 & Z (e2e) / nhóm & ca cuối & Đạt');
    expect(latex).toContain('Đã loại 5 ca');
  });
});
