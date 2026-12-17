#!/usr/bin/env bash
# ==============================================================================
# radio-backup-now.sh — Manual backup using Infisical secrets
#
# Start the same isolated service used by the timer and admin panel.
#
# USAGE:
#   sudo bash radio-backup-now.sh
# ==============================================================================

set -Eeuo pipefail
IFS=$'\n\t'

exec systemctl --no-ask-password start radio-backup.service
