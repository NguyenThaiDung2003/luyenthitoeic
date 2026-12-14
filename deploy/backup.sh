#!/usr/bin/env bash
# Sao lưu PostgreSQL của bản production: pg_dump từ container postgres, nén, kiểm tra, giữ trên máy.
# Trên EC2 chạy hằng ngày bằng systemd timer deploy/systemd/toeic-backup.timer (docs/AWS_SETUP.md mục 11);
# bản sao ở nơi khác là snapshot EBS hằng ngày của cả ổ đĩa, gồm cả thư mục sao lưu này.
# Biến tùy chọn:
#   BACKUP_DIR     thư mục giữ bản trên máy (mặc định /var/backups/luyenthitoeic)
#   KEEP_DAYS      số ngày giữ bản trên máy (mặc định 14)
#   ENV_FILE, COMPOSE_FILE (mặc định .env.production, docker-compose.prod.yml)
set -euo pipefail

# Chạy từ thư mục gốc repo dù cron hay systemd gọi từ đâu
cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/var/backups/luyenthitoeic}"
KEEP_DAYS="${KEEP_DAYS:-14}"
ENV_FILE="${ENV_FILE:-.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
compose() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"; }
fail() { echo "$(date -Is) Lỗi: $*" >&2; exit 1; }

umask 077
mkdir -p "$BACKUP_DIR"
name="toeic-$(date +%F_%H%M).dump"
target="$BACKUP_DIR/$name"
tmp="$target.partial"
trap 'rm -f "$tmp"' EXIT

# Định dạng custom của pg_dump đã nén sẵn (-Z 6: gzip mức 6) và cho phép pg_restore khôi phục chọn lọc.
# Ghi ra file tạm rồi mới đổi tên, để bản dở dang không bị coi là bản sao lưu.
compose exec -T postgres pg_dump -U toeic -d toeic --format=custom -Z 6 > "$tmp" || fail "pg_dump thất bại"

# Kiểm tra bản dump đọc được trước khi coi là thành công
compose exec -T postgres pg_restore --list < "$tmp" > /dev/null || fail "bản sao lưu không đọc được"
mv "$tmp" "$target"
chmod 600 "$target"
size=$(wc -c < "$target" | tr -d ' ')
echo "$(date -Is) Đã sao lưu $target ($size byte)"

# Xóa bản trên máy cũ hơn KEEP_DAYS ngày
find "$BACKUP_DIR" -name 'toeic-*.dump' -mtime "+$KEEP_DAYS" -delete
