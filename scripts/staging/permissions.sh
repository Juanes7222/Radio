#!/usr/bin/env bash
set -Eeuo pipefail
install -d -m 2750 -o radio -g radio-data /staging/{prisma,storage,data}
install -d -m 2750 -o radio-backup -g radio-backup-view /staging/{backups,control}
