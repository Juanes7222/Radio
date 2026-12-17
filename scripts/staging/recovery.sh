#!/usr/bin/env bash
set -Eeuo pipefail

[[ -f /.dockerenv && ! -e /var/www/radio && ! -e /var/lib/radio/deploy ]] || {
  echo 'Run this check inside the disposable Radio staging container.' >&2
  exit 1
}

fixture="$(mktemp -d)"
export TRACE="$fixture/commands"
export SERVICE_USER=root HEALTH_RETRIES=1 HEALTH_INTERVAL=0 FRONTEND_HEALTH_URL=http://127.0.0.1:18080
app=/var/www/radio
state=/var/lib/radio/deploy/commits
source_repo="$fixture/source"
backend_build="$app/backend/dist/index.js"
web_build="$app/frontend/current/site/index.html"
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
  '--filter @radio/web run build --outDir '*)
    output="$6"
    if [[ -n "${EXPECT_LIVE_WEB:-}" ]]; then
      [[ $(/usr/bin/curl -fsS "$FRONTEND_HEALTH_URL/") == "$EXPECT_LIVE_WEB" ]]
    fi
    mkdir -p "$output/assets" "$output/lectura-de-hoy/book"
    cp version "$output/index.html"
    version="$(cat version)"
    printf '%s\n' "$version js" > "$output/assets/$version.js"
    printf '%s\n' "$version css" > "$output/assets/$version.css"
    printf '%s\n' "$version catalog" > "$output/lectura-de-hoy/book/index.html"
    [[ "${FAIL_WEB_BUILD:-0}" == 0 ]] ;;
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
  *:18080/*)
    if [[ -n "${REJECT_FRONTEND:-}" && $(cat /var/www/radio/frontend/current/site/index.html) == "$REJECT_FRONTEND" ]]; then
      exit 22
    fi
    /usr/bin/curl "$@" ;;
esac
BASH
printf '#!/usr/bin/env bash\nexit 0\n' | tee "$fixture/bin/nginx" "$fixture/bin/journalctl" >/dev/null
chmod +x "$fixture/bin/"*

for script in deploy frontend-release lib radio-backup radio-restore; do
  sed 's/\r$//' "/app/scripts/$script.sh" > "$source_repo/scripts/$script.sh"
done
printf '%s\n' '{"dependencies":{"@radio/infisical-config":"workspace:*"}}' > "$source_repo/backend/package.json"
cp -r /app/scripts/nginx/. "$source_repo/scripts/nginx/"
mkdir -p /etc/nginx/radio
cp -r "$source_repo/scripts/nginx/snippets" /etc/nginx/radio/
sed 's/rate=30r\/m/rate=1000r\/s/' "$source_repo/scripts/nginx/radio-global.conf" > /etc/nginx/frontend-test-global.conf
cat > /etc/nginx/frontend-test.conf <<'NGINX'
user www-data;
worker_processes 1;
events {}
http {
    include /etc/nginx/mime.types;
    include /etc/nginx/frontend-test-global.conf;
    server {
        listen 127.0.0.1:18080;
        include radio/snippets/block-scanners.conf;
        include radio/snippets/frontend-release.conf;
        include radio/snippets/web-locations.conf;
    }
}
NGINX
/usr/sbin/nginx -c /etc/nginx/frontend-test.conf
git -C "$source_repo" init -q --initial-branch=main
git -C "$source_repo" config user.name 'Radio Staging'
git -C "$source_repo" config user.email 'radio-staging@example.invalid'

commit_version() {
  printf '%s\n' "$1" > "$source_repo/version"
  git -C "$source_repo" add .
  git -C "$source_repo" commit -qm "$1"
}

deploy() { bash "$app/scripts/deploy.sh" --skip-audit "$@" > "$fixture/deploy-output" 2>&1; }
http() { /usr/bin/curl --noproxy '*' -fsS "$FRONTEND_HEALTH_URL$1"; }

commit_version v1
echo v1 > "$source_repo/scripts/nginx/radio-site.conf"
git -C "$source_repo" add .
git -C "$source_repo" commit -qm 'Initial Nginx config'
git clone -q "$source_repo" "$app"
mkdir -p "$app/apps/web/dist/assets"
printf '%s\n' legacy > "$app/apps/web/dist/index.html"
printf '%s\n' 'legacy js' > "$app/apps/web/dist/assets/legacy.js"

deploy --backend
[[ $(http /) == legacy && $(http /assets/legacy.js) == 'legacy js' ]]
deploy
[[ $(cat "$backend_build") == v1 && $(cat "$web_build") == v1 ]]
[[ $(http /assets/legacy.js) == 'legacy js' ]]
[[ $(grep -c 'seed:bible:published' "$TRACE") == 1 ]]

commit_version v2
deploy --backend
[[ $(cat "$backend_build") == v2 && $(cat "$web_build") == v1 ]]
[[ $(sed -n '1p' "$state") != "$(sed -n '2p' "$state")" ]]
: > "$TRACE"
EXPECT_LIVE_WEB=v1 deploy --frontend
[[ $(cat "$web_build") == v2 ]]
[[ $(sed -n '1p' "$state") == "$(sed -n '2p' "$state")" ]]
grep -q 'catalog:export' "$TRACE"
if grep -Eq 'seed:bible|prisma:migrate|systemctl restart' "$TRACE"; then
  echo 'Frontend deploy ran a backend write or restart' >&2
  exit 1
fi
[[ $(http /) == v2 && $(http /lectura-de-hoy/book/) == 'v2 catalog' ]]
[[ $(http /assets/v2.js) == 'v2 js' && $(http /assets/v1.js) == 'v1 js' && $(http /assets/v1.css) == 'v1 css' ]]
[[ $(/usr/bin/curl -s -o /dev/null -w '%{http_code}' "$FRONTEND_HEALTH_URL/assets/missing.js") == 404 ]]
[[ $(/usr/bin/curl -s -o /dev/null -w '%{http_code}' "$FRONTEND_HEALTH_URL/assets/legacy.js") == 404 ]]
/usr/bin/curl -fsSI "$FRONTEND_HEALTH_URL/" | grep -iq '^cache-control: no-cache'
[[ $(/usr/bin/curl -fsS -H 'If-Modified-Since: Wed, 21 Oct 2099 07:28:00 GMT' "$FRONTEND_HEALTH_URL/admin/login") == v2 ]]

bash "$app/scripts/deploy.sh" --rollback-frontend
[[ $(http /) == v1 && $(http /assets/v2.js) == 'v2 js' ]]
EXPECT_LIVE_WEB=v1 deploy --frontend
[[ $(http /) == v2 && $(http /assets/v1.js) == 'v1 js' ]]
deploy --frontend
grep -q 'already deployed' "$fixture/deploy-output"
deploy --frontend --force
[[ $(grep -c 'catalog:export' "$TRACE") == 3 ]]
cp "$state" "$fixture/verified-commits"

commit_version rejected
if FAIL_WEB_BUILD=1 deploy --frontend; then exit 1; fi
[[ $(http /) == v2 ]]
if REJECT_FRONTEND=rejected deploy --frontend; then exit 1; fi
[[ $(http /) == v2 && $(http /assets/v2.js) == 'v2 js' ]]
cmp "$state" "$fixture/verified-commits"
echo 'Frontend releases, asset retention and rollback passed over Nginx.'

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
