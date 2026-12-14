#!/usr/bin/env bash
# Chạy trên EC2 bằng root (qua SSH) để chuyển sang một phiên bản mới, sau khi workflow Deploy đã đẩy image lên GHCR:
#   sudo /opt/toeic/deploy/remote-deploy.sh <IMAGE_TAG>      # ví dụ v1.1, hoặc sha-<7 ký tự> khi workflow chạy tay
# Các bước:
#   (i) ghi lại tag và commit đang chạy để quay lại, đưa mã nguồn về đúng tag git (hoặc commit của sha-...);
#   (ii) ghi IMAGE_TAG vào .env.production; (iii) kéo image từ IMAGE_REGISTRY;
#   (iv) migrate; (v) up -d; (vi) kiểm tra /api/health tối đa 10 lần, cách 6 giây;
#   (vii) không đạt thì quay về tag cũ và trả lỗi; (viii) dọn image, chỉ giữ 3 bản deploy gần nhất.
# .env.production do người quản trị tạo một lần (docs/AWS_SETUP.md mục 8); script chỉ đổi dòng IMAGE_TAG.
# Biến tùy chọn: STATE_DIR (mặc định /var/lib/toeic), LOG_FILE (mặc định /var/log/toeic-deploy.log),
# HEALTH_TRIES (10), HEALTH_DELAY (6), KEEP_IMAGES (3), UP_TIMEOUT (giây, 240),
# PREV_COMMIT (commit để quay lại, mặc định commit đang checkout), SKIP_CHECKOUT=1 (giữ nguyên mã nguồn, dùng khi thử local).
# Toàn bộ thân script nằm trong hàm main: bash đọc hết hàm trước khi chạy, nên việc git checkout
# đổi chính file này trong lúc quay lại bản cũ không làm script chạy sai.
set -euo pipefail

main() {
  local new_tag="${1:-}"
  if [[ ! "$new_tag" =~ ^[A-Za-z0-9._-]+$ ]]; then
    echo "Cách dùng: sudo deploy/remote-deploy.sh <IMAGE_TAG>" >&2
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

  if [[ ! -f "$ENV_FILE" ]]; then
    echo "Lỗi: chưa có $(pwd)/$ENV_FILE; tạo theo deploy/.env.production.example (docs/AWS_SETUP.md mục 8)" >&2
    return 1
  fi

  # Ghi log ra file trên máy và ra màn hình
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
  checkout_version "$new_tag" || return 1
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

# Đọc một biến trong file môi trường (giá trị có thể nằm trong nháy đơn)
read_env() {
  [[ -f "$ENV_FILE" ]] || return 0
  sed -n "s/^$1='\{0,1\}\([^']*\)'\{0,1\}$/\1/p" "$ENV_FILE" | tail -1
}

# (i) Đưa mã nguồn về đúng phiên bản để compose file và script khớp với image:
# tag git cùng tên, hoặc commit của tag dạng sha-<7 ký tự> (workflow chạy tay từ nhánh)
checkout_version() {
  local tag="$1" ref
  [[ "${SKIP_CHECKOUT:-0}" == 1 ]] && { log "(i) SKIP_CHECKOUT=1: giữ mã nguồn ở commit $(git rev-parse --short HEAD)"; return 0; }
  git fetch --quiet --tags origin || { log "Lỗi: không fetch được từ origin"; return 1; }
  if [[ "$tag" =~ ^sha-([0-9a-f]{7,40})$ ]]; then ref="${BASH_REMATCH[1]}"; else ref="refs/tags/$tag"; fi
  if ! git rev-parse --quiet --verify "$ref^{commit}" >/dev/null; then
    log "Lỗi: không có tag hoặc commit $tag trên origin"
    return 1
  fi
  git checkout --quiet --force "$ref"
}

# (ii) Ghi IMAGE_TAG vào .env.production, giữ nguyên các dòng khác và quyền 600
set_image_tag() {
  local tag="$1" tmp
  tmp="$(mktemp "$ENV_FILE.XXXXXX")"
  grep -v '^IMAGE_TAG=' "$ENV_FILE" > "$tmp" || true
  echo "IMAGE_TAG=$tag" >> "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$ENV_FILE"
}

# Các bước (ii)–(vi) cho một tag. Tham số thứ hai "rollback" chỉ để ghi log; trả 0 nếu ứng dụng khỏe
deploy_version() {
  local tag="$1" mode="${2:-deploy}" registry
  log "[$mode] (ii) ghi IMAGE_TAG=$tag vào $ENV_FILE"
  set_image_tag "$tag"
  registry="$(read_env IMAGE_REGISTRY)"

  if [[ -z "$registry" ]]; then
    log "Lỗi: $ENV_FILE thiếu IMAGE_REGISTRY"
    return 1
  elif [[ "$registry" != local ]]; then
    log "[$mode] (iii) kéo image từ $registry"
    # Package trên ghcr.io phải ở chế độ public (docs/AWS_SETUP.md mục 9), nếu không sẽ báo "denied"
    compose pull --quiet migrate backend frontend || return 1
  else
    # Chỉ dùng khi chạy thử với image build tại chỗ (IMAGE_REGISTRY=local)
    log "[$mode] (iii) IMAGE_REGISTRY=local: dùng image build tại chỗ, bỏ qua bước kéo"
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
  registry="$(read_env IMAGE_REGISTRY)"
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
