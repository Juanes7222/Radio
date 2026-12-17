#!/usr/bin/env bash

RED='\033[0;31m'; YELLOW='\033[1;33m'; GREEN='\033[0;32m'
CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

DEPLOY_DIR="/var/www/radio"
BACKEND_DIR="$DEPLOY_DIR/backend"
FRONTEND_DIR="$DEPLOY_DIR/apps/web"
SCRIPTS_DIR="$DEPLOY_DIR/scripts"
BACKEND_STATE_DIR="/var/lib/radio/backend"
BACKEND_STATE_READY="$BACKEND_STATE_DIR/.ready"
BACKEND_ENV_FILE="/etc/radio/backend.env"
BACKEND_SQLITE="$BACKEND_STATE_DIR/database/radio.sqlite"

NGINX_CONF="/etc/nginx/sites-available/radio"
NGINX_GLOBAL_CONF="/etc/nginx/conf.d/radio-global.conf"
NGINX_RADIO_DIR="/etc/nginx/radio"

BACKEND_SERVICE="radio-backend"
SERVICE_USER="${SERVICE_USER:-radio}"
BUILD_HOME="/var/lib/radio/build"

KOKORO_URL="${KOKORO_URL:-http://127.0.0.1:8880}"
KOKORO_HEALTH_URL="${KOKORO_URL}/health"
KOKORO_RETRIES=6
KOKORO_INTERVAL=5

_log() {
  local level="$1"; shift
  local msg="$*"
  local ts; ts="$(date '+%H:%M:%S')"
  [[ -n "${DEPLOY_LOG:-}" ]] && echo "[$ts][$level] $msg" >> "$DEPLOY_LOG"
  case $level in
    INFO)  echo -e "${GREEN}[${ts}]${NC} $msg" ;;
    WARN)  echo -e "${YELLOW}[${ts}] WARN${NC} $msg" ;;
    ERROR) echo -e "${RED}[${ts}] ERROR${NC} $msg" >&2 ;;
    STEP)  echo -e "\n${BOLD}${CYAN}══ $msg${NC}" ;;
  esac
}

info()  { _log INFO  "$@"; }
warn()  { _log WARN  "$@"; }
error() { _log ERROR "$@"; }
step()  { _log STEP  "$@"; }

require_root() {
  if [[ $EUID -ne 0 ]]; then
    echo -e "${RED}ERROR:${NC} This script must be run as root." >&2
    exit 1
  fi
}

acquire_deployment_lock() {
  exec 9>/run/lock/radio-deploy.lock
  if ! flock -n 9; then
    error "A deployment, backup or restore is already running."
    exit 1
  fi
}

as_builder() {
  (
    umask 0022
    runuser -u radio-deploy -- env -i XDG_CACHE_HOME="$BUILD_HOME/cache" PATH="$PATH" \
      CATALOG_PATH="${CATALOG_PATH:-}" "$@"
  )
}

as_backend() {
  (
    umask 0027
    runuser -u "$SERVICE_USER" -- env -i XDG_CACHE_HOME="$BACKEND_STATE_DIR/cache" PATH="$PATH" \
      DATABASE_URL="$DATABASE_URL" DOTENV_CONFIG_PATH="$DOTENV_CONFIG_PATH" \
      RADIO_BIBLE_XML_DIR="${RADIO_BIBLE_XML_DIR:-}" "$@"
  )
}

prepare_backend_data_permissions() {
  [[ -d "$BACKEND_STATE_DIR" ]] || return 0
  chown -hR "$SERVICE_USER:radio-data" "$BACKEND_STATE_DIR"
  find "$BACKEND_STATE_DIR" -type d -exec chmod 2750 {} +
  find "$BACKEND_STATE_DIR" -type f -exec chmod 640 {} +
}

backup_source_paths() {
  local legacy_dir="${BACKUP_BACKEND_DIR:-$BACKEND_DIR}"
  if [[ $(realpath -m -- "$legacy_dir") == "$(realpath -m -- "$BACKEND_DIR")" && -f "$BACKEND_STATE_READY" ]]; then
    DB_FILE="$BACKEND_SQLITE"
    RELEASES_DIR="$BACKEND_STATE_DIR/data/worker-releases"
    STORAGE_DIRS=("$BACKEND_STATE_DIR/storage")
  else
    DB_FILE="$legacy_dir/prisma/dev.db"
    RELEASES_DIR="$legacy_dir/data/worker-releases"
    STORAGE_DIRS=("$legacy_dir/storage" "$legacy_dir/backend/storage")
  fi
}

ensure_kokoro() {
  local healthy=false

  for i in $(seq 1 "$KOKORO_RETRIES"); do
    if curl -sf --max-time 3 "$KOKORO_HEALTH_URL" &>/dev/null; then
      info "Kokoro TTS is responding (attempt $i)."
      return 0
    fi
    info "Kokoro not responding — attempt $i/$KOKORO_RETRIES, waiting ${KOKORO_INTERVAL}s..."
    sleep "$KOKORO_INTERVAL"
  done

  warn "Kokoro TTS is not running. Attempting to start..."

  if systemctl list-unit-files | grep -q "^kokoro"; then
    info "Found kokoro systemd service. Starting..."
    systemctl start kokoro || true
    sleep 3
    for i in $(seq 1 "$KOKORO_RETRIES"); do
      if curl -sf --max-time 3 "$KOKORO_HEALTH_URL" &>/dev/null; then
        info "Kokoro systemd service started successfully."
        return 0
      fi
      sleep "$KOKORO_INTERVAL"
    done
    error "Kokoro systemd service failed to start."
    return 1
  fi

  if command -v docker &>/dev/null; then
    info "Attempting to start Kokoro via Docker..."
    if docker ps -a --format '{{.Names}}' | grep -q "^kokoro$"; then
      docker start kokoro || true
    else
      warn "No Kokoro container named 'kokoro' found. Please create it manually:"
      warn "  docker run -d --name kokoro -p 8880:8880 <kokoro-image>"
      warn "Skipping Kokoro auto-start. The backend will retry synthesis at runtime."
      return 0
    fi
    sleep 3
    for i in $(seq 1 "$KOKORO_RETRIES"); do
      if curl -sf --max-time 3 "$KOKORO_HEALTH_URL" &>/dev/null; then
        info "Kokoro Docker container started successfully."
        return 0
      fi
      sleep "$KOKORO_INTERVAL"
    done
    error "Kokoro Docker container failed to start."
    return 1
  fi

  warn "No Kokoro service or Docker detected. Skipping auto-start."
  warn "The backend will attempt to connect to Kokoro at runtime."
  return 0
}
