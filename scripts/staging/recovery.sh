#!/usr/bin/env bash
set -Eeuo pipefail

[[ -f /.dockerenv && ! -e /var/www/radio && ! -e /var/lib/radio/deploy ]] || {
  echo 'Run this check inside the disposable Radio staging container.' >&2
  exit 1
}

fixture="$(mktemp -d)"
export TRACE="$fixture/commands" BACKEND_PID_FILE="$fixture/backend.pid" BACKEND_OUTPUT="$fixture/backend-output"
export SERVICE_USER=radio HEALTH_RETRIES=1 HEALTH_INTERVAL=0 FRONTEND_HEALTH_URL=http://127.0.0.1:18080
app=/var/www/radio
state=/var/lib/radio/deploy/commits
source_repo="$fixture/source"
backend_build="$app/backend/dist/version"
backend_db=/var/lib/radio/backend/database/radio.sqlite
web_build="$app/frontend/current/site/index.html"
nginx_site=/etc/nginx/sites-available/radio
trap 'echo "Recovery check failed at line $LINENO" >&2; cat "$TRACE" "$fixture/deploy-output" "$BACKEND_OUTPUT" >&2 || true' ERR

mkdir -p "$fixture/bin" "$source_repo/scripts/nginx/"{domains,snippets} "$source_repo/backend"
mkdir -p /etc/nginx/{sites-available,sites-enabled,conf.d} /var/www /run/lock
touch "$TRACE"
chmod 755 "$fixture"
bash /app/scripts/install-service-permissions.sh --prepare-build
usermod -aG radio-data radio-backup
install -m 644 /dev/null /run/lock/radio-deploy.lock
source /app/scripts/lib.sh
[[ $(as_builder id -un) == radio-deploy ]]
export PATH="$fixture/bin:$PATH"

# Keep the fixture flags visible to the fake build tools. The runtime integration
# starts the API and backup worker under their actual Unix identities.
cat > "$fixture/bin/runuser" <<'BASH'
#!/usr/bin/env bash
set -eu
[[ "$1" == -u && "$3" == -- && "$4" == env && "$5" == -i ]]
shift 5
while [[ "$1" == *=* ]]; do export "$1"; shift; done
exec "$@"
BASH
cat > "$fixture/bin/pnpm" <<'BASH'
#!/usr/bin/env bash
set -eu
echo "pnpm $*" >> "$TRACE"
case "$*" in
  *'install --frozen-lockfile'*) [[ "${FAIL_INSTALL:-0}" == 0 ]] ;;
  '--filter @radio/backend run build')
    mkdir -p backend/dist
    cp backend/src/staging.cjs backend/dist/index.js
    cp backend/src/version backend/dist/version
    printf '/* Fixture backup entry */\n' > backend/dist/run-backup.js
    printf '%s\n' local > backend/dist/dependency ;;
  '--filter @radio/backend run prisma:migrate:deploy')
    sqlite3 "${DATABASE_URL#file:}" 'CREATE TABLE IF NOT EXISTS notes (value TEXT);' ;;
  '--filter @radio/backend run prisma:generate')
    touch backend/.fixture-prisma-generated ;;
  '--filter @radio/backend run catalog:export '*)
    printf '{}\n' > "$5" ;;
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
backend=/var/www/radio/backend
server_alive() { [[ -f "$BACKEND_PID_FILE" ]] && kill -0 "$(cat "$BACKEND_PID_FILE")" 2>/dev/null; }
stop_server() {
  if server_alive; then
    kill "$(cat "$BACKEND_PID_FILE")"
    rm -f "$BACKEND_PID_FILE"
    for _ in {1..20}; do
      if ! /usr/bin/curl -sS --max-time 1 http://127.0.0.1:3000/health >/dev/null 2>&1; then break; fi
      sleep 0.05
    done
  fi
}
case "$1" in
  list-unit-files) echo 'radio-backend.service enabled' ;;
  show)
    case "$*" in
      *'radio-backup.service --property=User'*) echo radio-backup ;;
      *'radio-backend --property=User'*) echo radio ;;
      *) echo loaded ;;
    esac ;;
  is-active)
    if [[ "${2:-}" == '--quiet' ]]; then server_alive; else echo active; fi ;;
  stop) stop_server ;;
  restart|start)
    if [[ "${EXPECT_RECOVERY:-0}" == 1 && $(cat "$backend/dist/version") == v2 ]]; then
      if flock -n /run/lock/radio-deploy.lock true; then
        echo 'Lock was released during rollback' >&2
        exit 1
      fi
      echo 'lock held during rollback' >> "$TRACE"
    fi
    stop_server
    node --disable-warning=ExperimentalWarning "$backend/dist/index.js" 9>&- >> "$BACKEND_OUTPUT" 2>&1 &
    echo "$!" > "$BACKEND_PID_FILE"
    for _ in {1..40}; do
      if /usr/bin/curl -sS --max-time 1 http://127.0.0.1:3000/health >/dev/null 2>&1; then exit 0; fi
      sleep 0.05
    done
    exit 1 ;;
esac
BASH
cat > "$fixture/bin/curl" <<'BASH'
#!/usr/bin/env bash
set -eu
case "$*" in
  *:3000/health|*:3000/internal/release-health)
    version="$(cat /var/www/radio/backend/dist/version)"
    [[ "${FAIL_RECOVERED_HEALTH:-0}" == 0 ]] || exit 22
    [[ "${REJECT_BACKEND:-}" != "$version" ]] || exit 22
    /usr/bin/curl "$@"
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

for script in deploy backend-release frontend-release install-service-permissions lib radio-backup radio-backup-r2 radio-restore; do
  sed 's/\r$//' "/app/scripts/$script.sh" > "$source_repo/scripts/$script.sh"
done
printf '%s\n' '{"dependencies":{"@radio/infisical-config":"workspace:*"}}' > "$source_repo/backend/package.json"
mkdir -p "$source_repo/backend/"{src,scripts,prisma} "$source_repo/packages/"{types,infisical-config} "$source_repo/patches"
printf '{}\n' > "$source_repo/package.json"
touch "$source_repo/"{pnpm-lock.yaml,pnpm-workspace.yaml,patches/.keep} \
  "$source_repo/backend/"{tsconfig.json,prisma.config.ts,scripts/.keep,prisma/.keep} \
  "$source_repo/packages/"{types/.keep,infisical-config/.keep}
cat > "$source_repo/backend/src/staging.cjs" <<'JS'
const { existsSync, readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const entry = path.join(__dirname, '../.radio-release.env');
if (existsSync(entry)) process.loadEnvFile(entry);
const version = readFileSync(path.join(__dirname, 'version'), 'utf8').trim();
const database = new DatabaseSync(process.env.DATABASE_URL?.slice(5) ?? '/var/www/radio/backend/prisma/dev.db');
createServer((request, response) => {
  if (version === 'broken') {
    response.writeHead(503).end();
    return;
  }
  if (request.url === '/internal/release-health') {
    database.prepare('SELECT COUNT(*) FROM notes').get();
    response.end(process.env.RADIO_BACKEND_RELEASE);
  } else if (request.method === 'POST' && request.url === '/fixture/write') {
    database.prepare('INSERT INTO notes VALUES (?)').run(version);
    response.end(version);
  } else {
    response.end(version);
  }
}).listen(3000, '127.0.0.1');
JS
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
  printf '%s\n' "$1" > "$source_repo/backend/src/version"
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
mkdir -p "$app/backend/"{dist,storage/notice-images,backend/storage/programs,data/worker-releases}
sqlite3 "$app/backend/prisma/dev.db" "CREATE TABLE notes (value TEXT); INSERT INTO notes VALUES ('legacy');"
printf '%s\n' 'legacy notice' > "$app/backend/storage/notice-images/legacy.png"
printf '%s\n' 'legacy program' > "$app/backend/backend/storage/programs/legacy.mp3"
printf '%s\n' 'legacy worker' > "$app/backend/data/worker-releases/legacy.zip"
printf '%s\n' 'legacy state' > "$app/live-state.json"
printf '%s\n' 'FIXTURE_SETTING=legacy' > "$app/backend/.env"
cp "$app/backend/src/staging.cjs" "$app/backend/dist/index.js"
echo legacy > "$app/backend/dist/version"
systemctl start radio-backend
mkdir -p "$app/apps/web/dist/assets"
printf '%s\n' legacy > "$app/apps/web/dist/index.html"
printf '%s\n' 'legacy js' > "$app/apps/web/dist/assets/legacy.js"

handoff() { bash "$app/scripts/deploy.sh" --prepare-backend-state > "$fixture/deploy-output" 2>&1; }
legacy_commit="$(git -C "$app" rev-parse HEAD)"
touch "$app/backend/storage.pre-releases"
if handoff; then exit 1; fi
grep -q 'storage. Its .pre-releases copy already exists.' "$fixture/deploy-output"
[[ -f /var/lib/radio/backend/.imported && ! -e /var/lib/radio/backend/.ready ]]
[[ $(sqlite3 -readonly "$backend_db" 'PRAGMA integrity_check;') == ok ]]
if systemctl is-active --quiet radio-backend; then exit 1; fi
rm -- "$app/backend/storage.pre-releases"
handoff
handoff
[[ $(git -C "$app" rev-parse HEAD) == "$legacy_commit" && ! -e "$state" ]]
[[ ! -L "$app/backend/dist" && ! -e "$app/frontend/current" && $(cat "$app/apps/web/dist/index.html") == legacy ]]
[[ $(/usr/bin/curl -fsS http://127.0.0.1:3000/health) == legacy ]]
[[ $(sqlite3 -readonly "$backend_db" 'SELECT value FROM notes;') == legacy ]]
if grep -q '^pnpm ' "$TRACE"; then exit 1; fi
echo 'Legacy data handoff, recovery on retry and restart without deploying passed.'

if FAIL_WEB_BUILD=1 deploy --frontend; then exit 1; fi
[[ ! -e "$app/backend/.fixture-prisma-generated" && $(http /) == legacy ]]
if REJECT_BACKEND=v1 deploy --backend; then exit 1; fi
[[ $(/usr/bin/curl -fsS http://127.0.0.1:3000/health) == legacy ]]
[[ $(sqlite3 "$backend_db" 'SELECT value FROM notes;') == legacy ]]
deploy --backend
[[ -L "$app/backend/dist" && $(sqlite3 "$backend_db" 'SELECT value FROM notes;') == legacy ]]
PATH=/usr/sbin:/usr/bin:/bin as_builder test ! -r "$backend_db"
[[ $(sqlite3 "$app/backend/prisma/dev.db" 'SELECT value FROM notes;') == legacy ]]
[[ $(cat /var/lib/radio/backend/storage/notice-images/legacy.png) == 'legacy notice' ]]
[[ $(cat /var/lib/radio/backend/storage/programs/legacy.mp3) == 'legacy program' ]]
[[ $(cat /var/lib/radio/backend/data/worker-releases/legacy.zip) == 'legacy worker' ]]
[[ $(cat /var/lib/radio/backend/data/live-state.json) == 'legacy state' ]]
grep -qx 'FIXTURE_SETTING=legacy' /etc/radio/backend.env
backend_v1="$(readlink -e -- "$app/backend/dist")"
[[ $(http /) == legacy && $(http /assets/legacy.js) == 'legacy js' ]]
deploy
[[ $(cat "$backend_build") == v1 && $(cat "$web_build") == v1 ]]
[[ $(http /assets/legacy.js) == 'legacy js' ]]
[[ $(grep -c 'seed:bible:published' "$TRACE") == 2 ]]

commit_version v2
deploy --backend
[[ $(cat "$backend_build") == v2 && $(cat "$web_build") == v1 ]]
backend_v2="$(readlink -e -- "$app/backend/dist")"
[[ "$backend_v1" != "$backend_v2" && $(cat "$backend_v1/version") == v1 ]]
[[ $(/usr/bin/curl -fsS -X POST http://127.0.0.1:3000/fixture/write) == v2 ]]
bash "$app/scripts/deploy.sh" --rollback-backend
[[ $(/usr/bin/curl -fsS http://127.0.0.1:3000/health) == v1 ]]
[[ $(sqlite3 "$backend_db" "SELECT COUNT(*) FROM notes WHERE value = 'v2';") == 1 ]]
[[ $(cat /var/lib/radio/backend/storage/notice-images/legacy.png) == 'legacy notice' ]]
bash "$app/scripts/deploy.sh" --rollback-backend
[[ $(readlink -e -- "$app/backend/dist") == "$backend_v2" ]]
sqlite3 "$backend_db" 'CREATE TABLE incompatible (id INTEGER);'
if bash "$app/scripts/deploy.sh" --rollback-backend > "$fixture/rollback-output" 2>&1; then exit 1; fi
grep -q 'different SQLite schema' "$fixture/rollback-output"
[[ $(readlink -e -- "$app/backend/dist") == "$backend_v2" ]]
sqlite3 "$backend_db" 'DROP TABLE incompatible;'
mkdir "$fixture/persistent-payload"
install -d -m 2750 -o radio-backup -g radio-backup-view "$fixture/persistent-backups"
BACKUP_DIR="$fixture/persistent-backups" BACKUP_ENV_FILE="$fixture/no-env" BACKUP_UPLOAD_ENABLED=false \
  BACKUP_LOG_FILE="$fixture/persistent-backups/backup.log" /usr/sbin/runuser -u radio-backup -- bash "$app/scripts/radio-backup.sh"
bundle=("$fixture/persistent-backups/daily/"*.tar.gz)
tar -xzf "${bundle[0]}" -C "$fixture/persistent-payload"
[[ $(sqlite3 "$fixture/persistent-payload/dev.db" "SELECT COUNT(*) FROM notes WHERE value = 'v2';") == 1 ]]
[[ $(cat "$fixture/persistent-payload/storage/notice-images/legacy.png") == 'legacy notice' ]]
echo 'Isolated backend releases, live data and schema-aware rollback passed.'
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
export BACKUP_ENV_FILE="$fixture/no-env" BACKUP_UPLOAD_ENABLED=false BACKUP_LOG_FILE="$BACKUP_DIR/backup.log"
mkdir -p "$BACKUP_BACKEND_DIR/prisma"
database="$BACKUP_BACKEND_DIR/prisma/dev.db"
sqlite3 "$database" "CREATE TABLE notes (message TEXT); INSERT INTO notes VALUES ('snapshot');"
install -d -m 2750 -o radio-backup -g radio-backup-view "$BACKUP_DIR"
/usr/sbin/runuser -u radio-backup -- bash "$app/scripts/radio-backup.sh"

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
