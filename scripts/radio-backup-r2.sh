#!/usr/bin/env bash

load_backup_r2() {
  local file=/etc/radio/backup-r2.env identity=/etc/radio/backup-infisical.env credentials key value
  if [[ -n ${CREDENTIALS_DIRECTORY:-} ]]; then
    file="$CREDENTIALS_DIRECTORY/radio-backup-r2.env"
    identity="$CREDENTIALS_DIRECTORY/radio-backup-infisical.env"
  fi
  unset R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET R2_ENDPOINT R2_PREFIX
  if [[ -s "$identity" ]]; then
    credentials=$(node "${BACKUP_R2_RESOLVER:-$BACKEND_DIR/dist/run-backup.js}" --r2-credentials "$identity") || return 1
  else
    [[ -s "$file" ]] || return 2
    credentials=$(cat -- "$file") || return 1
  fi
  while IFS='=' read -r key value || [[ -n "$key" ]]; do
    key=${key%$'\r'}
    case "$key" in
      ''|'#'*) continue ;;
      R2_ACCOUNT_ID|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|R2_BUCKET|R2_ENDPOINT|R2_PREFIX) ;;
      *) error "Unexpected setting in the dedicated R2 credential file."; return 1 ;;
    esac
    value=${value%$'\r'}
    if [[ -v "$key" || ! "$value" =~ ^[A-Za-z0-9._:/-]+$ ]]; then
      error "Invalid or duplicate setting in the dedicated R2 credential file: $key."
      return 1
    fi
    printf -v "$key" '%s' "$value"
  done <<< "$credentials"

  if [[ ! ${R2_ACCESS_KEY_ID:-} || ! ${R2_SECRET_ACCESS_KEY:-} ||
        ! ${R2_BUCKET:-} =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ||
        ( ! ${R2_ENDPOINT:-} && ! ${R2_ACCOUNT_ID:-} =~ ^[a-f0-9]{32}$ ) ]]; then
    error "Dedicated R2 credentials are incomplete."
    return 1
  fi
  if [[ -n ${BACKUP_R2_EXPECTED_ACCESS_KEY_ID:-} && "$R2_ACCESS_KEY_ID" != "$BACKUP_R2_EXPECTED_ACCESS_KEY_ID" ]]; then
    error "The resolved R2 access key is different from the credential under test."
    return 1
  fi
  R2_ENDPOINT=${R2_ENDPOINT:-https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com}
  R2_PREFIX=${BACKUP_R2_PREFIX:-${R2_PREFIX:-radio}}
  if [[ ! "$R2_ENDPOINT" =~ ^https?://[a-zA-Z0-9.-]+(:[0-9]+)?$ ||
        ! "$R2_PREFIX" =~ ^[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)*$ ]]; then
    error "Invalid R2 endpoint or object prefix."
    return 1
  fi
}

backup_r2_aws() (
  unset AWS_PROFILE AWS_DEFAULT_PROFILE AWS_SESSION_TOKEN AWS_SECURITY_TOKEN
  export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
  export AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null AWS_EC2_METADATA_DISABLED=true
  export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
  exec aws --endpoint-url "$R2_ENDPOINT" --region auto "$@"
)
