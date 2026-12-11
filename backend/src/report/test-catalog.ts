// Sinh danh sách ca kiểm thử cho phụ lục báo cáo từ file JSON của Vitest (--reporter=json).
// Các ca đã trình bày trong mục 4.4 được loại ra để phụ lục chỉ chứa các ca còn lại.
import { escapeLatex } from '../ai/eval-ab.js';

export interface VitestAssertion {
  ancestorTitles: string[];
  title: string;
  status: string;
}

export interface VitestReport {
  testResults: { name: string; assertionResults: VitestAssertion[] }[];
}

export interface TestCase {
  // Đường dẫn file test tính từ gốc repo, ví dụ backend/test/exams.e2e-spec.ts
  file: string;
  group: string;
  title: string;
  status: string;
}

export interface CaseMatcher {
  file: string;
  title: string | RegExp;
}

// Các ca đã đưa vào bảng của mục 4.4 (report/Chuong/4_Ket_qua_thuc_nghiem.tex).
// Sửa bảng ở mục 4.4 thì sửa danh sách này theo.
export const SECTION_4_4_CASES: readonly CaseMatcher[] = [
  // 4.4.1 Nộp bài và chấm điểm
  { file: 'backend/src/attempts/scoring.spec.ts', title: /câu đúng được \d+ điểm$/ },
  { file: 'backend/src/attempts/scoring.spec.ts', title: 'đếm câu đúng, tính câu sai và câu bỏ trống là sai' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'tiếp tục lượt đang làm thay vì tạo lượt mới' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'hai yêu cầu bắt đầu cùng lúc chỉ tạo một lượt' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'thời gian còn lại do máy chủ tính' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'lưu nháp giữ lựa chọn và cờ, lần sau ghi đè lần trước' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'không nhận câu hỏi ngoài đề' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'đề nháp không làm được' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'lần nộp thứ hai bị từ chối và kết quả giữ nguyên' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'nhiều yêu cầu nộp cùng lúc chỉ một yêu cầu thành công' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'không nhận lưu nháp sau khi hết giờ' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'nộp sau khi hết giờ chỉ chấm câu đã lưu và đánh dấu tự nộp' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'mở lại đề quá giờ thì bài được chấm tự động' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'bắt đầu lại đề quá giờ tạo lượt mới' },
  // 4.4.2 Phân quyền và không lộ đáp án
  { file: 'backend/test/security.e2e-spec.ts', title: 'mọi endpoint thật đều được khai báo trong bảng quyền' },
  { file: 'backend/test/security.e2e-spec.ts', title: / cần đăng nhập$/ },
  { file: 'backend/test/security.e2e-spec.ts', title: / chặn sai vai trò$/ },
  { file: 'backend/test/security.e2e-spec.ts', title: 'học viên không đọc được đáp án qua bất kỳ endpoint nào trước khi nộp' },
  { file: 'backend/test/security.e2e-spec.ts', title: 'id không phải UUID bị từ chối trước khi chạm CSDL' },
  { file: 'backend/test/security.e2e-spec.ts', title: 'gia hạn phiên trả cookie mới và lấy vai trò hiện tại từ CSDL' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'học viên không tạo được đề và không xem được chi tiết đề' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'đề thi, lưu nháp và danh sách không chứa đáp án trước khi nộp' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'học viên chưa nộp không xem được kết quả' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'không xem, không lưu, không nộp được' },
  { file: 'backend/test/exams.e2e-spec.ts', title: 'không làm được bộ ôn tập của người khác' },
  // 4.4.3 Gợi ý ôn tập: toàn bộ test đơn vị của recommend.ts và nhóm e2e "gợi ý ôn tập"
  { file: 'backend/src/recommendations/recommend.spec.ts', title: /.*/ },
  { file: 'backend/test/insights.e2e-spec.ts', title: 'chưa làm đề thì không tạo được bộ ôn tập' },
  { file: 'backend/test/insights.e2e-spec.ts', title: 'tạo bộ từ câu chưa làm của chủ đề yếu, không lộ cho người khác' },
  { file: 'backend/test/insights.e2e-spec.ts', title: 'bộ ôn tập không hiện trong danh sách đề chung' },
  { file: 'backend/test/insights.e2e-spec.ts', title: 'đã làm hết câu thì báo rõ' },
  { file: 'backend/test/security.e2e-spec.ts', title: 'bấm tạo bộ ôn tập nhiều lần không sinh đề thừa' },
];

// Đường dẫn tuyệt đối của Vitest đổi thành đường dẫn tính từ gốc repo
export function repoPath(absolute: string, project: 'backend' | 'frontend') {
  const normalized = absolute.replaceAll('\\', '/');
  const marker = `/${project}/`;
  const index = normalized.lastIndexOf(marker);
  return index === -1 ? normalized : `${project}/${normalized.slice(index + marker.length)}`;
}

export function collectCases(report: VitestReport, project: 'backend' | 'frontend'): TestCase[] {
  return [...report.testResults]
    .map((result) => ({ ...result, file: repoPath(result.name, project) }))
    .sort((a, b) => a.file.localeCompare(b.file))
    .flatMap((result) =>
      result.assertionResults.map((assertion) => ({
        file: result.file,
        group: assertion.ancestorTitles.join(' / '),
        title: assertion.title,
        status: assertion.status,
      })),
    );
}

const matches = (matcher: CaseMatcher, testCase: TestCase) =>
  matcher.file === testCase.file &&
  (typeof matcher.title === 'string' ? matcher.title === testCase.title : matcher.title.test(testCase.title));

// Tách ca đã trình bày ở mục 4.4; báo lỗi nếu có mục trong danh sách không còn khớp ca nào
// (test bị đổi tên hoặc xóa), để bảng trong báo cáo không lệch khỏi test thật
export function splitCases(cases: TestCase[], matchers: readonly CaseMatcher[] = SECTION_4_4_CASES) {
  const unmatched = matchers.filter((matcher) => !cases.some((testCase) => matches(matcher, testCase)));
  if (unmatched.length > 0) {
    throw new Error(
      `Các ca của mục 4.4 không còn khớp test nào:\n${unmatched.map((m) => `  ${m.file}: ${String(m.title)}`).join('\n')}`,
    );
  }
  const inSection: TestCase[] = [];
  const remaining: TestCase[] = [];
  for (const testCase of cases) {
    (matchers.some((matcher) => matches(matcher, testCase)) ? inSection : remaining).push(testCase);
  }
  return { inSection, remaining };
}

const STATUS_LABELS: Record<string, string> = {
  passed: 'Đạt',
  failed: 'Không đạt',
  skipped: 'Bỏ qua',
  pending: 'Bỏ qua',
  todo: 'Chưa viết',
};

// Ngoài các ký tự escapeLatex đã xử lý, tên test có thể chứa dấu ba chấm do Vitest rút gọn
const latex = (text: string) => escapeLatex(text).replaceAll('…', '\\ldots{}');

export function renderTestCatalogLatex(cases: TestCase[], meta: { date: string; excluded: number }) {
  const rows: string[] = [];
  let currentFile = '';
  let index = 0;
  for (const testCase of cases) {
    if (testCase.file !== currentFile) {
      currentFile = testCase.file;
      const count = cases.filter((item) => item.file === currentFile).length;
      rows.push(`    \\multicolumn{4}{|l|}{\\textbf{\\path{${currentFile}}} (${count} ca)} \\\\ \\hline`);
    }
    index += 1;
    rows.push(
      `    ${index} & ${latex(testCase.group)} & ${latex(testCase.title)} & ${STATUS_LABELS[testCase.status] ?? latex(testCase.status)} \\\\ \\hline`,
    );
  }
  return `% Sinh tự động bởi npm run report:tests ngày ${meta.date}; không sửa tay, chạy lại lệnh để cập nhật.
% Đã loại ${meta.excluded} ca được trình bày trong mục 4.4.
{\\footnotesize
\\begin{longtable}{|r|>{\\raggedright\\arraybackslash}p{3.9cm}|>{\\raggedright\\arraybackslash}p{7.3cm}|l|}
  \\caption{Danh sách các ca kiểm thử ngoài mục \\ref{section:4.4}}
  \\label{table:test_cases} \\\\
  \\hline
  \\textbf{STT} & \\textbf{Nhóm} & \\textbf{Ca kiểm thử} & \\textbf{Kết quả} \\\\ \\hline
  \\endfirsthead
  \\hline
  \\textbf{STT} & \\textbf{Nhóm} & \\textbf{Ca kiểm thử} & \\textbf{Kết quả} \\\\ \\hline
  \\endhead
${rows.join('\n')}
\\end{longtable}
}
`;
}
