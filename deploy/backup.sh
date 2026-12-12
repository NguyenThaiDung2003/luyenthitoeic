#!/usr/bin/env bash
# Sao lưu PostgreSQL của bản production: pg_dump từ container postgres, nén, kiểm tra, rồi đẩy lên S3 nếu có BACKUP_BUCKET.
# Trên EC2 chạy hằng ngày bằng systemd timer deploy/systemd/toeic-backup.timer (docs/AWS_SETUP.md mục 10);
# trên VPS có thể dùng cron (docs/DEPLOYMENT.md mục 2.5).
# Biến tùy chọn:
#   BACKUP_BUCKET  tên bucket S3; để trống thì chỉ giữ bản trên máy
#   BACKUP_DIR     thư mục giữ bản trên máy (mặc định /var/backups/luyenthitoeic)
#   KEEP_DAYS      số ngày giữ bản trên máy (mặc định 14); bản trên S3 do lifecycle của bucket xóa sau 14 ngày
#   ENV_FILE, COMPOSE_FILE, AWS_REGION (mặc định .env.production, docker-compose.prod.yml, ap-southeast-1)
set -euo pipefail

# Chạy từ thư mục gốc repo dù cron hay systemd gọi từ đâu
cd "$(dirname "$0")/.."

BACKUP_DIR="${BACKUP_DIR:-/var/backups/luyenthitoeic}"
KEEP_DAYS="${KEEP_DAYS:-14}"
BACKUP_BUCKET="${BACKUP_BUCKET:-}"
REGION="${AWS_REGION:-ap-southeast-1}"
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

# Đẩy lên S3 (thư mục db/, đúng phạm vi quyền của role EC2) và so kích thước để chắc bản trên S3 đầy đủ
if [[ -n "$BACKUP_BUCKET" ]]; then
  key="db/$name"
  aws s3 cp "$target" "s3://$BACKUP_BUCKET/$key" --region "$REGION" --sse AES256 --only-show-errors \
    || fail "không đẩy được lên s3://$BACKUP_BUCKET/$key"
  remote_size=$(aws s3api head-object --bucket "$BACKUP_BUCKET" --key "$key" --region "$REGION" \
    --query ContentLength --output text) || fail "không đọc được thông tin s3://$BACKUP_BUCKET/$key"
  [[ "$remote_size" == "$size" ]] || fail "kích thước trên S3 ($remote_size) khác bản trên máy ($size)"
  echo "$(date -Is) Đã đẩy lên s3://$BACKUP_BUCKET/$key"
fi

# Xóa bản trên máy cũ hơn KEEP_DAYS ngày
find "$BACKUP_DIR" -name 'toeic-*.dump' -mtime "+$KEEP_DAYS" -delete
