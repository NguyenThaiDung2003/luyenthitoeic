#!/usr/bin/env bash
# User data cho EC2 Ubuntu Server 26.04 LTS: cài Docker, compose plugin, AWS CLI v2, tạo swap, lấy mã nguồn.
# cloud-init chạy script này bằng root ở lần khởi động đầu. Chạy lại bằng tay cũng không hỏng gì:
#   sudo bash /opt/toeic/deploy/aws/user-data.sh
# Log ở /var/log/user-data.log. Hướng dẫn ở docs/AWS_SETUP.md mục 4.
set -euo pipefail
exec > >(tee -a /var/log/user-data.log) 2>&1
echo "== $(date -Is) bắt đầu user data"

REPO_URL="https://github.com/NguyenThaiDung2003/luyenthitoeic.git"
APP_DIR="/opt/toeic"
SWAP_FILE="/swapfile"
export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y ca-certificates curl git unzip

# Docker Engine và compose plugin từ kho chính thức của Docker (gói docker.io của Ubuntu thường cũ hơn)
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  # shellcheck disable=SC1091
  codename="$(. /etc/os-release && echo "$VERSION_CODENAME")"
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $codename stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

# Giới hạn kích thước log của container để log không làm đầy ổ đĩa (C5 sẽ đổi sang CloudWatch)
if [[ ! -f /etc/docker/daemon.json ]]; then
  cat > /etc/docker/daemon.json <<'JSON'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
JSON
  systemctl restart docker
fi

# AWS CLI v2 từ bộ cài chính thức (cần cho đăng nhập ECR và đọc SSM Parameter Store)
if ! command -v aws >/dev/null; then
  arch="$(uname -m)"   # x86_64 với t3, aarch64 với t4g
  tmp="$(mktemp -d)"
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-${arch}.zip" -o "$tmp/awscliv2.zip"
  unzip -q "$tmp/awscliv2.zip" -d "$tmp"
  "$tmp/aws/install"
  rm -rf "$tmp"
fi

# Swap 2 GB: máy 2 GB RAM, swap giúp không bị dừng tiến trình khi bộ nhớ tăng đột ngột lúc pull image hay migrate
if ! grep -qx "$SWAP_FILE" <<< "$(swapon --show=NAME --noheadings)"; then
  [[ -f "$SWAP_FILE" ]] || { fallocate -l 2G "$SWAP_FILE"; chmod 600 "$SWAP_FILE"; mkswap "$SWAP_FILE"; }
  swapon "$SWAP_FILE"
  grep -q "^$SWAP_FILE " /etc/fstab || echo "$SWAP_FILE none swap sw 0 0" >> /etc/fstab
fi

# Mã nguồn chỉ dùng để lấy docker-compose.prod.yml, Caddyfile và các script; image lấy từ ECR
if [[ ! -d "$APP_DIR/.git" ]]; then
  git clone --branch master "$REPO_URL" "$APP_DIR"
fi

# Dịch vụ SSM Agent có sẵn trong AMI Ubuntu (gói snap); bật lại cho chắc
systemctl enable --now snap.amazon-ssm-agent.amazon-ssm-agent.service || true

docker --version
docker compose version
aws --version
echo "== $(date -Is) xong user data"
