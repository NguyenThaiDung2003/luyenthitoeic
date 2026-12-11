// Chuyển file JSON do k6 xuất (--summary-export) thành bảng Markdown và LaTeX cho báo cáo
import { escapeLatex } from '../ai/eval-ab.js';

// Thứ tự hiển thị và tên tiếng Việt của từng kịch bản, thao tác; khớp với perf/load-test.js
export const PERF_SCENARIOS = [
  { scenario: 'luu_nhap_20', label: 'Lưu nháp, 20 người đồng thời' },
  { scenario: 'luu_nhap_50', label: 'Lưu nháp, 50 người đồng thời' },
  { scenario: 'nop_bai_20', label: 'Nộp bài, 20 người gần cùng lúc' },
  { scenario: 'thong_ke', label: 'API thống kê, 20 người đồng thời' },
] as const;

export const PERF_OPS: Record<string, string> = {
  save: 'PUT /attempts/{id}/answers',
  submit: 'POST /attempts/{id}/submit',
  overview: 'GET /stats/me/overview',
  topics: 'GET /stats/me/topics',
  trend: 'GET /stats/me/trend',
  recommendations: 'GET /recommendations',
};

export interface ServerInfo {
  provider: string;
  vcpu: number | string;
  ramGb: number | string;
  disk: string;
  os: string;
  serverLocation: string;
  clientLocation: string;
  date: string;
  notes?: string;
}

export interface PerfRow {
  scenario: string;
  scenarioLabel: string;
  op: string;
  opLabel: string;
  requests: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
  errorRate: number;
  // false nếu có ít nhất một ngưỡng của cặp kịch bản, thao tác này không đạt
  thresholdsPassed: boolean;
}

interface K6Metric {
  count?: number;
  value?: number;
  med?: number;
  max?: number;
  'p(95)'?: number;
  'p(99)'?: number;
  // Trong file --summary-export, true nghĩa là ngưỡng bị vượt
  thresholds?: Record<string, boolean>;
}

// Tách "http_req_duration{op:save,scenario:luu_nhap_20}" thành tên chỉ số và các tag
export function parseMetricKey(key: string) {
  const match = /^([^{]+)(?:\{(.*)\})?$/.exec(key);
  if (!match) return null;
  const tags: Record<string, string> = {};
  for (const part of (match[2] ?? '').split(',').filter(Boolean)) {
    const index = part.indexOf(':');
    if (index > 0) tags[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return { name: match[1], tags };
}

export function buildPerfRows(summaryText: string): PerfRow[] {
  const summary = JSON.parse(summaryText) as { metrics?: Record<string, K6Metric> };
  const groups = new Map<string, Partial<Record<string, K6Metric>>>();
  for (const [key, metric] of Object.entries(summary.metrics ?? {})) {
    const parsed = parseMetricKey(key);
    if (!parsed?.tags.scenario || !parsed.tags.op) continue;
    const groupKey = `${parsed.tags.scenario}|${parsed.tags.op}`;
    groups.set(groupKey, { ...groups.get(groupKey), [parsed.name]: metric });
  }

  const rows: PerfRow[] = [];
  for (const { scenario, label } of PERF_SCENARIOS) {
    for (const [op, opLabel] of Object.entries(PERF_OPS)) {
      const group = groups.get(`${scenario}|${op}`);
      const duration = group?.http_req_duration;
      if (!duration) continue;
      const metrics = Object.values(group);
      rows.push({
        scenario,
        scenarioLabel: label,
        op,
        opLabel,
        requests: group.http_reqs?.count ?? 0,
        p50: duration.med ?? 0,
        p95: duration['p(95)'] ?? 0,
        p99: duration['p(99)'] ?? 0,
        max: duration.max ?? 0,
        errorRate: group.http_req_failed?.value ?? 0,
        thresholdsPassed: metrics.every((metric) =>
          Object.values(metric?.thresholds ?? {}).every((failed) => !failed),
        ),
      });
    }
  }
  return rows;
}

const ms = (value: number) => `${value.toFixed(0)} ms`;
const percent = (value: number) => `${(value * 100).toFixed(2)}%`;

export function readServerInfo(text: string): ServerInfo {
  const info = JSON.parse(text) as Partial<ServerInfo>;
  for (const field of ['provider', 'vcpu', 'ramGb', 'os', 'serverLocation', 'clientLocation', 'date'] as const) {
    if (info[field] === undefined || info[field] === '') throw new Error(`perf/server.json thiếu "${field}"`);
  }
  return info as ServerInfo;
}

const serverLine = (server: ServerInfo) =>
  `${server.provider}, ${server.vcpu} vCPU, ${server.ramGb} GB RAM${server.disk ? `, ${server.disk}` : ''}, ${server.os}, đặt tại ${server.serverLocation}`;

export function renderPerfMarkdown(rows: PerfRow[], meta: { server: ServerInfo; source: string }) {
  const { server } = meta;
  const table = rows
    .map(
      (row) =>
        `| ${row.scenarioLabel} | \`${row.opLabel}\` | ${row.requests} | ${ms(row.p50)} | ${ms(row.p95)} | ${ms(row.p99)} | ${ms(row.max)} | ${percent(row.errorRate)} | ${row.thresholdsPassed ? 'Đạt' : 'Không đạt'} |`,
    )
    .join('\n');
  return `# Kết quả đo hiệu năng

Sinh tự động bởi \`npm run perf:report\` từ \`${meta.source}\`; không sửa tay, chạy lại lệnh để cập nhật.

## Cấu hình
- Máy chủ: ${serverLine(server)}.
- Máy chạy k6: ${server.clientLocation}.
- Ngày đo: ${server.date}.
- Đường đi của yêu cầu: k6 → Caddy (HTTPS) → Next.js → NestJS → PostgreSQL, tất cả trên cùng máy chủ.
- Trong lúc đo, \`GLOBAL_RATE_LIMIT\` được nới để mọi người dùng ảo đi ra từ một IP không bị giới hạn theo IP chặn; người dùng thật đi từ nhiều IP khác nhau.${server.notes ? `\n- Ghi chú: ${server.notes}` : ''}

## Kịch bản
- Lưu nháp: mỗi người dùng ảo mở một lượt trên đề 20 câu, rồi cứ 5 giây gửi 1–3 câu trả lời, trong 3 phút.
- Nộp bài: mỗi người dùng ảo nộp một lượt đã chọn sẵn đáp án, tất cả bắt đầu cùng lúc.
- API thống kê: mỗi người dùng ảo gọi lần lượt bốn API, nghỉ 1 giây rồi lặp lại, trong 1 phút; mỗi học viên test có 5 lượt đã nộp trong lịch sử.
- Ngưỡng: p95 dưới 1000 ms với lưu nháp và API thống kê, dưới 2000 ms với nộp bài; tỷ lệ lỗi dưới 1%.

## Kết quả
| Kịch bản | Thao tác | Số yêu cầu | p50 | p95 | p99 | Lớn nhất | Tỷ lệ lỗi | Ngưỡng |
|---|---|---|---|---|---|---|---|---|
${table}
`;
}

export function renderPerfLatex(rows: PerfRow[], meta: { server: ServerInfo; source: string }) {
  const body = rows
    .map((row) =>
      [
        escapeLatex(row.scenarioLabel),
        // Cho phép ngắt dòng sau dấu / để tên endpoint dài không tràn cột
        `\\texttt{${escapeLatex(row.opLabel).replaceAll('/', '/\\allowbreak{}')}}`,
        String(row.requests),
        ms(row.p50),
        ms(row.p95),
        escapeLatex(percent(row.errorRate)),
      ].join(' & '),
    )
    .map((line) => `    ${line} \\\\ \\hline`)
    .join('\n');
  return `% Sinh tự động bởi npm run perf:report từ ${escapeLatex(meta.source)}; không sửa tay, chạy lại lệnh để cập nhật.
\\begin{table}[htbp]
  \\centering
  \\footnotesize
  \\caption{Kết quả đo hiệu năng trên máy chủ ${escapeLatex(serverLine(meta.server))}, ngày ${escapeLatex(meta.server.date)}}
  \\label{table:perf}
  \\begin{tabular}{|>{\\raggedright\\arraybackslash}p{2.8cm}|>{\\raggedright\\arraybackslash}p{3.8cm}|r|r|r|r|}
    \\hline
    \\textbf{Kịch bản} & \\textbf{Thao tác} & \\textbf{Số yêu cầu} & \\textbf{p50} & \\textbf{p95} & \\textbf{Tỷ lệ lỗi} \\\\ \\hline
${body}
  \\end{tabular}
\\end{table}
`;
}
