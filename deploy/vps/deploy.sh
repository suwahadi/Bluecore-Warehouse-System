#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$dir/../.." && pwd)
storage="$root/deploy/storage"

git -C "$root" pull --ff-only

docker compose -f "$storage/compose.yml" --env-file "$storage/.env.storage" up -d --wait
bash "$storage/init.sh"

APP_TAG=$(git -C "$root" rev-parse --short=12 HEAD)
export APP_TAG

"$dir/compose.sh" build app tools
"$dir/compose.sh" up -d --wait db
"$dir/compose.sh" run --rm tools tsx scripts/db-setup.ts
"$dir/backup.sh"
"$dir/compose.sh" run --rm tools tsx scripts/migrate.ts
"$dir/activate.sh" "$APP_TAG"
