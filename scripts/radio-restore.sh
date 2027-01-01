#!/usr/bin/env bash
# ==============================================================================
# radio-restore.sh — Restore a backup created by radio-backup.sh
#
# Downloads the bundle (local disk or R2), verifies its sha256 and the SQLite
# integrity, keeps a safety copy of the current state, swaps the database and
# media back in, and restarts the backend with a health check.
#
# USAGE:
#   sudo bash radio-restore.sh [--from=auto|local|r2] [--date=YYYYMMDD[-HHMMSS]] [--yes]
#   bash radio-restore.sh --from=r2 --date=YYYYMMDD-HHMMSS --into=/empty/directory
#
# EXAMPLES:
#   sudo bash radio-restore.sh                        # latest available backup
#   sudo bash radio-restore.sh --from=r2              # latest bundle stored in R2
#   sudo bash radio-restore.sh --date=20260911        # latest bundle of that day
# ==============================================================================

set -Eeuo pipefail
IFS=$'\n\t'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$SCRIPT_DIR/lib.sh"
source "$SCRIPT_DIR/radio-backup-r2.sh"

ENV_FILE="${BACKUP_ENV_FILE:-/etc/radio/backup.env}"
if [[ -f "$ENV_FILE" ]]; then
  # Explicit runtime settings take precedence over the configuration file.
  _fallback_keys=(
    BACKUP_DIR BACKUP_BACKEND_DIR HEALTH_URL
  )
  declare -A _env_snapshot=()
  for _k in "${_fallback_keys[@]}"; do
    if [[ -n "${!_k:-}" ]]; then
      _env_snapshot["$_k"]="${!_k}"
    fi
  done
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
  if ((${#_env_snapshot[@]} > 0)); then
    for _k in "${!_env_snapshot[@]}"; do
      printf -v "$_k" '%s' "${_env_snapshot[$_k]}"
      export "$_k"
    done
  fi
  unset _k _fallback_keys _env_snapshot
fi

BACKUP_DIR="${BACKUP_DIR:-/var/backups/radio}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/health}"

FROM="auto"
DATE_FILTER=""
RESTORE_DIR=""
ASSUME_YES="false"

usage() {
  grep '^#' "$0" | grep -v '#!/' | sed 's/^# \{0,2\}//'
  exit 0
}

for arg in "$@"; do
  case "$arg" in
    --from=*)     FROM="${arg#*=}" ;;
    --date=*)     DATE_FILTER="${arg#*=}" ;;
    --into=*)     RESTORE_DIR="${arg#*=}" ;;
    --yes)        ASSUME_YES="true" ;;
    -h|--help)    usage ;;
    *) echo "Unknown option: $arg"; exit 1 ;;
  esac
done

case "$FROM" in
  auto|local|r2) ;;
  *) echo "Invalid --from: $FROM (auto|local|r2)"; exit 1 ;;
esac

if [[ -n "$DATE_FILTER" && ! "$DATE_FILTER" =~ ^[0-9]{8}(-[0-9]{6})?$ ]]; then
  error "Invalid backup date."
  exit 1
fi
if [[ -n "$RESTORE_DIR" ]]; then
  if [[ "$FROM" != r2 || ! "$RESTORE_DIR" = /* || -L "$RESTORE_DIR" || ! -d "$RESTORE_DIR" || -n "$(ls -A -- "$RESTORE_DIR")" ]]; then
    error "Isolated restore requires R2 and an empty destination directory."
    exit 1
  fi
  umask 0077
else
  require_root
  command -v flock >/dev/null || { error "flock not found"; exit 1; }
  acquire_deployment_lock
  backup_source_paths
  mkdir -p "$BACKUP_DIR"
fi
command -v sqlite3 >/dev/null || { error "sqlite3 not found"; exit 1; }

WORK="$(mktemp -d)"
REPLACEMENT_DB=""
RESTART_PREVIOUS=false
cleanup() {
  local status=$?
  trap - EXIT
  trap '' INT TERM
  if [[ "$RESTART_PREVIOUS" == "true" ]]; then
    systemctl start "$BACKEND_SERVICE" || error "Could not restart the original backend."
  fi
  [[ -z "$REPLACEMENT_DB" ]] || rm -f -- "$REPLACEMENT_DB"
  rm -rf -- "$WORK"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

pick_local() {
  local pattern="radio-"
  [[ -n "$DATE_FILTER" ]] && pattern="radio-$DATE_FILTER"
  local candidate=""
  for dir in "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly"; do
    [[ -d "$dir" ]] || continue
    shopt -s nullglob
    for f in "$dir"/${pattern}*.tar.gz; do
      [[ "$f" -nt "$candidate" || -z "$candidate" ]] && candidate="$f"
    done
    shopt -u nullglob
  done
  echo "$candidate"
}

pick_r2() {
  local pattern="radio-"
  [[ -n "$DATE_FILTER" ]] && pattern="radio-$DATE_FILTER"
  local latest="" scope key keys
  for scope in daily weekly; do
    keys=$(backup_r2_aws s3api list-objects-v2 --bucket "$R2_BUCKET" \
      --prefix "$R2_PREFIX/$scope/$pattern" --query 'Contents[].Key' --output text \
      | tr '\t' '\n') || return 1
    while IFS= read -r key; do
      key="${key##*/}"
      if [[ "$key" =~ ^radio-[0-9]{8}-[0-9]{6}\.tar\.gz$ && "$key" > "${latest##*/}" ]]; then
        latest="$R2_PREFIX/$scope/$key"
      fi
    done <<< "$keys"
  done
  echo "$latest"
}

ARCHIVE_PATH=""
if [[ "$FROM" == "local" || "$FROM" == "auto" ]]; then
  ARCHIVE_PATH="$(pick_local)"
fi
if [[ -z "$ARCHIVE_PATH" && "$FROM" != "local" ]]; then
  command -v aws >/dev/null || { error "aws CLI not found."; exit 1; }
  load_backup_r2 || { error "A valid dedicated R2 credential is required."; exit 1; }
  R2_KEY="$(pick_r2)"
  [[ -n "$R2_KEY" ]] || { echo "No backup found (local or R2)."; exit 1; }
  echo "Downloading s3://${R2_BUCKET}/${R2_KEY} ..."
  backup_r2_aws s3 cp \
    "s3://${R2_BUCKET}/${R2_KEY}" "$WORK/bundle.tar.gz" --only-show-errors
  backup_r2_aws s3 cp \
    "s3://${R2_BUCKET}/${R2_KEY}.sha256" "$WORK/bundle.tar.gz.sha256" --only-show-errors
  ARCHIVE_PATH="$WORK/bundle.tar.gz"
fi
[[ -n "$ARCHIVE_PATH" && -f "$ARCHIVE_PATH" ]] || { echo "No backup found locally."; exit 1; }

echo "Bundle: $ARCHIVE_PATH"
SHA_FILE="$ARCHIVE_PATH.sha256"
if [[ -f "$SHA_FILE" ]]; then
  expected_checksum=$(cat "$SHA_FILE")
  checksum=$(sha256sum "$ARCHIVE_PATH")
  [[ "$expected_checksum" =~ ^[a-f0-9]{64}$ && "${checksum%% *}" == "$expected_checksum" ]] \
    || { echo "sha256 mismatch — refusing to restore."; exit 1; }
  echo "sha256 OK"
else
  echo "WARN: no .sha256 sidecar for this bundle, skipping hash check"
fi

mkdir "$WORK/payload"
tar_options=()
if [[ -n "$RESTORE_DIR" ]]; then
  tar_options=(--no-same-owner --no-same-permissions)
fi
tar "${tar_options[@]}" -xzf "$ARCHIVE_PATH" -C "$WORK/payload"
[[ -f "$WORK/payload/dev.db" && ! -L "$WORK/payload/dev.db" ]] || { echo "Bundle has no dev.db — refusing to restore."; exit 1; }
[[ "$(sqlite3 -readonly "$WORK/payload/dev.db" 'PRAGMA integrity_check;')" == "ok" ]] \
  || { echo "integrity_check failed on the bundle — refusing to restore."; exit 1; }
echo "SQLite integrity OK"
if [[ -n "$RESTORE_DIR" ]]; then
  cp -a -- "$WORK/payload/." "$RESTORE_DIR/"
  echo "Restore complete in the isolated directory."
  exit 0
fi
[[ -f "$WORK/payload/manifest.txt" ]] && cat "$WORK/payload/manifest.txt"

if [[ "$ASSUME_YES" != "true" ]]; then
  echo
  echo "This replaces $DB_FILE and merges the bundled media/releases."
  read -r -p "Type RESTORE to continue: " confirm
  [[ "$confirm" == "RESTORE" ]] || { echo "Aborted."; exit 1; }
fi

# Reconcile against the latest stopped database before making a backup live.
# A restored snapshot must not revive submissions or installation data removed
# after the snapshot, or re-enable a preference that was since revoked.
reconcile_privacy() {
  local current_db=$1
  local restored_db=$2
  local current_sql_path
  current_sql_path=${current_db//\'/\'\'}
  local table
  {
    printf 'PRAGMA foreign_keys = ON;\nATTACH DATABASE '\''%s'\'' AS current;\nBEGIN IMMEDIATE;\n' "$current_sql_path"
    for table in prayer_requests feedback_messages device_activity app_errors app_error_reports devices; do
      if [[ "$(sqlite3 -readonly "$current_db" "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='$table';")" == "1" &&
            "$(sqlite3 -readonly "$restored_db" "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='$table';")" == "1" ]]; then
        printf 'DELETE FROM main.%s AS restored WHERE NOT EXISTS (SELECT 1 FROM current.%s AS live WHERE live.id = restored.id);\n' "$table" "$table"
        if [[ "$table" == "app_errors" ]]; then
          printf 'UPDATE main.app_errors AS restored SET device_id = live.device_id FROM current.app_errors AS live WHERE live.id = restored.id;\n'
        fi
      fi
    done
    if [[ "$(sqlite3 -readonly "$current_db" "SELECT count(*) FROM pragma_table_info('app_notices') WHERE name='audience_device_ids';")" == "1" &&
          "$(sqlite3 -readonly "$restored_db" "SELECT count(*) FROM pragma_table_info('app_notices') WHERE name='audience_device_ids';")" == "1" ]]; then
      cat <<'SQL'
UPDATE main.app_notices AS restored
SET audience_device_ids = (
  SELECT json_group_array(recipient.value)
  FROM json_each(restored.audience_device_ids) AS recipient
  WHERE EXISTS (SELECT 1 FROM current.devices WHERE deviceId = recipient.value)
)
WHERE restored.audience = 'devices' AND json_valid(restored.audience_device_ids);
SQL
    fi
    if [[ "$(sqlite3 -readonly "$current_db" "SELECT count(*) FROM pragma_table_info('devices') WHERE name='push_consent_at';")" == "1" &&
          "$(sqlite3 -readonly "$restored_db" "SELECT count(*) FROM pragma_table_info('devices') WHERE name='push_consent_at';")" == "1" ]]; then
      cat <<'SQL'
UPDATE main.devices AS restored
SET fcmToken = live.fcmToken,
    push_consent_at = live.push_consent_at,
    push_consent_version = live.push_consent_version,
    diagnostics_consent_at = live.diagnostics_consent_at,
    diagnostics_consent_version = live.diagnostics_consent_version,
    subscriptions = live.subscriptions,
    local_reminders_enabled = live.local_reminders_enabled,
    zoneId = live.zoneId,
    zone_source = live.zone_source,
    zone_assigned_at = live.zone_assigned_at,
    zone_region = live.zone_region,
    zone_country = live.zone_country,
    last_ip = live.last_ip,
    last_ip_at = live.last_ip_at
FROM current.devices AS live WHERE live.id = restored.id;
SQL
    fi
    printf 'COMMIT;\n'
  } | sqlite3 -batch -bail "$restored_db"
}

REPLACEMENT_DB="$(mktemp "$(dirname "$DB_FILE")/.restore.XXXXXX")"
cat "$WORK/payload/dev.db" > "$REPLACEMENT_DB"

MANAGED_BY_SYSTEMD=false
if command -v systemctl >/dev/null \
  && systemctl list-unit-files "$BACKEND_SERVICE.service" --no-legend | grep -q "^$BACKEND_SERVICE\.service"; then
  MANAGED_BY_SYSTEMD=true
  if systemctl is-active --quiet "$BACKEND_SERVICE"; then
    RESTART_PREVIOUS=true
  fi
  echo "Stopping radio-backend..."
  systemctl stop "$BACKEND_SERVICE"
fi

SAFETY="$(mktemp -d "$BACKUP_DIR/pre-restore-$(date +%Y%m%d-%H%M%S).XXXXXX")"
if [[ -f "$DB_FILE" ]]; then
  # Include committed WAL frames even if the previous process did not checkpoint.
  sqlite3 "$DB_FILE" ".backup '$SAFETY/dev.db'"
  [[ "$(sqlite3 "$SAFETY/dev.db" 'PRAGMA integrity_check;')" == "ok" ]] \
    || { error "Integrity check failed on the pre-restore snapshot."; exit 1; }
  reconcile_privacy "$SAFETY/dev.db" "$REPLACEMENT_DB"
  [[ "$(sqlite3 "$DB_FILE" 'PRAGMA wal_checkpoint(TRUNCATE);')" == '0|'* ]] \
    || { error "Could not checkpoint the current database. Stop all SQLite writers before restoring."; exit 1; }
  chmod --reference="$DB_FILE" "$REPLACEMENT_DB"
  chown --reference="$DB_FILE" "$REPLACEMENT_DB"
fi
[[ -d "$RELEASES_DIR" ]] && cp -a "$RELEASES_DIR" "$SAFETY/worker-releases"
for sub in notice-images notice-videos; do
  for base in "${STORAGE_DIRS[@]}"; do
    [[ -d "$base/$sub" ]] && cp -a "$base/$sub" "$SAFETY/$sub"
  done
done
echo "Safety copy: $SAFETY"

# Remove the checkpointed sidecars before replacing the file they belonged to.
trap '' INT TERM
rm -f "$DB_FILE-shm" "$DB_FILE-wal"
mv -f -- "$REPLACEMENT_DB" "$DB_FILE"
RESTART_PREVIOUS=false
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ -d "$WORK/payload/worker-releases" ]]; then
  mkdir -p "$RELEASES_DIR"
  cp -a "$WORK/payload/worker-releases/." "$RELEASES_DIR/"
fi

if [[ -d "$WORK/payload/storage" ]]; then
  for sub in notice-images notice-videos; do
    if [[ -d "$WORK/payload/storage/$sub" ]]; then
      for base in "${STORAGE_DIRS[@]}"; do
        if [[ -d "$base" || "$base" == "${STORAGE_DIRS[0]}" ]]; then
          mkdir -p "$base/$sub"
          cp -a "$WORK/payload/storage/$sub/." "$base/$sub/"
          break
        fi
      done
    fi
  done
fi

if [[ "$DB_FILE" == "$BACKEND_SQLITE" ]]; then
  prepare_backend_data_permissions
fi
if [[ "$MANAGED_BY_SYSTEMD" == "true" ]]; then
  echo "Starting radio-backend..."
  systemctl start "$BACKEND_SERVICE"
  for i in $(seq 1 15); do
    if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null; then
      echo "Health check OK (attempt $i)."
      break
    fi
    [[ "$i" == "15" ]] && { echo "Restore applied but health check failed — check journalctl."; exit 1; }
    sleep 5
  done
else
  echo "WARN: radio-backend is not managed by systemd here — start it manually."
fi

echo
echo "Restore complete from $(basename "$ARCHIVE_PATH"). Safety copy: $SAFETY"
