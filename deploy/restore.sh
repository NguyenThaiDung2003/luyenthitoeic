#!/usr/bin/env bash
# Khôi phục CSDL từ một bản sao lưu (file trên máy hoặc s3://...).
#   deploy/restore.sh <file.dump | s3://bucket/db/toeic-....dump> [--target-db TÊN] [--drop-after] [--yes]
# Hai chế độ:
#   --target-db TÊN (khác toeic): khôi phục vào một CSDL tạm để thử bản sao lưu dùng được, không đụng CSDL thật
#     hay backend; in số dòng của các bảng chính ở CSDL tạm và CSDL thật để đối chiếu. --drop-after xóa CSDL tạm sau đó.
#   Không có --target-db: ghi đè CSDL thật (toeic). Hỏi xác nhận (bỏ qua bằng --yes), dừng backend trong lúc khôi phục.
# Biến tùy chọn: ENV_FILE, COMPOSE_FILE, AWS_REGION (mặc định .env.production, docker-compose.prod.yml, ap-southeast-1).
set -euo pipefail
cd "$(dirname "$0")/.."

usage() { echo "Cách dùng: deploy/restore.sh <file.dump | s3://...> [--target-db TÊN] [--drop-after] [--yes]" >&2; exit 2; }
source_path="" target_db="toeic" drop_after=0 assume_yes=0
while (( $# > 0 )); do
  case "$1" in
    --target-db) target_db="${2:-}"; shift 2 || usage ;;
    --drop-after) drop_after=1; shift ;;
    --yes) assume_yes=1; shift ;;
    -*) usage ;;
    *) [[ -z "$source_path" ]] || usage; source_path="$1"; shift ;;
  esac
done
[[ -n "$source_path" ]] || usage
[[ "$target_db" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "Tên CSDL không hợp lệ: $target_db" >&2; exit 2; }

ENV_FILE="${ENV_FILE:-.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
REGION="${AWS_REGION:-ap-southeast-1}"
compose() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"; }
psql_() { compose exec -T postgres psql -U toeic -v ON_ERROR_STOP=1 "$@"; }

# Bản trên S3 được tải về file tạm trước
file="$source_path"
if [[ "$source_path" == s3://* ]]; then
  file="$(mktemp)"
  trap 'rm -f "$file"' EXIT
  echo "Tải $source_path"
  aws s3 cp "$source_path" "$file" --region "$REGION" --only-show-errors
fi
[[ -f "$file" ]] || { echo "Không tìm thấy $file" >&2; exit 1; }

# Số dòng của các bảng chính, dùng để đối chiếu bản khôi phục với CSDL thật
count_rows() {
  psql_ -d "$1" -tA -F ' ' -c "
    SELECT 'users', count(*) FROM users UNION ALL
    SELECT 'questions', count(*) FROM questions UNION ALL
    SELECT 'exams', count(*) FROM exams UNION ALL
    SELECT 'attempts', count(*) FROM attempts UNION ALL
    SELECT 'answers', count(*) FROM answers"
}

if [[ "$target_db" != toeic ]]; then
  # Chế độ thử: CSDL tạm phải chưa tồn tại, để không ghi đè nhầm dữ liệu nào
  if [[ -n "$(psql_ -d postgres -tA -c "SELECT 1 FROM pg_database WHERE datname = '$target_db'")" ]]; then
    echo "CSDL $target_db đã tồn tại; xóa trước bằng: docker compose ... exec postgres dropdb -U toeic $target_db" >&2
    exit 1
  fi
  compose exec -T postgres createdb -U toeic "$target_db"
  echo "Khôi phục vào CSDL tạm $target_db"
  compose exec -T postgres pg_restore -U toeic -d "$target_db" --no-owner --exit-on-error < "$file"
  echo "Số dòng (bảng | bản khôi phục | CSDL thật hiện tại):"
  join <(count_rows "$target_db" | sort) <(count_rows toeic | sort) | awk '{ printf "  %-10s %8s %8s\n", $1, $2, $3 }'
  echo "Bản khôi phục được tạo trước thời điểm hiện tại nên CSDL thật có thể có nhiều dòng hơn."
  if (( drop_after )); then
    compose exec -T postgres dropdb -U toeic "$target_db"
    echo "Đã xóa CSDL tạm $target_db"
  else
    echo "Giữ CSDL tạm $target_db để xem thêm; xóa bằng: docker compose ... exec postgres dropdb -U toeic $target_db"
  fi
  exit 0
fi

# Chế độ ghi đè CSDL thật
if (( ! assume_yes )); then
  read -r -p "Ghi đè toàn bộ CSDL toeic bằng $source_path? Gõ 'khoi phuc' để tiếp tục: " answer
  [[ "$answer" == "khoi phuc" ]] || { echo "Đã hủy."; exit 1; }
fi

# Dừng backend để không có yêu cầu ghi trong lúc khôi phục
compose stop backend
compose exec -T postgres pg_restore -U toeic -d toeic --clean --if-exists --no-owner < "$file"
compose start backend

# Chờ backend khởi động xong và kết nối được CSDL
for _ in $(seq 1 30); do
  if compose exec -T backend node -e "fetch('http://localhost:3001/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" 2>/dev/null; then
    echo "Đã khôi phục từ $source_path, backend hoạt động."
    exit 0
  fi
  sleep 2
done
echo "Đã khôi phục từ $source_path nhưng backend chưa phản hồi sau 60 giây; xem log: docker compose logs backend" >&2
exit 1
