// Kịch bản đo tải bằng k6, chạy bằng Docker từ thư mục gốc repo:
//   docker run --rm -v "$PWD/perf:/perf" -e BASE_URL=https://<ten-mien> grafana/k6 run \
//     --summary-export /perf/summary.json /perf/load-test.js
// Cần perf/perf-data.json do npm run perf:setup sinh ra. Hướng dẫn đầy đủ ở docs/DEPLOYMENT.md, mục "Đo hiệu năng".
import exec from 'k6/execution';
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = (__ENV.BASE_URL || '').replace(/\/$/, '');
if (!BASE_URL) throw new Error('Thiếu BASE_URL');
const data = JSON.parse(open(__ENV.PERF_DATA || '/perf/perf-data.json'));
const submitters = data.students.filter((student) => student.submitAttemptId);

const DRAFT_DURATION = __ENV.DRAFT_DURATION || '3m';
const SAVE_INTERVAL_SECONDS = 5;

// Ngưỡng cho từng cặp kịch bản và thao tác; khai báo đủ để file --summary-export có chỉ số riêng của từng cặp
function thresholdsFor(scenario, ops, p95) {
  const result = {};
  for (const op of ops) {
    const tags = `{scenario:${scenario},op:${op}}`;
    result[`http_req_duration${tags}`] = [`p(95)<${p95}`];
    result[`http_req_failed${tags}`] = ['rate<0.01'];
    result[`http_reqs${tags}`] = ['count>0'];
  }
  return result;
}

const STATS_OPS = ['overview', 'topics', 'trend', 'recommendations'];

export const options = {
  insecureSkipTLSVerify: __ENV.INSECURE === '1',
  // Chỉ dùng khi chạy thử: ánh xạ tên miền về IP, ví dụ K6_HOSTS='{"localhost":"172.18.0.6"}'
  hosts: __ENV.K6_HOSTS ? JSON.parse(__ENV.K6_HOSTS) : {},
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    luu_nhap_20: { executor: 'constant-vus', vus: 20, duration: DRAFT_DURATION, exec: 'saveDrafts' },
    luu_nhap_50: {
      executor: 'constant-vus',
      vus: 50,
      duration: DRAFT_DURATION,
      exec: 'saveDrafts',
      startTime: __ENV.START_50 || '3m30s',
    },
    nop_bai_20: {
      executor: 'per-vu-iterations',
      vus: submitters.length,
      iterations: 1,
      exec: 'submit',
      startTime: __ENV.START_SUBMIT || '7m',
    },
    thong_ke: {
      executor: 'constant-vus',
      vus: 20,
      duration: __ENV.STATS_DURATION || '1m',
      exec: 'stats',
      startTime: __ENV.START_STATS || '7m30s',
    },
  },
  thresholds: {
    ...thresholdsFor('luu_nhap_20', ['save'], 1000),
    ...thresholdsFor('luu_nhap_50', ['save'], 1000),
    ...thresholdsFor('nop_bai_20', ['submit'], 2000),
    ...thresholdsFor('thong_ke', STATS_OPS, 1000),
  },
};

const params = (student, op) => ({
  headers: { Cookie: `access_token=${student.token}`, 'Content-Type': 'application/json' },
  tags: { op },
});

// Mỗi người dùng ảo nhận một học viên theo số thứ tự, giữ lượt làm bài riêng cho từng kịch bản
const state = {};

export function saveDrafts() {
  const scenario = exec.scenario.name;
  const student = data.students[(exec.vu.idInTest - 1) % data.students.length];
  if (!state[scenario]) {
    // Mở lượt và tải đề; hai yêu cầu này có op riêng nên không tính vào số liệu lưu nháp
    const start = http.post(`${BASE_URL}/api/exams/${data.exams.draft}/attempts`, null, params(student, 'start'));
    if (!check(start, { 'mở lượt làm bài': (r) => r.status === 201 })) {
      sleep(SAVE_INTERVAL_SECONDS);
      return;
    }
    const attemptId = start.json('id');
    const paper = http.get(`${BASE_URL}/api/attempts/${attemptId}`, params(student, 'paper'));
    state[scenario] = { attemptId, questionIds: paper.json('questions').map((question) => question.id) };
    // Rải thời điểm lưu đầu tiên để các người dùng ảo không gửi cùng một nhịp
    sleep(Math.random() * SAVE_INTERVAL_SECONDS);
  }

  const { attemptId, questionIds } = state[scenario];
  const count = 1 + Math.floor(Math.random() * 3);
  const answers = [];
  for (let i = 0; i < count; i += 1) {
    answers.push({
      questionId: questionIds[Math.floor(Math.random() * questionIds.length)],
      selectedOption: 'ABCD'[Math.floor(Math.random() * 4)],
      isFlagged: false,
    });
  }
  // Câu trùng trong cùng một lần lưu bị bỏ, giống giao diện chỉ gửi trạng thái cuối của mỗi câu
  const unique = Object.values(Object.fromEntries(answers.map((answer) => [answer.questionId, answer])));
  const response = http.put(
    `${BASE_URL}/api/attempts/${attemptId}/answers`,
    JSON.stringify({ answers: unique }),
    params(student, 'save'),
  );
  check(response, { 'lưu nháp 200': (r) => r.status === 200 });
  sleep(SAVE_INTERVAL_SECONDS);
}

export function submit() {
  // Mỗi lần lặp trong kịch bản có số thứ tự riêng, nên mỗi lượt chỉ bị nộp một lần
  const student = submitters[exec.scenario.iterationInTest];
  const response = http.post(
    `${BASE_URL}/api/attempts/${student.submitAttemptId}/submit`,
    null,
    params(student, 'submit'),
  );
  check(response, { 'nộp bài 200': (r) => r.status === 200 });
}

export function stats() {
  const student = data.students[(exec.vu.idInTest - 1) % data.students.length];
  const paths = {
    overview: '/api/stats/me/overview',
    topics: '/api/stats/me/topics',
    trend: '/api/stats/me/trend',
    recommendations: '/api/recommendations',
  };
  for (const op of STATS_OPS) {
    const response = http.get(`${BASE_URL}${paths[op]}`, params(student, op));
    check(response, { [`${op} 200`]: (r) => r.status === 200 });
  }
  sleep(1);
}
