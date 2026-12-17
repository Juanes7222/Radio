#!/usr/bin/env bash
set -Eeuo pipefail

[[ -f /.dockerenv && ! -e /var/www/radio && ! -e /var/lib/radio/deploy ]] || {
  echo 'Run this check inside the disposable Radio staging container.' >&2
  exit 1
}

fixture="$(mktemp -d)"
export TRACE="$fixture/commands"
export SERVICE_USER=root HEALTH_RETRIES=1 HEALTH_INTERVAL=0
app=/var/www/radio
state=/var/lib/radio/deploy/commits
source_repo="$fixture/source"
backend_build="$app/backend/dist/index.js"
web_build="$app/apps/web/dist/index.html"
nginx_site=/etc/nginx/sites-available/radio
trap 'echo "Recovery check failed at line $LINENO" >&2; cat "$TRACE" /var/log/radio-deploy.log >&2 || true' ERR

mkdir -p "$fixture/bin" "$source_repo/scripts/nginx/"{domains,snippets} "$source_repo/backend"
mkdir -p /etc/nginx/{sites-available,sites-enabled,conf.d} /var/www /run/lock
touch "$TRACE"
export PATH="$fixture/bin:$PATH"

cat > "$fixture/bin/pnpm" <<'BASH'
#!/usr/bin/env bash
set -eu
echo "pnpm $*" >> "$TRACE"
case "$*" in
  install*) [[ "${FAIL_INSTALL:-0}" == 0 ]] ;;
  '--filter @radio/backend run build')
    mkdir -p backend/dist
    cp version backend/dist/index.js ;;
  '--filter @radio/web run build')
    mkdir -p apps/web/dist
    cp version apps/web/dist/index.html ;;
esac
BASH
cat > "$fixture/bin/systemctl" <<'BASH'
#!/usr/bin/env bash
set -eu
echo "systemctl $*" >> "$TRACE"
case "$1" in
  list-unit-files) echo 'radio-backend.service enabled' ;;
  restart)
    if [[ "${EXPECT_RECOVERY:-0}" == 1 && $(cat /var/www/radio/backend/dist/index.js) == v2 ]]; then
      if flock -n /run/lock/radio-deploy.lock true; then
        echo 'Lock was released during rollback' >&2
        exit 1
      fi
      echo 'lock held during rollback' >> "$TRACE"
    fi ;;
esac
BASH
cat > "$fixture/bin/curl" <<'BASH'
#!/usr/bin/env bash
set -eu
case "$*" in
  *:3000/health)
    version="$(cat /var/www/radio/backend/dist/index.js)"
    [[ "$version" != broken ]] || exit 22
    [[ "${FAIL_RECOVERED_HEALTH:-0}" == 0 ]] || exit 22
    echo "health $version" >> "$TRACE" ;;
esac
BASH
printf '#!/usr/bin/env bash\nexit 0\n' | tee "$fixture/bin/nginx" "$fixture/bin/journalctl" >/dev/null
chmod +x "$fixture/bin/"*

for script in deploy lib radio-backup radio-restore; do
  sed 's/\r$//' "/app/scripts/$script.sh" > "$source_repo/scripts/$script.sh"
done
printf '%s\n' '{"dependencies":{"@radio/infisical-config":"workspace:*"}}' > "$source_repo/backend/package.json"
touch "$source_repo/scripts/nginx/domains/station.conf" "$source_repo/scripts/nginx/snippets/web.conf"
git -C "$source_repo" init -q --initial-branch=main
git -C "$source_repo" config user.name 'Radio Staging'
git -C "$source_repo" config user.email 'radio-staging@example.invalid'

commit_version() {
  printf '%s\n' "$1" > "$source_repo/version"
  git -C "$source_repo" add .
  git -C "$source_repo" commit -qm "$1"
}

deploy() { bash "$app/scripts/deploy.sh" --skip-audit "$@" > "$fixture/deploy-output" 2>&1; }

commit_version v1
echo v1 > "$source_repo/scripts/nginx/radio-site.conf"
git -C "$source_repo" add .
git -C "$source_repo" commit -qm 'Initial Nginx config'
git clone -q "$source_repo" "$app"
deploy
[[ $(cat "$backend_build") == v1 && $(cat "$web_build") == v1 ]]
[[ $(grep -c 'seed:bible:published' "$TRACE") == 1 ]]

commit_version v2
deploy --backend
[[ $(cat "$backend_build") == v2 && $(cat "$web_build") == v1 ]]
[[ $(sed -n '1p' "$state") != "$(sed -n '2p' "$state")" ]]
: > "$TRACE"
deploy --frontend
[[ $(cat "$web_build") == v2 ]]
[[ $(sed -n '1p' "$state") == "$(sed -n '2p' "$state")" ]]
grep -q 'catalog:export' "$TRACE"
if grep -Eq 'seed:bible|prisma:migrate|systemctl restart' "$TRACE"; then
  echo 'Frontend deploy ran a backend write or restart' >&2
  exit 1
fi
deploy --frontend
grep -q 'already deployed' "$fixture/deploy-output"
deploy --frontend --force
[[ $(grep -c 'catalog:export' "$TRACE") == 2 ]]
cp "$state" "$fixture/verified-commits"

echo broken > "$source_repo/scripts/nginx/radio-site.conf"
commit_version broken
: > "$TRACE"
if FAIL_INSTALL=1 deploy; then exit 1; fi
if grep -q 'systemctl restart' "$TRACE"; then exit 1; fi
cmp "$state" "$fixture/verified-commits"

for attempt in 1 2; do
  : > "$TRACE"
  if EXPECT_RECOVERY=1 deploy; then exit 1; fi
  [[ $(cat "$backend_build") == v2 && $(cat "$web_build") == v2 && $(cat "$nginx_site") == v1 ]]
  cmp "$state" "$fixture/verified-commits"
  grep -q 'lock held during rollback' "$TRACE"
  grep -q 'health v2' "$TRACE"
  grep -q 'Previous deploy files restored' "$fixture/deploy-output"
done
if FAIL_RECOVERED_HEALTH=1 deploy; then exit 1; fi
[[ ! -e "$state" ]]
grep -q 'Rollback could not be verified' "$fixture/deploy-output"
echo 'Partial deploys and recovery passed.'

export BACKUP_BACKEND_DIR="$fixture/data" BACKUP_DIR="$fixture/backups"
export BACKUP_ENV_FILE="$fixture/no-env" BACKUP_UPLOAD_ENABLED=false BACKUP_LOG_FILE="$fixture/backup.log"
mkdir -p "$BACKUP_BACKEND_DIR/prisma"
database="$BACKUP_BACKEND_DIR/prisma/dev.db"
sqlite3 "$database" "CREATE TABLE notes (message TEXT); INSERT INTO notes VALUES ('snapshot');"
bash "$app/scripts/radio-backup.sh"

# Leave committed WAL frames behind without checkpointing on connection close.
mkfifo "$fixture/commands.sql"
sqlite3 -batch -bail "$database" < "$fixture/commands.sql" > "$fixture/sqlite-out" &
writer=$!
exec 8>"$fixture/commands.sql"
printf '%s\n' 'PRAGMA journal_mode=WAL;' 'PRAGMA wal_autocheckpoint=0;' "INSERT INTO notes VALUES ('recent');" >&8
for ((attempt = 0; attempt < 50; attempt++)); do
  if [[ -s "$database-wal" && $(sqlite3 "$database" 'SELECT count(*) FROM notes;') == 2 ]]; then break; fi
  sleep 0.1
done
kill -KILL "$writer"
wait "$writer" 2>/dev/null || true
exec 8>&-
[[ -s "$database-wal" ]]

bash "$app/scripts/radio-restore.sh" --from=local --yes
[[ $(sqlite3 "$database" 'SELECT message FROM notes;') == snapshot ]]
safety=("$BACKUP_DIR"/pre-restore-*/dev.db)
[[ $(sqlite3 "${safety[0]}" 'SELECT message FROM notes ORDER BY rowid DESC LIMIT 1;') == recent ]]
[[ $(sqlite3 "${safety[0]}" 'PRAGMA integrity_check;') == ok ]]
echo 'SQLite backup, restore and WAL safety snapshot passed.'
