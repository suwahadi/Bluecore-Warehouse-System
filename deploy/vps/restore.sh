#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)
file=${1:?Pakai: restore.sh /var/backups/bluecore/db-<tanggal>.sql.gz}

if [ ! -f "$file" ]; then
  echo "File $file tidak ada." >&2
  exit 1
fi
gzip -t "$file"

"$dir/backup.sh"
"$dir/compose.sh" stop app
"$dir/db-root.sh" mysql -e 'DROP DATABASE IF EXISTS bluecore_warehouse'
"$dir/compose.sh" run --rm tools tsx scripts/db-setup.ts
gunzip -c "$file" | "$dir/db-root.sh" mysql bluecore_warehouse
"$dir/compose.sh" run --rm tools tsx scripts/migrate.ts
"$dir/activate.sh" "$(cat "$dir/.deployed")"
