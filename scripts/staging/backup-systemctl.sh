#!/bin/sh
set -eu
[ "$#" -eq 3 ] && [ "$1" = '--no-ask-password' ] && [ "$2" = start ] && [ "$3" = radio-backup.service ] || exit 1
exec node /app/scripts/staging/backup-control.ts request
