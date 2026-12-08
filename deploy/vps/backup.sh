#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)
target=/var/backups/bluecore
file="$target/db-$(date +%Y%m%d-%H%M).sql.gz"

umask 077
install -d -m 700 "$target"
trap 'rm -f "$file.tmp"' EXIT

"$dir/db-root.sh" mysqldump --single-transaction --no-tablespaces --set-gtid-purged=OFF --routines --triggers bluecore_warehouse | gzip > "$file.tmp"
mv "$file.tmp" "$file"

ls -1t "$target"/db-*.sql.gz | tail -n +15 | xargs -r rm --
echo "Cadangan ditulis: $file"
