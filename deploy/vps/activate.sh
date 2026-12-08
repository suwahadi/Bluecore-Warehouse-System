#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)
tag=${1:?Pakai: activate.sh <tag>}
previous=$(cat "$dir/.deployed" 2> /dev/null || true)

if ! docker image inspect "bluecore-app:$tag" "bluecore-tools:$tag" > /dev/null 2>&1; then
  echo "Image versi $tag tidak ada di VPS. Versi yang tersedia: docker image ls bluecore-app" >&2
  exit 1
fi

keep_newest_other() {
  local image=$1 kept=""
  for old in $(docker image ls "$image" --format '{{.Tag}}'); do
    if [ "$old" = "$tag" ]; then
      continue
    fi
    if [ -z "$kept" ]; then
      kept=$old
      continue
    fi
    docker image rm "$image:$old" > /dev/null 2>&1 || true
  done
}

if APP_TAG="$tag" "$dir/compose.sh" up -d --no-build --wait --wait-timeout 180 app caddy; then
  printf '%s\n' "$tag" > "$dir/.deployed"
  keep_newest_other bluecore-app
  keep_newest_other bluecore-tools
  echo "Versi $tag berjalan."
  exit 0
fi

if [ -n "$previous" ] && [ "$previous" != "$tag" ]; then
  APP_TAG="$previous" "$dir/compose.sh" up -d --no-build --wait --wait-timeout 180 app caddy || true
  echo "Versi $tag tidak sehat, kembali ke $previous." >&2
else
  echo "Versi $tag tidak sehat dan belum ada versi sebelumnya." >&2
fi
exit 1
