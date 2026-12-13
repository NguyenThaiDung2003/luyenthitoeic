#!/usr/bin/env bash
# Điều kiện của check() là chuỗi để eval mở biến lúc kiểm tra, nên tắt cảnh báo về nháy đơn và biến "không dùng"
# shellcheck disable=SC2016,SC2034,SC2001
# Kiểm tra trạng thái máy chủ, CHỈ ĐỌC; chạy trên EC2 (Session Manager, sudo) trong /opt/toeic.
#   deploy/check-host.sh                       kiểm tra service và in số dòng các bảng chính
#   deploy/check-host.sh --save FILE           như trên, ghi số dòng ra FILE (trước khi khởi động lại máy)
#   deploy/check-host.sh --compare FILE        như trên, so số dòng với FILE (sau khi máy lên lại)
# Dùng cho mục (vii) của docs/PRODUCTION_CHECKLIST.md: khởi động lại EC2 thì mọi service tự lên, dữ liệu còn nguyên.
# Biến tùy chọn: ENV_FILE, COMPOSE_FILE (mặc định .env.production, docker-compose.prod.yml).
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

mode="" file=""
case "${1:-}" in
  --save | --compare) mode="$1"; file="${2:-}"; [[ -n "$file" ]] || { echo "Thiếu FILE sau $1" >&2; exit 2; } ;;
  "") ;;
  *) echo "Cách dùng: deploy/check-host.sh [--save FILE | --compare FILE]" >&2; exit 2 ;;
esac

ENV_FILE="${ENV_FILE:-.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
compose() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"; }
# Phiên psql chỉ đọc: mọi lệnh ghi đều bị PostgreSQL từ chối
psql_ro() {
  compose exec -T -e PGOPTIONS='-c default_transaction_read_only=on' postgres \
    psql -U toeic -d toeic -v ON_ERROR_STOP=1 -tA -F ' ' "$@"
}

passed=0 failed=0 skipped=0
ok() { echo "  ĐẠT    $1"; passed=$((passed + 1)); }
fail() { echo "  LỖI    $1"; failed=$((failed + 1)); }
skip() { echo "  BỎ QUA $1"; skipped=$((skipped + 1)); }
check() { if eval "$2"; then ok "$1"; else fail "$1"; fi; }

echo "Máy $(hostname), khởi động lúc $(uptime -s 2>/dev/null || echo '?'), kiểm tra lúc $(date '+%F %H:%M:%S')"

echo
echo "Dịch vụ hệ thống"
if command -v systemctl >/dev/null && [[ -d /run/systemd/system ]]; then
  for unit in docker.service toeic-backup.timer; do
    check "$unit tự bật khi khởi động (enabled)" '[[ "$(systemctl is-enabled "$unit" 2>/dev/null)" == enabled ]]'
    check "$unit đang chạy (active)" 'systemctl is-active --quiet "$unit"'
  done
  next=$(systemctl list-timers toeic-backup.timer --no-legend 2>/dev/null | awk '{ print $1, $2, $3 }')
  echo "  (lần sao lưu tiếp theo: ${next:-không rõ})"
else
  skip "docker.service, toeic-backup.timer (máy không chạy systemd)"
fi

echo
echo "Container"
for svc in postgres backend frontend caddy; do
  id=$(compose ps -aq "$svc" 2>/dev/null)
  if [[ -z "$id" ]]; then
    fail "$svc có container"
    continue
  fi
  # Trạng thái, health (rỗng nếu không có healthcheck), restart policy, số lần Docker tự khởi động lại
  read -r state health policy restarts < <(docker inspect -f \
    '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}-{{end}} {{.HostConfig.RestartPolicy.Name}} {{.RestartCount}}' "$id")
  check "$svc đang chạy ($state, health $health, khởi động lại $restarts lần)" '[[ "$state" == running && ( "$health" == healthy || "$health" == - ) ]]'
  check "$svc có restart: unless-stopped ($policy)" '[[ "$policy" == unless-stopped ]]'
  ports=$(docker port "$id" 2>/dev/null | tr '\n' ' ')
  if [[ "$svc" == caddy ]]; then
    check "caddy publish 80 và 443 (${ports:-không có})" '[[ "$ports" == *"80/tcp"* && "$ports" == *"443/tcp"* ]]'
  else
    check "$svc không publish cổng ra máy chủ" '[[ -z "$ports" ]]'
  fi
done
mid=$(compose ps -aq migrate 2>/dev/null | head -1)
if [[ -n "$mid" ]]; then
  exit_code=$(docker inspect -f '{{.State.ExitCode}}' "$mid")
  check "migrate đã chạy xong với mã 0 ($exit_code)" '[[ "$exit_code" == 0 ]]'
else
  skip "migrate (container đã bị xóa)"
fi

echo
echo "Dữ liệu"
counts=$(psql_ro -c "
  SELECT 'users', count(*) FROM users UNION ALL
  SELECT 'questions', count(*) FROM questions UNION ALL
  SELECT 'exams', count(*) FROM exams UNION ALL
  SELECT 'attempts', count(*) FROM attempts UNION ALL
  SELECT 'answers', count(*) FROM answers UNION ALL
  SELECT 'ai_explanations', count(*) FROM ai_explanations UNION ALL
  SELECT 'attempt_feedback', count(*) FROM attempt_feedback" 2>&1)
if [[ $? != 0 || -z "$counts" ]]; then
  fail "Đọc số dòng các bảng: $counts"
else
  ok "Đọc được CSDL"
  awk '{ printf "  %-18s %8s\n", $1, $2 }' <<<"$counts"
  case "$mode" in
    --save)
      printf '%s\n' "$counts" >"$file"
      echo "  Đã ghi số dòng vào $file"
      ;;
    --compare)
      if [[ ! -f "$file" ]]; then
        fail "Không tìm thấy $file để so sánh"
      else
        # Trong lúc máy khởi động lại có thể có người dùng làm bài; khi đó số dòng tăng là bình thường
        diff_out=$(diff <(sort "$file") <(sort <<<"$counts"))
        check "Số dòng các bảng khớp với $file" '[[ -z "$diff_out" ]]'
        [[ -n "$diff_out" ]] && sed 's/^/         /' <<<"$diff_out"
      fi
      ;;
  esac
fi

echo
echo "Kết quả: $passed đạt, $failed lỗi, $skipped bỏ qua."
[[ "$failed" == 0 ]]
