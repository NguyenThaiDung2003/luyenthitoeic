#!/usr/bin/env bash
# Chạy trên EC2: đọc mọi tham số dưới /toeic/prod/ trong SSM Parameter Store (SecureString được giải mã)
# và ghi thành file môi trường cho docker-compose.prod.yml, quyền 600.
#   deploy/fetch-env.sh                    # ghi .env.production ở thư mục gốc repo
#   IMAGE_TAG=v1.1.0 deploy/fetch-env.sh   # đồng thời đặt tag image cần chạy
# Biến tùy chọn: SSM_PATH (mặc định /toeic/prod), ENV_FILE (mặc định .env.production), AWS_REGION (mặc định ap-southeast-1).
# Quyền IAM cần có: ssm:GetParametersByPath trên parameter/toeic/prod (xem docs/AWS_SETUP.md mục 3).
# Script không in giá trị của tham số nào ra màn hình.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

SSM_PATH="${SSM_PATH:-/toeic/prod}"
SSM_PATH="${SSM_PATH%/}"
ENV_FILE="${ENV_FILE:-.env.production}"
REGION="${AWS_REGION:-ap-southeast-1}"
# Các biến mà docker-compose.prod.yml bắt buộc phải có
REQUIRED=(DOMAIN ECR_REGISTRY POSTGRES_PASSWORD DATABASE_URL JWT_SECRET SEED_TEACHER_EMAIL SEED_TEACHER_PASSWORD)

tmp="$(mktemp "${ENV_FILE}.XXXXXX")"
trap 'rm -f "$tmp"' EXIT

# Một dòng mỗi tham số: <tên đầy đủ><TAB><giá trị>. CLI tự lật trang khi có nhiều hơn 10 tham số.
raw="$(aws ssm get-parameters-by-path --region "$REGION" --path "$SSM_PATH/" --recursive --with-decryption \
  --query 'Parameters[*].[Name,Value]' --output text)"

declare -A seen=()
{
  echo "# Sinh bởi deploy/fetch-env.sh lúc $(date -Is) từ SSM $SSM_PATH. Không sửa tay, không đưa lên git."
  while IFS=$'\t' read -r name value; do
    [[ -z "$name" ]] && continue
    # Mọi dòng hợp lệ đều bắt đầu bằng đường dẫn; dòng khác là phần sau của một giá trị nhiều dòng
    if [[ "$name" != "$SSM_PATH/"* ]]; then
      echo "Lỗi: có giá trị nhiều dòng trong $SSM_PATH, không ghi được vào file môi trường" >&2; exit 1
    fi
    key="${name##*/}"
    if [[ ! "$key" =~ ^[A-Z][A-Z0-9_]*$ ]]; then
      echo "Lỗi: tên tham số không hợp lệ: $name" >&2; exit 1
    fi
    # Bọc giá trị trong nháy đơn để compose không diễn giải ký tự đặc biệt, nên giá trị không được chứa nháy đơn
    if [[ "$value" == *"'"* ]]; then
      echo "Lỗi: giá trị của $key chứa dấu nháy đơn" >&2; exit 1
    fi
    # IMAGE_TAG do script deploy quản lý, không lấy từ SSM
    [[ "$key" == IMAGE_TAG ]] && continue
    printf "%s='%s'\n" "$key" "$value"
    seen[$key]=1
  done <<< "$raw"
} > "$tmp"

missing=()
for key in "${REQUIRED[@]}"; do
  [[ -n "${seen[$key]:-}" ]] || missing+=("$key")
done
if (( ${#missing[@]} > 0 )); then
  echo "Lỗi: thiếu tham số bắt buộc trong $SSM_PATH: ${missing[*]}" >&2
  exit 1
fi

# IMAGE_TAG: ưu tiên biến môi trường, nếu không có thì giữ giá trị trong file cũ
tag="${IMAGE_TAG:-}"
if [[ -z "$tag" && -f "$ENV_FILE" ]]; then
  tag="$(sed -n "s/^IMAGE_TAG='\{0,1\}\([^']*\)'\{0,1\}$/\1/p" "$ENV_FILE" | tail -1)"
fi
if [[ -n "$tag" ]]; then
  [[ "$tag" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Lỗi: IMAGE_TAG không hợp lệ" >&2; exit 1; }
  printf "IMAGE_TAG='%s'\n" "$tag" >> "$tmp"
else
  echo "Cảnh báo: chưa có IMAGE_TAG; script deploy sẽ đặt giá trị này" >&2
fi

chmod 600 "$tmp"
mv -f "$tmp" "$ENV_FILE"
trap - EXIT
echo "Đã ghi $ENV_FILE với ${#seen[@]} biến từ SSM${tag:+, IMAGE_TAG=$tag}"
