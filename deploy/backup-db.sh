#!/usr/bin/env bash
# Sao lưu PostgreSQL của bản production, chạy hằng ngày bằng cron (xem docs/DEPLOYMENT.md).
# Biến tùy chọn: BACKUP_DIR (mặc định /var/backups/luyenthitoeic), KEEP_DAYS (mặc định 14),
# ENV_FILE (mặc định .env.production), COMPOSE_FILE (mặc định docker-compose.prod.yml).
set -euo pipefail

# Chạy từ thư mục gốc repo dù cron gọi từ đâu
cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/var/backups/luyenthitoeic}"
KEEP_DAYS="${KEEP_DAYS:-14}"
ENV_FILE="${ENV_FILE:-.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
compose() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"; }

mkdir -p "$BACKUP_DIR"
target="$BACKUP_DIR/toeic-$(date +%F_%H%M).dump"
tmp="$target.partial"

# Ghi ra file tạm rồi mới đổi tên, để bản dở dang không bị coi là bản sao lưu
compose exec -T postgres pg_dump -U toeic -d toeic --format=custom > "$tmp"

# Kiểm tra bản dump đọc được trước khi coi là thành công
if ! compose exec -T postgres pg_restore --list < "$tmp" > /dev/null; then
  rm -f "$tmp"
  echo "$(date -Is) Lỗi: bản sao lưu không đọc được" >&2
  exit 1
fi
mv "$tmp" "$target"
chmod 600 "$target"

# Xóa bản cũ hơn KEEP_DAYS ngày
find "$BACKUP_DIR" -name 'toeic-*.dump' -mtime "+$KEEP_DAYS" -delete

echo "$(date -Is) Đã sao lưu $target ($(du -h "$target" | cut -f1))"
