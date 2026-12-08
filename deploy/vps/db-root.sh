#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)
program=${1:?Pakai: db-root.sh mysql|mysqldump [argumen]}
shift

case "$program" in
  mysql | mysqldump) ;;
  *)
    echo "db-root.sh hanya menjalankan mysql atau mysqldump." >&2
    exit 1
    ;;
esac

exec "$dir/compose.sh" exec -T db sh -c 'umask 077; file=$(mktemp); printf "[client]\nuser=root\npassword=%s\n" "$MYSQL_ROOT_PASSWORD" > "$file"; program=$1; shift; "$program" --defaults-extra-file="$file" "$@"; status=$?; rm -f "$file"; exit $status' sh "$program" "$@"
