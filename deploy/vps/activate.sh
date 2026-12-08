#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)
tag=${1:?Pakai: activate.sh <tag>}
previous=$(cat "$dir/.deployed" 2> /dev/null || true)

if APP_TAG="$tag" "$dir/compose.sh" up -d --wait --wait-timeout 180 app caddy; then
  printf '%s\n' "$tag" > "$dir/.deployed"
  for image in bluecore-app bluecore-tools; do
    for old in $(docker image ls "$image" --format '{{.Tag}}'); do
      if [ "$old" != "$tag" ] && [ "$old" != "$previous" ]; then
        docker image rm "$image:$old" > /dev/null 2>&1 || true
      fi
    done
  done
  echo "Versi $tag berjalan."
  exit 0
fi

if [ -n "$previous" ] && [ "$previous" != "$tag" ]; then
  APP_TAG="$previous" "$dir/compose.sh" up -d --wait --wait-timeout 180 app caddy || true
  echo "Versi $tag tidak sehat, kembali ke $previous." >&2
else
  echo "Versi $tag tidak sehat dan belum ada versi sebelumnya." >&2
fi
exit 1
