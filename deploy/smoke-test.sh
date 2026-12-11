#!/usr/bin/env bash
# Kiểm tra nhanh sau deploy bằng curl: deploy/smoke-test.sh
# Biến: BASE_URL (bắt buộc, ví dụ https://toeic.example.com), TEACHER_EMAIL, TEACHER_PASSWORD (bắt buộc),
# INSECURE=1 để bỏ qua kiểm tra chứng chỉ khi chạy thử với chứng chỉ nội bộ.
# Tạo một học viên thử có email smoke-<thời điểm>@example.com; lượt làm bài của học viên này nằm lại trong CSDL.
set -uo pipefail

: "${BASE_URL:?Thiếu BASE_URL}" "${TEACHER_EMAIL:?Thiếu TEACHER_EMAIL}" "${TEACHER_PASSWORD:?Thiếu TEACHER_PASSWORD}"
BASE_URL="${BASE_URL%/}"
CURL=(curl -sS --max-time 20)
[[ "${INSECURE:-0}" == "1" ]] && CURL+=(-k)

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
passed=0
failed=0
ok() { echo "  ĐẠT   $1"; passed=$((passed + 1)); }
fail() { echo "  LỖI   $1"; failed=$((failed + 1)); }
check() { if eval "$2"; then ok "$1"; else fail "$1"; fi; }

# Trả mã trạng thái, lưu thân vào $work/body và header vào $work/headers
request() {
  local method="$1" path="$2" jar="$3" data="${4:-}"
  local args=(-o "$work/body" -D "$work/headers" -w '%{http_code}' -X "$method" -b "$jar" -c "$jar")
  [[ -n "$data" ]] && args+=(-H 'Content-Type: application/json' --data "$data")
  "${CURL[@]}" "${args[@]}" "$BASE_URL$path"
}
# Đọc một trường từ JSON trong $work/body bằng node nếu có, không thì bằng sed
json_field() { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p" "$work/body" | head -1; }

echo "Kiểm tra $BASE_URL"

host="${BASE_URL#https://}"
code=$("${CURL[@]}" -o /dev/null -w '%{http_code} %{redirect_url}' "http://$host/")
check "HTTP chuyển sang HTTPS ($code)" '[[ "$code" =~ ^30[178]\ https:// ]]'

headers=$("${CURL[@]}" -o /dev/null -D - "$BASE_URL/login")
check "Có header Strict-Transport-Security" 'grep -qi "^strict-transport-security:" <<<"$headers"'
check "Có header X-Frame-Options: DENY" 'grep -qi "^x-frame-options: *DENY" <<<"$headers"'
check "Có header X-Content-Type-Options: nosniff" 'grep -qi "^x-content-type-options: *nosniff" <<<"$headers"'

anon="$work/anon.jar"
code=$(request GET /api/health "$anon")
check "GET /api/health trả 200 và CSDL hoạt động" '[[ "$code" == 200 ]] && grep -q "\"database\":\"up\"" "$work/body"'
code=$(request GET /api/teacher/stats/overview "$anon")
check "API giáo viên trả 401 khi chưa đăng nhập ($code)" '[[ "$code" == 401 ]]'

teacher="$work/teacher.jar"
code=$(request POST /api/auth/login "$teacher" "{\"email\":\"$TEACHER_EMAIL\",\"password\":\"$TEACHER_PASSWORD\"}")
cookie=$(grep -i '^set-cookie: *access_token=' "$work/headers")
check "Giáo viên đăng nhập được ($code)" '[[ "$code" == 200 ]]'
check "Cookie có HttpOnly" 'grep -qi "httponly" <<<"$cookie"'
check "Cookie có Secure" 'grep -qi "secure" <<<"$cookie"'
check "Cookie có SameSite=Lax" 'grep -qi "samesite=lax" <<<"$cookie"'
code=$(request GET /api/teacher/stats/overview "$teacher")
check "Giáo viên xem được thống kê lớp ($code)" '[[ "$code" == 200 ]]'

student="$work/student.jar"
email="smoke-$(date +%s)@example.com"
code=$(request POST /api/auth/register "$student" "{\"email\":\"$email\",\"password\":\"smoke-test-password\",\"fullName\":\"Học viên kiểm thử\",\"role\":\"TEACHER\"}")
check "Đăng ký kèm role TEACHER bị từ chối ($code)" '[[ "$code" == 400 ]]'
code=$(request POST /api/auth/register "$student" "{\"email\":\"$email\",\"password\":\"smoke-test-password\",\"fullName\":\"Học viên kiểm thử\"}")
check "Đăng ký học viên mới ($code)" '[[ "$code" == 201 ]]'
code=$(request GET /api/teacher/stats/overview "$student")
check "Học viên gọi API giáo viên nhận 403 ($code)" '[[ "$code" == 403 ]]'

code=$(request GET /api/exams "$student")
exam_id=$(json_field id)
if [[ "$code" != 200 || -z "$exam_id" ]]; then
  echo "  BỎ QUA làm bài và nộp bài: chưa có đề nào được xuất bản"
else
  code=$(request POST "/api/exams/$exam_id/attempts" "$student")
  attempt_id=$(json_field id)
  check "Bắt đầu làm bài ($code)" '[[ "$code" == 201 && -n "$attempt_id" ]]'
  code=$(request GET "/api/attempts/$attempt_id" "$student")
  check "Đề đang làm không chứa đáp án ($code)" '[[ "$code" == 200 ]] && ! grep -q "correctOption" "$work/body"'
  question_id=$(sed -n 's/.*"questions":\[{"id":"\([^"]*\)".*/\1/p' "$work/body")
  code=$(request PUT "/api/attempts/$attempt_id/answers" "$student" "{\"answers\":[{\"questionId\":\"$question_id\",\"selectedOption\":\"A\",\"isFlagged\":false}]}")
  check "Lưu nháp ($code)" '[[ "$code" == 200 ]]'
  code=$(request POST "/api/attempts/$attempt_id/submit" "$student")
  check "Nộp bài ($code)" '[[ "$code" == 200 || "$code" == 201 ]]'
  code=$(request POST "/api/attempts/$attempt_id/submit" "$student")
  check "Nộp lần hai bị từ chối ($code)" '[[ "$code" == 409 ]]'
  code=$(request GET "/api/attempts/$attempt_id/result" "$student")
  check "Xem kết quả ($code)" '[[ "$code" == 200 ]]'
fi

echo "Kết quả: $passed đạt, $failed lỗi."
[[ "$failed" == 0 ]]
