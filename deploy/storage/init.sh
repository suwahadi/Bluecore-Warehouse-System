#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1

set -a
source ./.env.storage
set +a

: "${GARAGE_BUCKET:?Isi GARAGE_BUCKET di deploy/storage/.env.storage}"

key_name=bluecore-app

garage() {
  docker compose -f compose.yml --env-file .env.storage exec -T -e RUST_LOG=warn garage /garage "$@"
}

for attempt in $(seq 1 30); do
  if garage status > /dev/null 2>&1; then
    break
  fi
  if [ "$attempt" -eq 30 ]; then
    echo "Garage belum menjawab. Jalankan docker compose up -d lebih dulu." >&2
    exit 1
  fi
  sleep 1
done

if ! garage bucket info "$GARAGE_BUCKET" > /dev/null 2>&1; then
  garage bucket create "$GARAGE_BUCKET" > /dev/null
  echo "Bucket $GARAGE_BUCKET dibuat."
fi

if ! garage key info "$key_name" > /dev/null 2>&1; then
  garage key create "$key_name" > /dev/null
  echo "Kunci aplikasi $key_name dibuat oleh Garage."
fi

key_id=$(garage key info --key-id "$key_name" | tr -d '\r\n')
secret_key=$(garage key info --secret-key "$key_name" | tr -d '\r\n')

if [ "$key_id" != "${GARAGE_ACCESS_KEY_ID:-}" ] || [ "$secret_key" != "${GARAGE_SECRET_ACCESS_KEY:-}" ]; then
  umask 077
  grep -vE '^(GARAGE_ACCESS_KEY_ID|GARAGE_SECRET_ACCESS_KEY)=' .env.storage > .env.storage.baru || true
  printf 'GARAGE_ACCESS_KEY_ID=%s\nGARAGE_SECRET_ACCESS_KEY=%s\n' "$key_id" "$secret_key" >> .env.storage.baru
  mv .env.storage.baru .env.storage
  echo "ID dan secret kunci aplikasi ditulis ke deploy/storage/.env.storage."
fi

garage bucket allow --read --write "$GARAGE_BUCKET" --key "$key_id" > /dev/null
garage bucket deny --owner "$GARAGE_BUCKET" --key "$key_id" > /dev/null
garage key deny --create-bucket "$key_id" > /dev/null

echo "Garage siap: bucket $GARAGE_BUCKET, kunci aplikasi $key_name hanya baca dan tulis."
