#!/usr/bin/env bash
set -euo pipefail

dir=$(cd "$(dirname "$0")" && pwd)

exec "$dir/compose.sh" run --rm tools tsx scripts/recordings-purge.ts
