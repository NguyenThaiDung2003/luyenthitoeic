#!/usr/bin/env bash
# Khôi phục CSDL từ một bản sao lưu: deploy/restore-db.sh /var/backups/luyenthitoeic/toeic-<ngày>.dump
# Ghi đè dữ liệu hiện tại. Thêm --yes để bỏ bước hỏi xác nhận.
set -euo pipefail
cd "$(dirname "$0")/.."

file="${1:-}"
if [[ -z "$file" || ! -f "$file" ]]; then
  echo "Cách dùng: deploy/restore-db.sh <file.dump> [--yes]" >&2
  exit 1
fi

ENV_FILE="${ENV_FILE:-.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
compose() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"; }

if [[ "${2:-}" != "--yes" ]]; then
  read -r -p "Ghi đè toàn bộ CSDL hiện tại bằng $file? Gõ 'khoi phuc' để tiếp tục: " answer
  [[ "$answer" == "khoi phuc" ]] || { echo "Đã hủy."; exit 1; }
fi

# Dừng backend để không có yêu cầu ghi trong lúc khôi phục
compose stop backend
compose exec -T postgres pg_restore -U toeic -d toeic --clean --if-exists --no-owner < "$file"
compose start backend

# Chờ backend khởi động xong và kết nối được CSDL
for _ in $(seq 1 30); do
  if compose exec -T backend node -e "fetch('http://localhost:3001/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" 2>/dev/null; then
    echo "Đã khôi phục từ $file, backend hoạt động."
    exit 0
  fi
  sleep 2
done
echo "Đã khôi phục từ $file nhưng backend chưa phản hồi sau 60 giây; xem log: docker compose logs backend" >&2
exit 1
