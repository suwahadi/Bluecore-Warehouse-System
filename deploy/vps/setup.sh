#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)
storage=$(cd "$dir/../storage" && pwd)
public_ip=${1:?Pakai: setup.sh <ip-publik> <domain>}
public_domain=${2:?Pakai: setup.sh <ip-publik> <domain>}

if [ "$(id -u)" -ne 0 ]; then
  echo "Jalankan sebagai root." >&2
  exit 1
fi

for tool in docker git openssl ss; do
  if ! command -v "$tool" > /dev/null; then
    echo "$tool belum terpasang." >&2
    exit 1
  fi
done
docker compose version > /dev/null

if ss -ltnpH '( sport = :80 or sport = :443 )' | grep -v docker-proxy | grep -q .; then
  echo "Port 80 atau 443 sudah dipakai proses lain. Hentikan dulu proses itu." >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ufw > /dev/null
ufw allow 22/tcp > /dev/null
ufw allow 80/tcp > /dev/null
ufw allow 443/tcp > /dev/null
ufw allow 443/udp > /dev/null
ufw default deny incoming > /dev/null
ufw default allow outgoing > /dev/null
ufw --force enable > /dev/null

timedatectl set-timezone Asia/Jakarta

umask 077
if [ ! -f "$storage/.env.storage" ]; then
  printf 'GARAGE_RPC_SECRET=%s\nGARAGE_BUCKET=bluecore\nGARAGE_ACCESS_KEY_ID=\nGARAGE_SECRET_ACCESS_KEY=\n' "$(openssl rand -hex 32)" > "$storage/.env.storage"
  echo "Rahasia Garage dibuat di deploy/storage/.env.storage."
fi
if [ ! -f "$dir/.env" ]; then
  printf 'PUBLIC_IP=%s\nPUBLIC_DOMAIN=%s\nMYSQL_ROOT_PASSWORD=%s\nMYSQL_APP_PASSWORD=%s\n' "$public_ip" "$public_domain" "$(openssl rand -hex 32)" "$(openssl rand -hex 24)" > "$dir/.env"
  echo "Rahasia database dibuat di deploy/vps/.env."
elif ! grep -q '^PUBLIC_DOMAIN=' "$dir/.env"; then
  printf 'PUBLIC_DOMAIN=%s\n' "$public_domain" >> "$dir/.env"
  echo "PUBLIC_DOMAIN ditambahkan ke deploy/vps/.env."
fi

install -d -m 700 /var/backups/bluecore
install -m 644 "$dir"/systemd/*.service "$dir"/systemd/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now bluecore-backup.timer bluecore-purge.timer 2> /dev/null

echo "VPS siap. Lanjut: bash $dir/deploy.sh"
