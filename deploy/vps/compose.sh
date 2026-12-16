#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)

if [ -z "${APP_TAG:-}" ]; then
  APP_TAG=$(cat "$dir/.deployed" 2> /dev/null || echo latest)
fi
export APP_TAG

shopt -s nullglob
mkdir -p "$dir/sites"
CADDYFILE_SHA=$(cat "$dir/Caddyfile" "$dir"/sites/*.caddy | sha256sum | cut -c1-16)
export CADDYFILE_SHA

exec docker compose --project-directory "$dir" -f "$dir/compose.yml" --env-file "$dir/../storage/.env.storage" --env-file "$dir/.env" "$@"
