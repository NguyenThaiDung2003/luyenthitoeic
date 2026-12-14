#!/usr/bin/env bash
# Điều kiện của check() là chuỗi để eval mở biến lúc kiểm tra, nên tắt cảnh báo về nháy đơn và biến "không dùng"
# shellcheck disable=SC2016,SC2034,SC2001
# Kiểm tra môi trường production từ máy cá nhân, CHỈ ĐỌC: không đăng ký, không làm bài, không gọi API AI.
#   DOMAIN=toeic.example.com [TEACHER_EMAIL=... TEACHER_PASSWORD=...] deploy/check-production.sh
#   DOMAIN=toeic.example.com deploy/check-production.sh --login-probe
# Nhóm kiểm tra (docs/PRODUCTION_CHECKLIST.md): (i) HTTPS, (ii) cookie, (iii) header bảo mật, (iv) cổng,
# (v) giới hạn tốc độ đăng nhập theo IP thật, (vi) phần chỉ đọc của luồng chính.
# Biến:
#   DOMAIN            bắt buộc, không kèm https://
#   TEACHER_EMAIL, TEACHER_PASSWORD  tùy chọn; thiếu thì bỏ qua (ii) và phần giáo viên của (vi)
#   EXPECTED_IP       Elastic IP; có thì so với DNS và dùng IP này để dò cổng
#   OPEN_PORTS        cổng phải mở (mặc định "80 443")
#   CLOSED_PORTS      cổng phải đóng (mặc định "3001 3002 5432"). Cổng 22 chỉ mở cho IP quản trị (SSH qua Termius),
#                     nên chạy từ IP đó thì 22 mở là đúng; chạy từ mạng khác thì đặt CLOSED_PORTS="22 3001 3002 5432"
#   AUTH_RATE_LIMIT   giống biến của backend (mặc định 10)
#   SKIP_RATE_LIMIT=1 bỏ qua (v)
#   INSECURE=1        chỉ dùng khi thử với DOMAIN=localhost (chứng chỉ nội bộ của Caddy)
# Ảnh hưởng tới hệ thống: một lần đăng nhập giáo viên (xóa bộ đếm đăng nhập sai của email đó nếu có) rồi đăng xuất;
# bước (v) làm IP của máy chạy script bị chặn ở /api/auth/login và /api/auth/register khoảng 1 phút. Không ghi bảng nghiệp vụ nào.
# --login-probe: chỉ gửi một yêu cầu đăng nhập rỗng và in mã trả về (400 là chưa bị chặn, 429 là bị chặn).
# Dùng từ một mạng khác ngay sau khi chạy script chính, để xác nhận giới hạn tính theo IP của từng người dùng.
set -uo pipefail

: "${DOMAIN:?Thiếu DOMAIN, ví dụ DOMAIN=toeic.example.com}"
DOMAIN="${DOMAIN#https://}"
DOMAIN="${DOMAIN%/}"
BASE="https://$DOMAIN"
AUTH_RATE_LIMIT="${AUTH_RATE_LIMIT:-10}"
OPEN_PORTS="${OPEN_PORTS:-80 443}"
CLOSED_PORTS="${CLOSED_PORTS:-3001 3002 5432}"
INSECURE="${INSECURE:-0}"
CURL=(curl -sS --max-time 20)
[[ "$INSECURE" == 1 ]] && CURL+=(-k)

# Đăng nhập với thân rỗng: throttler (guard) đếm lượt trước khi ValidationPipe trả 400, nên không chạm CSDL
probe_login() {
  "${CURL[@]}" -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' \
    ${1:+-H "X-Forwarded-For: $1"} --data '{}' "$BASE/api/auth/login"
}

if [[ "${1:-}" == --login-probe ]]; then
  code=$(probe_login)
  echo "$(date '+%H:%M:%S') POST /api/auth/login (thân rỗng): $code"
  case "$code" in
    400) echo "Chưa bị chặn: IP của mạng này được đếm riêng. ĐẠT nếu một mạng khác đang bị chặn." ;;
    429) echo "Bị chặn: nếu mạng này chưa gửi lượt nào trong 1 phút qua thì mọi người dùng đang chung một bộ đếm (LỖI)." ;;
    *) echo "Mã không mong đợi." ;;
  esac
  [[ "$code" == 400 ]]
  exit
fi
[[ -z "${1:-}" ]] || { echo "Cách dùng: DOMAIN=... deploy/check-production.sh [--login-probe]" >&2; exit 2; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
passed=0 failed=0 skipped=0
ok() { echo "  ĐẠT    $1"; passed=$((passed + 1)); }
fail() { echo "  LỖI    $1"; failed=$((failed + 1)); }
skip() { echo "  BỎ QUA $1"; skipped=$((skipped + 1)); }
check() { if eval "$2"; then ok "$1"; else fail "$1"; fi; }
section() { echo; echo "$1"; }

# Trả mã trạng thái; thân ở $work/body, header ở $work/headers. Tham số 3 là cookie jar (tùy chọn).
get() {
  local args=(-o "$work/body" -D "$work/headers" -w '%{http_code}')
  [[ -n "${2:-}" ]] && args+=(-b "$2" -c "$2")
  "${CURL[@]}" "${args[@]}" "$BASE$1"
}
# Giá trị một header (không phân biệt hoa thường), bỏ \r cuối dòng
header_of() { grep -i "^$1:" "$2" | head -1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'; }

echo "Kiểm tra $BASE ($(date '+%F %H:%M:%S'))"

section "(i) HTTPS"
# Elastic IP là IPv4 nên chỉ kết nối bằng IPv4
ip=$("${CURL[@]}" -4 -o /dev/null -w '%{remote_ip}' "$BASE/api/health" 2>/dev/null)
if [[ -z "$ip" ]]; then
  fail "Kết nối được tới $BASE"
elif [[ -n "${EXPECTED_IP:-}" ]]; then
  check "DNS trỏ đúng Elastic IP ($ip)" '[[ "$ip" == "$EXPECTED_IP" ]]'
else
  echo "  (IP kết nối: $ip; đặt EXPECTED_IP để so với Elastic IP)"
fi
target_ip="${EXPECTED_IP:-$ip}"
if [[ "$INSECURE" == 1 ]]; then
  skip "Chứng chỉ được trình duyệt tin cậy (INSECURE=1)"
else
  if curl -sS --max-time 20 -o /dev/null "$BASE/" 2>"$work/tls_err"; then
    ok "Chứng chỉ hợp lệ và được tin cậy"
  else
    fail "Chứng chỉ hợp lệ và được tin cậy: $(tr -d '\r' <"$work/tls_err")"
  fi
fi
if command -v openssl >/dev/null; then
  openssl s_client -connect "$target_ip:443" -servername "$DOMAIN" </dev/null 2>/dev/null \
    | openssl x509 -noout -enddate -checkend $((14 * 86400)) >"$work/cert" 2>/dev/null
  cert_rc=$?
  enddate=$(sed -n 's/^notAfter=//p' "$work/cert")
  if [[ "$INSECURE" == 1 ]]; then
    # Chứng chỉ nội bộ của Caddy chỉ có hạn 12 giờ
    skip "Hạn chứng chỉ (INSECURE=1; hết hạn: ${enddate:-không đọc được})"
  else
    check "Chứng chỉ còn hạn trên 14 ngày (hết hạn: ${enddate:-không đọc được})" '[[ -n "$enddate" && $cert_rc == 0 ]]'
  fi
else
  skip "Hạn chứng chỉ (không có openssl)"
fi
# Bản curl hoặc OpenSSL phía máy cá nhân có thể tự từ chối TLS 1.1; khi đó kết quả vẫn là ĐẠT nhưng chỉ chứng minh
# máy này không dùng được TLS 1.1. Caddy mặc định chỉ nhận TLS 1.2 và 1.3.
check "Không bắt tay được bằng TLS 1.1 trở xuống" '! "${CURL[@]}" --tlsv1.0 --tls-max 1.1 -o /dev/null "$BASE/" 2>/dev/null'
for path in / /api/health; do
  res=$("${CURL[@]}" -o /dev/null -w '%{http_code} %{redirect_url}' "http://$DOMAIN$path")
  check "http://$DOMAIN$path chuyển sang HTTPS ($res)" '[[ "$res" =~ ^30[1278]\ https://$DOMAIN$path$ ]]'
done

section "(iii) Header bảo mật"
for path in /login /api/health; do
  code=$(get "$path")
  h="$work/headers"
  hsts=$(header_of strict-transport-security "$h")
  age=$(sed -n 's/.*max-age=\([0-9]*\).*/\1/p' <<<"$hsts")
  check "$path: Strict-Transport-Security max-age ≥ 1 năm (${hsts:-không có})" '[[ -n "$age" ]] && (( age >= 31536000 ))'
  check "$path: X-Content-Type-Options: nosniff" '[[ "$(header_of x-content-type-options "$h")" == nosniff ]]'
  check "$path: X-Frame-Options: DENY" '[[ "$(header_of x-frame-options "$h")" == DENY ]]'
  check "$path: có Referrer-Policy" '[[ -n "$(header_of referrer-policy "$h")" ]]'
  check "$path: có Permissions-Policy" '[[ -n "$(header_of permissions-policy "$h")" ]]'
  check "$path: không lộ Server, X-Powered-By" '! grep -qiE "^(server|x-powered-by):" "$h"'
done

section "(iv) Cổng mở ra Internet (IP $target_ip)"
# Đi qua CDN hoặc proxy thì IP kết nối không phải máy chủ: khi đó phải đặt EXPECTED_IP
port_open() { timeout 5 bash -c "exec 3<>/dev/tcp/$target_ip/$1" 2>/dev/null; }
for port in $OPEN_PORTS; do check "TCP $port mở" 'port_open "$port"'; done
for port in $CLOSED_PORTS; do check "TCP $port không truy cập được" '! port_open "$port"'; done

section "(vi) Luồng chính, phần chỉ đọc"
for path in / /login /teacher/stats; do
  code=$(get "$path")
  check "Trang $path trả 200 ($code)" '[[ "$code" == 200 ]]'
done
code=$(get /api/health)
check "GET /api/health trả 200, CSDL hoạt động ($code)" '[[ "$code" == 200 ]] && grep -q "\"database\":\"up\"" "$work/body"'
code=$(get /api/teacher/stats/overview)
check "API giáo viên trả 401 khi chưa đăng nhập ($code)" '[[ "$code" == 401 ]]'
code=$(get /api/exams)
check "Danh sách đề trả 401 khi chưa đăng nhập ($code)" '[[ "$code" == 401 ]]'

section "(ii) Cookie và (vi) trang giáo viên"
if [[ -z "${TEACHER_EMAIL:-}" || -z "${TEACHER_PASSWORD:-}" ]]; then
  skip "Đăng nhập giáo viên (thiếu TEACHER_EMAIL, TEACHER_PASSWORD)"
else
  jar="$work/teacher.jar"
  # Thân JSON dựng bằng printf %s, không qua eval, để mật khẩu có ký tự đặc biệt không bị diễn giải
  body=$(printf '{"email":"%s","password":"%s"}' "$TEACHER_EMAIL" "$TEACHER_PASSWORD")
  code=$("${CURL[@]}" -o "$work/body" -D "$work/headers" -w '%{http_code}' -c "$jar" -X POST \
    -H 'Content-Type: application/json' --data "$body" "$BASE/api/auth/login")
  cookie=$(grep -i '^set-cookie: *access_token=' "$work/headers" | tr -d '\r')
  check "Giáo viên đăng nhập được ($code)" '[[ "$code" == 200 && -n "$cookie" ]]'
  for flag in HttpOnly Secure SameSite=Lax Path=/; do
    check "Cookie access_token có $flag" 'grep -qiE "; *$flag(;|$)" <<<"$cookie"'
  done
  check "Cookie có thời hạn (Max-Age hoặc Expires)" 'grep -qiE "; *(max-age|expires)=" <<<"$cookie"'

  code=$(get /api/auth/me "$jar")
  check "GET /api/auth/me trả role TEACHER ($code)" '[[ "$code" == 200 ]] && grep -q "\"role\":\"TEACHER\"" "$work/body"'
  for path in overview topics hardest-questions students-at-risk; do
    code=$(get "/api/teacher/stats/$path" "$jar")
    check "Thống kê lớp /$path trả 200 ($code)" '[[ "$code" == 200 ]]'
  done
  code=$(get "/api/questions?pageSize=1" "$jar")
  total=$(sed -n 's/.*"total":\([0-9]*\).*/\1/p' "$work/body")
  check "Ngân hàng câu hỏi có dữ liệu (${total:-?} câu, $code)" '[[ "$code" == 200 ]] && (( ${total:-0} > 0 ))'
  code=$(get /api/exams "$jar")
  check "Danh sách đề của giáo viên trả 200 ($code)" '[[ "$code" == 200 ]]'
  code=$(get /api/passages "$jar")
  check "Danh sách đoạn văn trả 200 ($code)" '[[ "$code" == 200 ]]'

  code=$("${CURL[@]}" -o /dev/null -D "$work/headers" -w '%{http_code}' -b "$jar" -X POST "$BASE/api/auth/logout")
  cleared=$(grep -i '^set-cookie: *access_token=' "$work/headers" | tr -d '\r')
  check "Đăng xuất xóa cookie với cùng cờ HttpOnly, Secure ($code)" \
    '[[ "$code" == 204 ]] && grep -qi "httponly" <<<"$cleared" && grep -qi "secure" <<<"$cleared"'
fi

section "(v) Giới hạn tốc độ đăng nhập"
if [[ "${SKIP_RATE_LIMIT:-0}" == 1 ]]; then
  skip "Giới hạn tốc độ (SKIP_RATE_LIMIT=1)"
else
  echo "  Gửi $((AUTH_RATE_LIMIT + 3)) lượt đăng nhập rỗng, mỗi lượt giả một X-Forwarded-For khác."
  echo "  IP của máy này sẽ bị chặn ở /api/auth khoảng 1 phút."
  codes=()
  for i in $(seq 1 $((AUTH_RATE_LIMIT + 3))); do
    codes+=("$(probe_login "203.0.113.$i")")
  done
  echo "  Mã trả về: ${codes[*]}"
  check "Lượt đầu bị từ chối vì thiếu dữ liệu (400), không phải 429" '[[ "${codes[0]}" == 400 ]]'
  check "Có lượt bị chặn 429: X-Forwarded-For giả không lách được giới hạn" '[[ " ${codes[*]} " == *" 429 "* ]]'
  check "Không có lỗi 5xx" '[[ ! " ${codes[*]} " =~ \ 5[0-9][0-9]\  ]]'
  echo "  Việc còn lại (làm tay, trong vòng 60 giây từ $(date '+%H:%M:%S')): từ một mạng khác chạy"
  echo "    DOMAIN=$DOMAIN deploy/check-production.sh --login-probe"
  echo "  và phải nhận 400. Xem docs/PRODUCTION_CHECKLIST.md mục C."
fi

echo
echo "Kết quả: $passed đạt, $failed lỗi, $skipped bỏ qua."
[[ "$failed" == 0 ]]
