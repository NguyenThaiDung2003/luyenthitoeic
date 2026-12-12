#!/usr/bin/env bash
# Chạy trên EC2 (bằng root, qua SSM Run Command từ .github/workflows/deploy.yml) để chuyển sang một tag image mới:
#   PREV_COMMIT=<commit đang chạy trước khi checkout> deploy/remote-deploy.sh <IMAGE_TAG>
# Các bước:
#   (i) ghi lại tag đang chạy để quay lại; (ii) fetch-env.sh; (iii) đăng nhập ECR, kéo image;
#   (iv) migrate; (v) up -d; (vi) kiểm tra /api/health tối đa 10 lần, cách 6 giây;
#   (vii) không đạt thì quay về tag cũ và trả lỗi; (viii) dọn image, chỉ giữ 3 bản deploy gần nhất.
# Biến tùy chọn: STATE_DIR (mặc định /var/lib/toeic), LOG_FILE (mặc định /var/log/toeic-deploy.log),
# HEALTH_TRIES (10), HEALTH_DELAY (6), KEEP_IMAGES (3), UP_TIMEOUT (giây, 240).
# Toàn bộ thân script nằm trong hàm main: bash đọc hết hàm trước khi chạy, nên việc git checkout
# đổi chính file này trong lúc quay lại bản cũ không làm script chạy sai.
set -euo pipefail

main() {
  local new_tag="${1:-}"
  if [[ ! "$new_tag" =~ ^[A-Za-z0-9._-]+$ ]]; then
    echo "Cách dùng: PREV_COMMIT=<commit> deploy/remote-deploy.sh <IMAGE_TAG>" >&2
    return 2
  fi

  cd "$(dirname "$0")/.."
  STATE_DIR="${STATE_DIR:-/var/lib/toeic}"
  LOG_FILE="${LOG_FILE:-/var/log/toeic-deploy.log}"
  HEALTH_TRIES="${HEALTH_TRIES:-10}"
  HEALTH_DELAY="${HEALTH_DELAY:-6}"
  KEEP_IMAGES="${KEEP_IMAGES:-3}"
  UP_TIMEOUT="${UP_TIMEOUT:-240}"
  ENV_FILE=.env.production
  mkdir -p "$STATE_DIR"

  # Ghi log ra file trên máy và ra stdout để SSM gửi về GitHub Actions
  exec > >(tee -a "$LOG_FILE") 2>&1

  # Không cho hai lần deploy chạy cùng lúc
  exec 9> "$STATE_DIR/deploy.lock"
  if ! flock -n 9; then
    log "Lỗi: đang có một lần deploy khác chạy"
    return 1
  fi

  # (i) Ghi lại phiên bản đang chạy để có thể quay lại
  local prev_tag prev_commit
  prev_tag="$(read_env IMAGE_TAG)"
  prev_commit="${PREV_COMMIT:-$(git rev-parse HEAD)}"
  log "Bắt đầu deploy $new_tag (commit $(git rev-parse --short HEAD)); đang chạy: ${prev_tag:-chưa có} (commit ${prev_commit:0:7})"
  if [[ -n "$prev_tag" ]]; then
    printf 'IMAGE_TAG=%s\nCOMMIT=%s\nSAVED_AT=%s\n' "$prev_tag" "$prev_commit" "$(date -Is)" > "$STATE_DIR/previous"
  fi

  if deploy_version "$new_tag"; then
    log "Deploy $new_tag thành công"
    echo "$(date -Is) OK $new_tag $(git rev-parse --short HEAD)" >> "$STATE_DIR/deploy-history.log"
    prune_images "$new_tag"
    return 0
  fi

  # (vii) Không đạt: in log để tìm nguyên nhân, rồi quay về bản cũ
  log "Deploy $new_tag thất bại. 50 dòng log cuối:"
  compose logs --tail 50 backend frontend || true
  echo "$(date -Is) FAIL $new_tag $(git rev-parse --short HEAD)" >> "$STATE_DIR/deploy-history.log"
  if [[ -z "$prev_tag" ]]; then
    log "Lỗi: đây là lần deploy đầu, không có bản cũ để quay lại"
    return 1
  fi
  log "Quay về $prev_tag (commit ${prev_commit:0:7})"
  git checkout --quiet --force "$prev_commit"
  if deploy_version "$prev_tag" rollback; then
    log "Đã quay về $prev_tag và ứng dụng hoạt động lại. Deploy $new_tag được tính là thất bại."
    echo "$(date -Is) ROLLBACK $prev_tag" >> "$STATE_DIR/deploy-history.log"
  else
    log "NGHIÊM TRỌNG: quay về $prev_tag cũng không đạt kiểm tra sức khỏe; cần xử lý tay (deploy/README.md)"
  fi
  return 1
}

log() { echo "== $(date '+%F %T') $*"; }
compose() { docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" "$@"; }

# Đọc một biến trong file môi trường (giá trị có thể nằm trong nháy đơn do fetch-env.sh ghi)
read_env() {
  [[ -f "$ENV_FILE" ]] || return 0
  sed -n "s/^$1='\{0,1\}\([^']*\)'\{0,1\}$/\1/p" "$ENV_FILE" | tail -1
}

# Các bước (ii)–(vi) cho một tag. Tham số thứ hai "rollback" chỉ để ghi log; trả 0 nếu ứng dụng khỏe
deploy_version() {
  local tag="$1" mode="${2:-deploy}" registry
  log "[$mode] (ii) đọc biến môi trường từ SSM với IMAGE_TAG=$tag"
  IMAGE_TAG="$tag" deploy/fetch-env.sh || return 1
  registry="$(read_env ECR_REGISTRY)"

  if [[ "$registry" == *.amazonaws.com ]]; then
    log "[$mode] (iii) đăng nhập $registry và kéo image"
    # Tên registry có dạng <account>.dkr.ecr.<region>.amazonaws.com
    local region="${registry#*.dkr.ecr.}"
    region="${region%%.amazonaws.com}"
    aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry" >/dev/null || return 1
    compose pull --quiet migrate backend frontend || return 1
  else
    # Chỉ dùng khi chạy thử với image build tại chỗ (ECR_REGISTRY=local)
    log "[$mode] (iii) ECR_REGISTRY=$registry không phải ECR: bỏ qua đăng nhập và kéo image"
  fi

  log "[$mode] (iv) chạy migration"
  compose run --rm migrate || return 1

  log "[$mode] (v) khởi động các service"
  # up -d chờ backend và frontend healthy theo depends_on; timeout để không treo khi container khởi động lại liên tục
  timeout "$UP_TIMEOUT" docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" up -d --no-build --remove-orphans \
    || log "[$mode] up -d báo lỗi hoặc quá thời gian; vẫn kiểm tra sức khỏe"

  log "[$mode] (vi) kiểm tra /api/health"
  health_check
}

# Gọi /api/health từ trong container frontend: đi qua Next.js, rewrite /api, backend và CSDL.
# Không phụ thuộc DNS hay chứng chỉ HTTPS; đường HTTPS đầy đủ do smoke test của workflow kiểm tra.
health_check() {
  local i
  for ((i = 1; i <= HEALTH_TRIES; i++)); do
    if compose exec -T frontend node -e "
      fetch('http://127.0.0.1:3002/api/health')
        .then(async (r) => process.exit(r.ok && (await r.text()).includes('\"database\":\"up\"') ? 0 : 1))
        .catch(() => process.exit(1))" 2>/dev/null; then
      log "health đạt ở lần $i"
      return 0
    fi
    log "health chưa đạt (lần $i/$HEALTH_TRIES)"
    (( i < HEALTH_TRIES )) && sleep "$HEALTH_DELAY"
  done
  return 1
}

# (viii) Mỗi repository chỉ giữ KEEP_IMAGES bản gần nhất: tag đang chạy và các tag deploy thành công
# (hoặc được quay về) gần đây nhất theo deploy-history.log. Thứ tự lấy theo lịch sử deploy trên máy,
# không theo thời điểm tạo image, vì image build lại từ cùng nội dung có thể mang thời điểm tạo cũ.
prune_images() {
  local current="$1" registry repo tag
  local -a keep=("$current")
  registry="$(read_env ECR_REGISTRY)"
  while read -r tag; do
    (( ${#keep[@]} >= KEEP_IMAGES )) && break
    [[ " ${keep[*]} " == *" $tag "* ]] || keep+=("$tag")
  done < <(tac "$STATE_DIR/deploy-history.log" | awk '$2 == "OK" || $2 == "ROLLBACK" { print $3 }')
  log "(viii) giữ các tag: ${keep[*]}"

  for repo in tp-backend tp-frontend; do
    while read -r tag; do
      [[ -z "$tag" || "$tag" == "<none>" || " ${keep[*]} " == *" $tag "* ]] && continue
      log "(viii) xóa image cũ $repo:$tag"
      docker rmi "$registry/$repo:$tag" >/dev/null || log "không xóa được $repo:$tag (còn container dùng?)"
    done < <(docker image ls "$registry/$repo" --format '{{.Tag}}')
  done
  docker image prune -f >/dev/null || true
}

main "$@"; exit $?
