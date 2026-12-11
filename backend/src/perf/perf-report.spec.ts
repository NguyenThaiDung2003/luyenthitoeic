import { buildPerfRows, parseMetricKey, readServerInfo, renderPerfLatex, renderPerfMarkdown } from './perf-report.js';

// Rút gọn từ một file --summary-export thật của k6
const summary = JSON.stringify({
  metrics: {
    http_req_duration: { avg: 50, med: 40, 'p(95)': 90, 'p(99)': 120, max: 300 },
    'http_req_duration{scenario:luu_nhap_20,op:save}': {
      avg: 30, med: 25.4, 'p(95)': 61.2, 'p(99)': 80, max: 140, thresholds: { 'p(95)<1000': false },
    },
    'http_req_failed{scenario:luu_nhap_20,op:save}': { passes: 0, fails: 720, value: 0, thresholds: { 'rate<0.01': false } },
    'http_reqs{scenario:luu_nhap_20,op:save}': { count: 720, rate: 4, thresholds: { 'count>0': false } },
    'http_req_duration{scenario:nop_bai_20,op:submit}': {
      avg: 900, med: 850, 'p(95)': 2400, 'p(99)': 2500, max: 2600, thresholds: { 'p(95)<2000': true },
    },
    'http_req_failed{scenario:nop_bai_20,op:submit}': { passes: 1, fails: 19, value: 0.05 },
    'http_reqs{scenario:nop_bai_20,op:submit}': { count: 20, rate: 1 },
    'http_req_duration{scenario:luu_nhap_20,op:start}': { avg: 10, med: 10, 'p(95)': 10, 'p(99)': 10, max: 10 },
  },
});

const server = {
  provider: 'VPS thử',
  vcpu: 2,
  ramGb: 4,
  disk: '80 GB SSD',
  os: 'Ubuntu 24.04',
  serverLocation: 'Singapore',
  clientLocation: 'Hà Nội',
  date: '2026-12-28',
};

describe('báo cáo hiệu năng', () => {
  it('tách tên chỉ số và tag, kể cả khi không có tag', () => {
    expect(parseMetricKey('http_reqs{op:save,scenario:thong_ke}')).toEqual({
      name: 'http_reqs',
      tags: { op: 'save', scenario: 'thong_ke' },
    });
    expect(parseMetricKey('http_reqs')).toEqual({ name: 'http_reqs', tags: {} });
  });

  it('lấy p50, p95, số yêu cầu, tỷ lệ lỗi theo từng cặp kịch bản và thao tác, theo thứ tự cố định', () => {
    const rows = buildPerfRows(summary);
    expect(rows.map((row) => `${row.scenario}/${row.op}`)).toEqual(['luu_nhap_20/save', 'nop_bai_20/submit']);
    expect(rows[0]).toMatchObject({ requests: 720, p50: 25.4, p95: 61.2, errorRate: 0, thresholdsPassed: true });
    expect(rows[1]).toMatchObject({ requests: 20, p95: 2400, errorRate: 0.05, thresholdsPassed: false });
  });

  it('bỏ qua thao tác phụ như mở lượt làm bài', () => {
    expect(buildPerfRows(summary).some((row) => row.op === 'start')).toBe(false);
  });

  it('bắt buộc điền cấu hình máy chủ', () => {
    expect(() => readServerInfo(JSON.stringify({ ...server, vcpu: '' }))).toThrow('thiếu "vcpu"');
    expect(readServerInfo(JSON.stringify(server)).provider).toBe('VPS thử');
  });

  it('xuất bảng Markdown và LaTeX', () => {
    const rows = buildPerfRows(summary);
    const markdown = renderPerfMarkdown(rows, { server, source: 'summary.json' });
    expect(markdown).toContain('VPS thử, 2 vCPU, 4 GB RAM, 80 GB SSD, Ubuntu 24.04, đặt tại Singapore');
    expect(markdown).toContain('| Lưu nháp, 20 người đồng thời | `PUT /attempts/{id}/answers` | 720 | 25 ms | 61 ms | 80 ms | 140 ms | 0.00% | Đạt |');
    expect(markdown).toContain('| 5.00% | Không đạt |');

    const latex = renderPerfLatex(rows, { server, source: 'summary.json' });
    expect(latex).toContain('\\label{table:perf}');
    expect(latex).toContain(
      '\\texttt{PUT /\\allowbreak{}attempts/\\allowbreak{}\\{id\\}/\\allowbreak{}answers} & 720 & 25 ms & 61 ms & 0.00\\% \\\\ \\hline',
    );
  });
});
