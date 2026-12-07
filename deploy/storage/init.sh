#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
export MSYS_NO_PATHCONV=1

set -a
source ./.env.storage
set +a

: "${GARAGE_BUCKET:?Isi GARAGE_BUCKET di deploy/storage/.env.storage}"
: "${GARAGE_ACCESS_KEY_ID:?Isi GARAGE_ACCESS_KEY_ID di deploy/storage/.env.storage}"
: "${GARAGE_SECRET_ACCESS_KEY:?Isi GARAGE_SECRET_ACCESS_KEY di deploy/storage/.env.storage}"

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

if ! garage key info "$GARAGE_ACCESS_KEY_ID" > /dev/null 2>&1; then
  garage key import --yes -n bluecore-app "$GARAGE_ACCESS_KEY_ID" "$GARAGE_SECRET_ACCESS_KEY" > /dev/null
  echo "Kunci aplikasi diimpor."
fi

garage bucket allow --read --write "$GARAGE_BUCKET" --key "$GARAGE_ACCESS_KEY_ID" > /dev/null
garage bucket deny --owner "$GARAGE_BUCKET" --key "$GARAGE_ACCESS_KEY_ID" > /dev/null
garage key deny --create-bucket "$GARAGE_ACCESS_KEY_ID" > /dev/null

echo "Garage siap: bucket $GARAGE_BUCKET, kunci aplikasi hanya baca dan tulis."
