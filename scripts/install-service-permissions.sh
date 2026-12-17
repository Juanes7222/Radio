#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib.sh"
require_root

if [[ "$SERVICE_USER" == root || ! "$SERVICE_USER" =~ ^[a-z_][a-z0-9_-]*$ || "$SERVICE_USER" == radio-backup || "$SERVICE_USER" == radio-deploy ]]; then
  error "Choose a dedicated unprivileged backend user."
  exit 1
fi

for group in "$SERVICE_USER" radio-data radio-backup-view radio-deploy; do
  getent group "$group" >/dev/null || groupadd --system "$group"
done
id "$SERVICE_USER" >/dev/null 2>&1 || useradd --system -g "$SERVICE_USER" -M -s /usr/sbin/nologin "$SERVICE_USER"
id radio-deploy >/dev/null 2>&1 || useradd --system -g radio-deploy -d /var/lib/radio/build -M -s /usr/sbin/nologin radio-deploy
id radio-backup >/dev/null 2>&1 || useradd --system -g radio-backup-view -M -s /usr/sbin/nologin radio-backup
for account in "$SERVICE_USER" radio-deploy radio-backup; do
  if [[ $(id -u "$account") == 0 ]]; then
    error "Radio service accounts must have nonzero user IDs."
    exit 1
  fi
done
install -d -o radio-deploy -g radio-deploy -m 750 /var/lib/radio/build

if [[ "${1:-}" == --prepare-build ]]; then
  exit 0
fi

command -v setfacl >/dev/null || { error "Install the acl package first."; exit 1; }
[[ -x /usr/lib/polkit-1/polkitd || -x /usr/libexec/polkitd ]] || { error "Install the polkitd package first."; exit 1; }
[[ -x /usr/bin/pm2 ]] || { error "Install PM2 at the path used by radio-backend.service (/usr/bin/pm2)."; exit 1; }
acquire_deployment_lock

backend_was_running=false
if systemctl is-active --quiet "$BACKEND_SERVICE"; then
  backend_was_running=true
  if [[ ! -f "$BACKEND_STATE_READY" ]]; then
    error "Move the backend data outside the checkout before switching the live service user."
    exit 1
  fi
fi

install -d -m 755 /etc/radio /etc/polkit-1/rules.d /etc/tmpfiles.d /var/log/pm2
install -d -o "$SERVICE_USER" -g "$SERVICE_USER" -m 750 /var/lib/radio/pm2
for file in /var/log/pm2/radio-backend-{out,error}.log; do
  touch "$file"
  chown "$SERVICE_USER:$SERVICE_USER" "$file"
  chmod 640 "$file"
done
if [[ -f "$BACKEND_ENV_FILE" ]]; then
  chown "root:$SERVICE_USER" "$BACKEND_ENV_FILE"
  chmod 640 "$BACKEND_ENV_FILE"
fi
if [[ -f "$BACKEND_DIR/.env" ]]; then
  chown "root:$SERVICE_USER" "$BACKEND_DIR/.env"
  chmod 640 "$BACKEND_DIR/.env"
fi
prepare_backend_data_permissions

# Preserve the existing backup bootstrap while keeping its configuration private.
backup_env=/etc/radio/backup.env
tmp_env="$(mktemp /etc/radio/.backup-env.XXXXXXXX)"
trap 'rm -f -- "$tmp_env"' EXIT
if [[ -f "$backup_env" ]]; then
  cat "$backup_env" > "$tmp_env"
fi
node - "$BACKEND_ENV_FILE" "$BACKEND_DIR/.env" "$backup_env" >> "$tmp_env" <<'NODE'
const { existsSync, readFileSync } = require('node:fs');
const { parseEnv } = require('node:util');
const [persistent, legacy, backup] = process.argv.slice(2);
const read = (file) => existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
const source = existsSync(persistent) ? read(persistent) : read(legacy);
const configured = read(backup);
for (const [key, value] of Object.entries(source)) {
  if (/^(INFISICAL_|R2_)/.test(key) && value && !Object.hasOwn(configured, key)) {
    if (/[\r\n']/.test(value)) throw new Error(`Configure ${key} in the backup environment file`);
    process.stdout.write(`\n${key}='${value}'\n`);
  }
}
NODE
# The systemd service loads this file as root. The API must not read it.
chown root:root "$tmp_env"
chmod 600 "$tmp_env"
mv -Tf -- "$tmp_env" "$backup_env"

install -d -o radio-backup -g radio-backup-view -m 2750 /var/backups/radio{,/daily,/weekly}
find /var/backups/radio -maxdepth 2 -type f \( -name 'radio-*.tar.gz' -o -name 'radio-*.tar.gz.sha256' \) \
  -exec chown radio-backup:radio-backup-view {} + -exec chmod 600 {} +
touch /var/log/radio-backup.log
chown radio-backup:radio-backup-view /var/log/radio-backup.log
chmod 640 /var/log/radio-backup.log
if [[ -f /var/backups/radio/last-backup.status ]]; then
  chown radio-backup:radio-backup-view /var/backups/radio/last-backup.status
  chmod 640 /var/backups/radio/last-backup.status
fi

for log in /var/log/nginx/{access,error}.log; do
  if [[ -f "$log" ]]; then
    setfacl -m "u:$SERVICE_USER:r--" "$log"
  fi
done
if [[ -d /var/log/nginx ]]; then
  setfacl -m "u:$SERVICE_USER:--x,d:u:$SERVICE_USER:r--" /var/log/nginx
fi
for media in /var/azuracast/stations/1/media/{locutores,NOTICIAS}; do
  if [[ -d "$(dirname "$media")" ]]; then
    mkdir -p -- "$media"
    setfacl -m "u:$SERVICE_USER:--x" /var/azuracast /var/azuracast/stations /var/azuracast/stations/1 /var/azuracast/stations/1/media
    setfacl -m "u:$SERVICE_USER:rwx,d:u:$SERVICE_USER:rwx" "$media"
  fi
done

old_unit="$(mktemp -d)"
installed_unit=/etc/systemd/system/radio-backend.service
if [[ -e "$installed_unit" || -L "$installed_unit" ]]; then
  cp -a -- "$installed_unit" "$old_unit/unit"
fi
switched=false
recover_service_user() {
  local code=$?
  trap - EXIT
  if [[ "$code" != 0 && "$switched" == true && "$backend_was_running" == true ]]; then
    systemctl stop "$BACKEND_SERVICE" || true
    rm -f -- "$installed_unit"
    if [[ -e "$old_unit/unit" || -L "$old_unit/unit" ]]; then
      cp -a -- "$old_unit/unit" "$installed_unit"
    fi
    systemctl daemon-reload && systemctl start "$BACKEND_SERVICE" || true
  fi
  rm -rf -- "$old_unit"
  rm -f -- "$tmp_env"
  exit "$code"
}
trap recover_service_user EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [[ "$backend_was_running" == true ]]; then
  systemctl stop "$BACKEND_SERVICE"
fi
switched=true
sed -e "s/^User=radio$/User=$SERVICE_USER/" -e "s/^Group=radio$/Group=$SERVICE_USER/" \
  "$SCRIPT_DIR/radio-backend.service" > "$old_unit/radio-backend.service"
install -m 644 "$old_unit/radio-backend.service" "$installed_unit"
sed "s/subject.user === \"radio\"/subject.user === \"$SERVICE_USER\"/" \
  "$SCRIPT_DIR/radio-backup.rules" > "$old_unit/radio-backup.rules"
install -m 644 "$old_unit/radio-backup.rules" /etc/polkit-1/rules.d/49-radio-backup.rules
install -m 644 "$SCRIPT_DIR/radio-backup.service" "$SCRIPT_DIR/radio-backup.timer" /etc/systemd/system/
install -m 644 "$SCRIPT_DIR/radio-permissions.conf" /etc/tmpfiles.d/radio-permissions.conf
systemd-tmpfiles --create /etc/tmpfiles.d/radio-permissions.conf
systemctl daemon-reload
if [[ $(systemctl show "$BACKEND_SERVICE" --property=User --value) != "$SERVICE_USER" ||
      $(systemctl show radio-backup.service --property=User --value) != radio-backup ]]; then
  error "A systemd override changes the configured backend or backup user."
  exit 1
fi
systemctl enable "$BACKEND_SERVICE"
systemctl enable --now radio-backup.timer
if [[ "$backend_was_running" == true ]]; then
  systemctl start "$BACKEND_SERVICE"
  for attempt in {1..20}; do
    if curl -fsS --max-time 3 "${HEALTH_URL:-http://127.0.0.1:3000/health}" >/dev/null; then
      exit 0
    fi
    sleep 2
  done
  error "Backend failed its health check after switching users."
  exit 1
fi
