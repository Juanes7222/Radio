#!/usr/bin/env bash
set -Eeuo pipefail
install -d -m 2750 -o radio -g radio-data /staging/{prisma,storage,data}
install -d -m 2750 -o radio-backup -g radio-backup-view /staging/{backups,control}
if [[ "${1:-}" == --load-credentials || "${1:-}" == --load-infisical ]]; then
  target=radio-backup-r2.env
  if [[ "$1" == --load-infisical ]]; then
    target=radio-backup-infisical.env
  fi
  install -d -m 700 -o radio-backup -g radio-backup-view /run/staging-credentials
  credential=$(mktemp /run/staging-credentials/.r2.XXXXXXXX)
  trap 'rm -f -- "$credential"' EXIT
  cat > "$credential"
  chown radio-backup:radio-backup-view "$credential"
  mv -Tf -- "$credential" "/run/staging-credentials/$target"
fi
