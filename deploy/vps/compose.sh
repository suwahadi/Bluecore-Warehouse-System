#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)

if [ -z "${APP_TAG:-}" ]; then
  APP_TAG=$(cat "$dir/.deployed" 2> /dev/null || echo latest)
fi
export APP_TAG

exec docker compose --project-directory "$dir" -f "$dir/compose.yml" --env-file "$dir/../storage/.env.storage" --env-file "$dir/.env" "$@"
