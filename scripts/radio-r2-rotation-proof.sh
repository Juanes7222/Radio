#!/usr/bin/env bash
set -Eeuo pipefail

readonly app=/var/www/radio
readonly bucket=radio-backups-production
readonly account=13c3086f46519303b548e9414251e058
readonly credential=radio-backup-infisical.env
readonly encrypted=/etc/credstore.encrypted/radio-backup-infisical.cred
readonly unit=radio-backup.service
readonly state=/run/radio-r2-production-rotation
readonly dropin=/run/systemd/system/radio-backup.service.d/95-radio-r2-rotation.conf
readonly backup_log=/var/log/radio-backup.log

fail() { printf '%s\n' "$*" >&2; exit 1; }

usage() {
  printf '%s\n' 'Usage: radio-r2-rotation-proof check ACCESS_KEY_ID | arm ACCESS_KEY_ID | verify ROTATION_ID YYYYMMDD-HHMMSS | clear ROTATION_ID'
}

if [[ "${1:-}" == --help ]]; then usage; exit 0; fi
[[ "$EUID" == 0 ]] || fail 'Run this proof as root.'
umask 077
exec 8>/run/lock/radio-r2-production-rotation.lock
if [[ "${1:-}" == clear ]]; then
  flock -w 180 8 || fail 'Timed out waiting to clear the proof.'
else
  flock -n 8 || fail 'A production rotation proof is already running.'
fi

credential_run() {
  local access_key="$1" prefix="$2"
  shift 2
  systemd-run --quiet --wait --pipe --collect \
    --property=RuntimeMaxSec=120s \
    "--property=LoadCredentialEncrypted=$credential:$encrypted" \
    "--setenv=BACKUP_R2_EXPECTED_ACCESS_KEY_ID=$access_key" \
    "--setenv=BACKUP_R2_PREFIX=$prefix" \
    --setenv=BACKUP_ENV_FILE=/etc/radio/backup-production.conf "$@"
}

check_identity() {
  test -s "$encrypted"
  credential_run "$1" radio /bin/bash -euc '
    source /var/www/radio/scripts/lib.sh
    source /var/www/radio/scripts/radio-backup-r2.sh
    load_backup_r2
    [[ "$R2_ACCOUNT_ID" == "$1" && "$R2_BUCKET" == "$2" ]]
    backup_r2_aws s3api list-objects-v2 --bucket "$R2_BUCKET" --max-keys 1 >/dev/null
  ' radio-r2-rotation "$account" "$bucket"
}

clear_proof() {
  local rotation="$1"
  [[ -f "$state" ]] || return 0
  read -r active_rotation _ < "$state"
  [[ "$active_rotation" == "$rotation" ]] || fail 'The rotation ID does not match the active proof.'
  rm -f -- "$dropin"
  systemctl daemon-reload
  rm -- "$state"
}

case "${1:-}" in
  check)
    [[ "$#" == 2 && "$2" =~ ^[0-9a-f]{32}$ ]] || fail 'A valid R2 access key ID is required.'
    check_identity "$2"
    printf '%s\n' 'active_key_verified'
    ;;
  arm)
    [[ "$#" == 2 && "$2" =~ ^[0-9a-f]{32}$ ]] || fail 'A valid R2 access key ID is required.'
    [[ ! -e "$state" && ! -e "$dropin" ]] || fail 'A previous proof still needs cleanup.'
    [[ $(systemctl show "$unit" -p ActiveState --value) == inactive ]] || fail 'Wait for the backup service to be idle.'
    check_identity "$2"
    rotation="$(cat /proc/sys/kernel/random/uuid)"
    prefix="radio/rotation/$rotation"
    install -d -m 755 "$(dirname -- "$dropin")"
    printf '%s %s\n' "$rotation" "$2" > "$state"
    trap 'clear_proof "$rotation"' ERR
    systemd-run --quiet --on-active=20min --unit="radio-r2-proof-expiry-$rotation" \
      /bin/bash "$(readlink -e -- "$0")" clear "$rotation"
    printf '[Service]\nEnvironment=BACKUP_R2_EXPECTED_ACCESS_KEY_ID=%s\nEnvironment=BACKUP_R2_PREFIX=%s\n' "$2" "$prefix" > "$dropin"
    systemctl daemon-reload
    trap - ERR
    printf 'rotation_id=%s\nproof_prefix=%s\n' "$rotation" "$prefix"
    ;;
  verify)
    [[ "$#" == 3 && "$2" =~ ^[0-9a-f-]{36}$ && "$3" =~ ^[0-9]{8}-[0-9]{6}$ ]] || fail 'Provide the rotation ID and the exact archive timestamp reported by the panel.'
    [[ -f "$state" && -f "$dropin" ]] || fail 'No live candidate proof exists.'
    read -r rotation access_key < "$state"
    [[ "$rotation" == "$2" && "$access_key" =~ ^[0-9a-f]{32}$ ]] || fail 'The rotation ID does not match the active proof.'
    prefix="radio/rotation/$rotation"
    archive="radio-$3.tar.gz"
    grep -Fqx "Environment=BACKUP_R2_EXPECTED_ACCESS_KEY_ID=$access_key" "$dropin"
    grep -Fqx "Environment=BACKUP_R2_PREFIX=$prefix" "$dropin"
    [[ $(systemctl show "$unit" -p ActiveState --value) == inactive && $(systemctl show "$unit" -p Result --value) == success ]] || fail 'The backup service has not finished successfully.'
    grep -Fq "R2 upload verified: s3://$bucket/$prefix/daily/$archive" "$backup_log" || fail 'No verified upload matches this proof and archive.'
    sqlite=/var/lib/radio/backend/database/radio.sqlite
    before="$(stat -c '%d:%i' -- "$sqlite")"
    scratch="$(mktemp -d /var/tmp/radio-r2-rotation-proof.XXXXXXXX)"
    trap 'rm -rf -- "$scratch"' EXIT
    output="$(credential_run "$access_key" "$prefix" /bin/bash "$app/scripts/radio-restore.sh" --from=r2 "--date=$3" "--into=$scratch")"
    grep -Fxq 'sha256 OK' <<< "$output" || fail 'The isolated restore did not validate a SHA-256 sidecar.'
    grep -Fxq 'SQLite integrity OK' <<< "$output"
    [[ $(sqlite3 -readonly "$scratch/dev.db" 'PRAGMA integrity_check;') == ok ]]
    [[ $(stat -c '%d:%i' -- "$sqlite") == "$before" ]]
    curl -fsS --max-time 8 -o /dev/null http://127.0.0.1:3000/health
    clear_proof "$rotation"
    printf 'verified_rotation=%s\nverified_archive=%s\n' "$rotation" "$archive"
    ;;
  clear)
    [[ "$#" == 2 && "$2" =~ ^[0-9a-f-]{36}$ ]] || fail 'A valid rotation ID is required.'
    clear_proof "$2"
    ;;
  *)
    usage >&2
    exit 1
    ;;
esac
