#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — Backend deployment and isolated frontend releases
#
# Pulls the latest code, builds the targets, applies DB migrations, reloads
# Nginx if its config changed, restarts the backend, and verifies liveness.
# Restores the previous build on failure after deployment changes begin.
#
# USAGE:
#   bash deploy.sh [--backend] [--frontend] [--skip-audit] [--force]
#   bash deploy.sh --rollback-frontend
#
# OPTIONS:
#   --backend      Deploy only the backend
#   --frontend     Deploy only the frontend
#   --skip-audit   Skip npm audit (NOT recommended in production)
#   --force        Deploy even if there are no new commits
#
# If neither --backend nor --frontend is specified, both are deployed.
# ==============================================================================

set -Eeuo pipefail
IFS=$'\n\t'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib.sh"
source "$SCRIPT_DIR/frontend-release.sh"

DEPLOY_LOG="/var/log/radio-deploy.log"
DEPLOY_STATE_DIR="/var/lib/radio/deploy"
DEPLOY_STATE="$DEPLOY_STATE_DIR/commits"
LEGACY_NGINX_SITE="/etc/nginx/sites-enabled/radio.conf"

HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/health}"
HEALTH_RETRIES="${HEALTH_RETRIES:-15}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-5}"

PNPM_BIN="${PNPM_BIN:-pnpm}"
BACKEND_PACKAGE="@radio/backend"
WEB_PACKAGE="@radio/web"
INFISICAL_PACKAGE="@radio/infisical-config"
TYPES_PACKAGE="@radio/types"

# Advisories allowed to pass the audit (comma-separated GHSA ids, override via env).
# image-size (GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq): the patched version
# >=2.0.3 is not published on npm yet, and the package is a transitive dependency
# of metro (mobile build-time tooling only, never used at runtime in production).
# Remove these entries once image-size 2.0.3+ is available.
# deepmerge-ts (GHSA-ggr8-5vv4-36mx, CVE-2026-40345): stack exhaustion when
# merging recursive object graphs, patched in v8.0.0. Both prisma@6.19.3 and the
# latest prisma@7.9.1 pin @prisma/config which depends on deepmerge-ts@7.1.5
# exactly, so no dependency upgrade can clear this advisory today. It is used by
# the Prisma CLI only (schema/config merging at build time), never at runtime by
# the backend, so it is not reachable by user input. Remove this entry once
# @prisma/config publishes a version using deepmerge-ts >=8.0.0.
# browserslist (GHSA-c83g-rgw3-j3cx, GHSA-73wf-gq98-2v4g): OOM + prototype
# pollution via cache/stats handling, patched in 4.28.7. Transitive via
# autoprefixer/@babel, build-time only, never handles user input at runtime.
# Fixed by the pnpm override browserslist@^4.28.8, so these two ids no longer
# appear in pnpm audit and were removed from the allowlist.
# The variable must be exported so the node audit filter below can read it
# from process.env; without export the allowlist is silently ignored.
export DEPLOY_AUDIT_ALLOWLIST="${DEPLOY_AUDIT_ALLOWLIST:-GHSA-w3rx-r6r6-pgpr,GHSA-5p2g-fcmc-qvqq,GHSA-ggr8-5vv4-36mx}"

SKIP_AUDIT=false
FORCE_DEPLOY=false
DEPLOY_BACKEND=false
DEPLOY_FRONTEND=false
DEPLOY_NGINX=false
ROLLBACK_FRONTEND=false

usage() {
  cat <<'EOF'
Usage:
  bash deploy.sh [--backend] [--frontend] [--skip-audit] [--force]
  bash deploy.sh --rollback-frontend

Options:
  --backend      Deploy only the backend
  --frontend     Deploy only the frontend
  --rollback-frontend  Activate the previous frontend release
  --skip-audit   Skip pnpm audit
  --force        Deploy even if there are no new commits
EOF
}

for arg in "$@"; do
  case "$arg" in
    --skip-audit) SKIP_AUDIT=true ;;
    --force)      FORCE_DEPLOY=true ;;
    --backend)    DEPLOY_BACKEND=true ;;
    --frontend)   DEPLOY_FRONTEND=true ;;
    --rollback-frontend) ROLLBACK_FRONTEND=true ;;
    -h|--help)    usage; exit 0 ;;
    *) echo "Unknown option: $arg"; exit 1 ;;
  esac
done

if [[ "$ROLLBACK_FRONTEND" == "true" && "$#" != 1 ]]; then
  error "Use --rollback-frontend by itself."
  exit 1
fi

if [[ "$ROLLBACK_FRONTEND" == "false" && "$DEPLOY_BACKEND" == "false" && "$DEPLOY_FRONTEND" == "false" ]]; then
  DEPLOY_BACKEND=true
  DEPLOY_FRONTEND=true
fi

require_root

command -v curl >/dev/null || { error "curl not found"; exit 1; }
command -v flock >/dev/null || { error "flock not found"; exit 1; }

# The web build uses react-router 8, which requires Node >=22.22.0. Fail early
# with a clear message instead of a confusing build error mid-deploy.
if [[ "$DEPLOY_FRONTEND" == "true" ]]; then
  if ! node -e 'const [maj, min] = process.versions.node.split(".").map(Number); process.exit(maj > 22 || (maj === 22 && min >= 22) ? 0 : 1)' 2>/dev/null; then
    error "Node $(node -v 2>/dev/null || echo 'missing') is too old for the web build: react-router 8 requires Node >=22.22.0. Upgrade Node or re-provision with setup.sh."
    exit 1
  fi
fi

acquire_deployment_lock

DEPLOY_START="$(date '+%Y-%m-%d %H:%M:%S')"
BACKUP_BACKEND=""
WEB_RELEASE=""
FRONTEND_BEFORE=""
NGINX_BACKUP_DIR=""
PENDING_STATE=""
BACKEND_BUILD_STARTED=false
BACKEND_RESTART_ATTEMPTED=false
FRONTEND_ACTIVATION_STARTED=false
NGINX_UPDATE_STARTED=false
MIGRATION_STARTED=false

target_label() {
  local labels=()
  [[ "$DEPLOY_BACKEND" == "true" ]] && labels+=("backend")
  [[ "$DEPLOY_FRONTEND" == "true" ]] && labels+=("frontend")
  [[ "$DEPLOY_NGINX" == "true" ]] && labels+=("nginx")
  echo "${labels[*]}"
}

ensure_backend_dependency_declared() {
  if [[ "$DEPLOY_BACKEND" != "true" ]]; then
    return 0
  fi

  node -e '
    const pkg = require(process.argv[1]);
    const dep = pkg.dependencies && pkg.dependencies["@radio/infisical-config"];
    if (!dep) process.exit(1);
  ' "$BACKEND_DIR/package.json" || {
    error "backend/package.json must declare @radio/infisical-config as a dependency (workspace:*)."
    exit 1
  }
}

dump_backend_debug() {
  warn "  Backend status:"
  systemctl status "$BACKEND_SERVICE" --no-pager -l || true
  warn "  Backend logs:"
  journalctl -u "$BACKEND_SERVICE" -n 100 --no-pager || true
}

wait_for_backend() {
  local attempt
  for ((attempt = 1; attempt <= HEALTH_RETRIES; attempt++)); do
    if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null; then
      info "Health check OK (attempt $attempt)."
      return 0
    fi
    if ((attempt < HEALTH_RETRIES)); then
      info "Attempt $attempt/$HEALTH_RETRIES — waiting ${HEALTH_INTERVAL}s..."
      sleep "$HEALTH_INTERVAL"
    fi
  done
  dump_backend_debug
  return 1
}

restore_path() {
  local backup="$1" target="$2"
  rm -rf -- "$target" || return 1
  if [[ -e "$backup" || -L "$backup" ]]; then
    cp -a -- "$backup" "$target" || return 1
  fi
}

save_path() {
  if [[ -e "$1" || -L "$1" ]]; then
    cp -a -- "$1" "$2"
  fi
}

rollback() {
  local failed=false
  warn "══ ROLLBACK STARTED ═════════════════════════════"

  if [[ "$FRONTEND_ACTIVATION_STARTED" == "true" ]]; then
    if [[ -n "$FRONTEND_BEFORE" ]]; then
      select_frontend_activation "$FRONTEND_BEFORE" || failed=true
    else
      rm -f -- "$FRONTEND_CURRENT" || failed=true
    fi
  fi

  if [[ "$MIGRATION_STARTED" == "true" ]]; then
    warn "  Database changes may have been applied. Check migration status and schema compatibility."
  fi

  if [[ "$BACKEND_BUILD_STARTED" == "true" ]]; then
    warn "  Restoring backend build..."
    if [[ "$BACKEND_RESTART_ATTEMPTED" == "true" && -z "$BACKUP_BACKEND" ]]; then
      systemctl stop "$BACKEND_SERVICE" || failed=true
    fi
    if restore_path "${BACKUP_BACKEND:+$BACKUP_BACKEND/dist}" "$BACKEND_DIR/dist"; then
      if [[ -n "$BACKUP_BACKEND" ]]; then
        warn "  Restarting backend with previous build..."
        systemctl restart "$BACKEND_SERVICE" && wait_for_backend || failed=true
      fi
    else
      failed=true
    fi
  fi

  if [[ "$NGINX_UPDATE_STARTED" == "true" ]]; then
    warn "  Restoring Nginx configuration..."
    restore_path "$NGINX_BACKUP_DIR/site" "$NGINX_CONF" || failed=true
    restore_path "$NGINX_BACKUP_DIR/radio" "$NGINX_RADIO_DIR" || failed=true
    restore_path "$NGINX_BACKUP_DIR/global" "$NGINX_GLOBAL_CONF" || failed=true
    restore_path "$NGINX_BACKUP_DIR/legacy" "$LEGACY_NGINX_SITE" || failed=true
    nginx -t && systemctl reload nginx || failed=true
  fi

  if [[ "$FRONTEND_ACTIVATION_STARTED" == "true" && -n "$FRONTEND_BEFORE" ]]; then
    wait_for_frontend || failed=true
  fi

  if [[ "$failed" == "true" ]]; then
    error "Rollback could not be verified. Backups kept: ${BACKUP_BACKEND:-none}, ${NGINX_BACKUP_DIR:-none}."
    return 1
  fi
  warn "Previous deploy files restored."
}

cleanup() {
  local exit_code=$?
  trap - EXIT
  trap '' INT TERM
  if [[ $exit_code -ne 0 ]]; then
    error "Deploy failed (exit code: $exit_code)." || true
    echo "[$DEPLOY_START → $(date '+%Y-%m-%d %H:%M:%S')] FAILED (exit: $exit_code)" >> "$DEPLOY_LOG" || true
    if [[ "$BACKEND_BUILD_STARTED" == "true" || "$FRONTEND_ACTIVATION_STARTED" == "true" || "$NGINX_UPDATE_STARTED" == "true" ]]; then
      if ! rollback; then
        rm -f -- "$DEPLOY_STATE"
        [[ -z "$PENDING_STATE" ]] || rm -f -- "$PENDING_STATE"
        exit "$exit_code"
      fi
    fi
    [[ -z "$WEB_RELEASE" ]] || rm -rf -- "$WEB_RELEASE"
  fi
  [[ -z "$PENDING_STATE" ]] || rm -f -- "$PENDING_STATE"
  [[ -z "$BACKUP_BACKEND" ]] || rm -rf -- "$BACKUP_BACKEND"
  [[ -z "$NGINX_BACKUP_DIR" ]] || rm -rf -- "$NGINX_BACKUP_DIR"
  exit "$exit_code"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

activate_frontend() {
  local release="$1" previous_site=""
  if [[ -L "$FRONTEND_CURRENT" ]]; then
    FRONTEND_BEFORE="$(readlink -e -- "$FRONTEND_CURRENT")"
    previous_site="$(readlink -e -- "$FRONTEND_BEFORE/site")"
  fi
  FRONTEND_ACTIVATION_STARTED=true
  publish_frontend "$release" "$previous_site"
  if ! wait_for_frontend; then
    error "Frontend HTTP check failed for the page or its JavaScript asset."
    exit 1
  fi
}

if [[ "$ROLLBACK_FRONTEND" == "true" ]]; then
  if [[ ! -s "$FRONTEND_CURRENT/previous/index.html" ]]; then
    error "No previous frontend release is available."
    exit 1
  fi
  previous_site="$(readlink -e -- "$FRONTEND_CURRENT/previous")"
  activate_frontend "${previous_site%/site}"
  FRONTEND_ACTIVATION_STARTED=false
  prune_frontend_releases || warn "Could not prune old frontend files."
  info "Previous frontend release activated and verified."
  exit 0
fi

command -v "$PNPM_BIN" >/dev/null || { error "pnpm not found"; exit 1; }
command -v git >/dev/null || { error "git not found"; exit 1; }
command -v systemctl >/dev/null || { error "systemctl not found"; exit 1; }

echo "" >> "$DEPLOY_LOG"
echo "═══════════════════════════════════════════" >> "$DEPLOY_LOG"
info "Deploy started: $DEPLOY_START"
info "Targets: $(target_label)"

cd "$DEPLOY_DIR"

# ------------------------------------------------------------------------------
# Step 1 — Kokoro TTS
# ------------------------------------------------------------------------------
step "1/8 — Ensuring Kokoro TTS service is running"
ensure_kokoro || {
  warn "Kokoro TTS is unavailable. The backend may fail to generate audio announcements."
}

# ------------------------------------------------------------------------------
# Step 2 — Repository sync
# ------------------------------------------------------------------------------
step "2/8 — Checking repository changes"

BEFORE_HASH="$(git rev-parse HEAD)"
git fetch --quiet origin
REMOTE_HASH="$(git rev-parse @{u})"

DEPLOYED_COMMITS=()
if [[ -f "$DEPLOY_STATE" ]]; then
  mapfile -t DEPLOYED_COMMITS < "$DEPLOY_STATE"
fi
BACKEND_HASH="${DEPLOYED_COMMITS[0]:-}"
WEB_HASH="${DEPLOYED_COMMITS[1]:-}"
if [[ -L "$FRONTEND_CURRENT" ]]; then
  current_site="$(readlink -e -- "$FRONTEND_CURRENT/site")"
  WEB_HASH="$(cat -- "${current_site%/site}/commit")"
fi
NGINX_HASH="${DEPLOYED_COMMITS[2]:-}"
DEPLOY_NGINX=true

if [[ "$FORCE_DEPLOY" == "false" ]]; then
  if [[ "$BACKEND_HASH" == "$REMOTE_HASH" ]]; then
    DEPLOY_BACKEND=false
  fi
  if [[ -s "$FRONTEND_CURRENT/site/index.html" && "$WEB_HASH" == "$REMOTE_HASH" ]]; then
    DEPLOY_FRONTEND=false
  fi
  if [[ -n "$NGINX_HASH" && ! -e "$LEGACY_NGINX_SITE" && ! -L "$LEGACY_NGINX_SITE" ]] &&
     git diff --quiet "$NGINX_HASH" "$REMOTE_HASH" -- scripts/nginx/
  then
    DEPLOY_NGINX=false
  fi
fi

if [[ "$DEPLOY_BACKEND" == "false" && "$DEPLOY_FRONTEND" == "false" && "$DEPLOY_NGINX" == "false" ]]; then
  info "Requested targets already deployed (${REMOTE_HASH:0:8})."
  info "Use --force to deploy anyway."
  exit 0
fi

mkdir -p "$DEPLOY_STATE_DIR"
git reset --hard "$REMOTE_HASH"
git submodule update --init --recursive
AFTER_HASH="$(git rev-parse HEAD)"
info "Updated: ${BEFORE_HASH:0:8} → ${AFTER_HASH:0:8}"

adopt_legacy_frontend "$WEB_HASH"

git log --oneline "${BEFORE_HASH}..${AFTER_HASH}" | while read -r line; do
  info "  commit: $line"
done

# ------------------------------------------------------------------------------
# Step 3 — Dependency audit
# ------------------------------------------------------------------------------
step "3/8 — Dependency audit"

deployment_dependencies_changed() {
  local deployed_hash="$1" changed_files
  if [[ -z "$deployed_hash" ]] || ! changed_files="$(git diff --name-only "$deployed_hash" "$AFTER_HASH")"; then
    return 0
  fi
  grep -qE '(^|/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$' <<< "$changed_files"
}

if [[ "$SKIP_AUDIT" == "true" ]]; then
  warn "Audit skipped via --skip-audit. Proceed with caution."
else
  if { [[ "$DEPLOY_BACKEND" == "true" ]] && deployment_dependencies_changed "$BACKEND_HASH"; } ||
     { [[ "$DEPLOY_FRONTEND" == "true" ]] && deployment_dependencies_changed "$WEB_HASH"; }
  then
    info "Dependency files changed or first deploy — running pnpm audit..."
    AUDIT_FILE="$(mktemp)"
    "$PNPM_BIN" audit --json >"$AUDIT_FILE" 2>/dev/null || true
    export DEPLOY_BACKEND DEPLOY_FRONTEND
    if ! node -e '
      const fs = require("fs");
      const allowed = new Set((process.env.DEPLOY_AUDIT_ALLOWLIST || "").split(",").filter(Boolean));
      const deployBackend = process.env.DEPLOY_BACKEND === "true";
      const deployFrontend = process.env.DEPLOY_FRONTEND === "true";
      // This script only deploys backend (backend/) and frontend (apps/web/).
      // Mobile (apps/mobile, e.g. expo/@xmldom) is never deployed from here,
      // so its advisories must not block a backend/frontend deploy.
      // A finding path looks like "backend>express>qs" or "apps__web>vitest".
      // The root importer is "." and is never deployed either: the root
      // package.json only carries mobile and tooling dependencies (expo,
      // react-native, turbo, typescript), so its advisories are mobile-only.
      function isRelevantPath(p) {
        if (p.startsWith("apps__mobile>") || p === "apps__mobile") return false;
        if (p === "." || p.startsWith(".>")) return false;
        if (deployBackend && !deployFrontend) {
          return !p.startsWith("apps__web>") && p !== "apps__web";
        }
        if (deployFrontend && !deployBackend) {
          return !p.startsWith("backend>") && p !== "backend";
        }
        return true;
      }
      let data;
      try {
        data = JSON.parse(fs.readFileSync(process.argv[process.argv.length - 1], "utf8"));
      } catch (err) {
        console.error("Audit JSON could not be parsed: " + err.message);
        process.exit(2);
      }
      const advisories = data.advisories ? Object.values(data.advisories) : [];
      const blocking = advisories.filter((a) => {
        if (allowed.has(a.github_advisory_id)) return false;
        if (a.severity !== "high" && a.severity !== "critical") return false;
        const paths = (a.findings || []).flatMap((f) => f.paths || []);
        return paths.some(isRelevantPath);
      });
      if (blocking.length > 0) {
        console.error(
          "Blocking advisories: " +
            blocking.map((a) => a.github_advisory_id + " (" + a.module_name + ")").join(", ")
        );
        process.exit(1);
      }
      console.log("Audit passed (" + advisories.length + " advisories checked).");
    ' "$AUDIT_FILE"
    then
      error "High severity vulnerabilities detected. Aborting deploy."
      rm -f "$AUDIT_FILE"
      exit 1
    fi
    rm -f "$AUDIT_FILE"
  else
    info "No dependency file changes detected. Skipping audit."
  fi
fi

# ------------------------------------------------------------------------------
# Step 4 — Install dependencies
# ------------------------------------------------------------------------------
step "4/8 — Installing dependencies"
DEPLOY_APPS=false
if [[ "$DEPLOY_BACKEND" == "true" || "$DEPLOY_FRONTEND" == "true" ]]; then
  DEPLOY_APPS=true
  "$PNPM_BIN" install --frozen-lockfile
fi

# ------------------------------------------------------------------------------
# Step 5 — Build
# ------------------------------------------------------------------------------
step "5/8 — Building applications"

if [[ "$DEPLOY_BACKEND" == "true" ]]; then
  ensure_backend_dependency_declared
fi

if [[ "$DEPLOY_APPS" == "true" ]]; then
  # The web build and backend both use the compiled workspace types. The
  # catalog export also needs compiled Infisical config and the Prisma client.
  info "Building shared package @radio/types..."
  "$PNPM_BIN" --filter "$TYPES_PACKAGE" run build

  info "Building shared package @radio/infisical-config..."
  "$PNPM_BIN" --filter "$INFISICAL_PACKAGE" run build

  info "Generating Prisma client..."
  "$PNPM_BIN" --filter "$BACKEND_PACKAGE" run prisma:generate
fi

if [[ "$DEPLOY_BACKEND" == "true" ]]; then
  if [[ -d "$BACKEND_DIR/dist" ]]; then
    BACKUP_BACKEND="$(mktemp -d)"
    save_path "$BACKEND_DIR/dist" "$BACKUP_BACKEND/dist"
  fi
  BACKEND_BUILD_STARTED=true
  info "Building backend..."
  "$PNPM_BIN" --filter "$BACKEND_PACKAGE" run build

  if [[ ! -d "$BACKEND_DIR/dist" ]] || [[ -z "$(ls -A "$BACKEND_DIR/dist")" ]]; then
    error "Backend build produced no artifacts."
    exit 1
  fi

  info "Applying database migrations..."
  MIGRATION_STARTED=true
  "$PNPM_BIN" --filter "$BACKEND_PACKAGE" run prisma:migrate:deploy

  BIBLE_DB="$BACKEND_DIR/prisma/dev.db"
  if [[ ! -f "$BIBLE_DB" ]] || [[ ! -s "$BIBLE_DB" ]]; then
    info "Bible database not found or empty — running seed..."
    "$PNPM_BIN" --filter "$BACKEND_PACKAGE" exec ts-node scripts/seed-bible.ts
  else
    info "Bible database already exists. Skipping seed."
  fi

  info "Seeding the published Bible translation..."
  "$PNPM_BIN" --filter "$BACKEND_PACKAGE" run seed:bible:published
fi

if [[ "$DEPLOY_FRONTEND" == "true" ]]; then
  # The export reads the seeded translation and writes only the web artifact.
  info "Exporting the catalog..."
  "$PNPM_BIN" --filter "$BACKEND_PACKAGE" run catalog:export

  prepare_frontend_directories
  WEB_RELEASE="$(mktemp -d "$FRONTEND_ROOT/releases/release.XXXXXXXX")"
  info "Building frontend release..."
  "$PNPM_BIN" --filter "$WEB_PACKAGE" run build --outDir "$WEB_RELEASE/site" --emptyOutDir
  finalize_frontend_release "$WEB_RELEASE" "$AFTER_HASH"
fi

# ------------------------------------------------------------------------------
# Step 6 — Nginx config
# ------------------------------------------------------------------------------
step "6/8 — Updating Nginx configuration"

if [[ "$DEPLOY_NGINX" == "true" ]]; then
  NGINX_BACKUP_DIR="$(mktemp -d)"
  save_path "$NGINX_CONF" "$NGINX_BACKUP_DIR/site"
  save_path "$NGINX_RADIO_DIR" "$NGINX_BACKUP_DIR/radio"
  save_path "$NGINX_GLOBAL_CONF" "$NGINX_BACKUP_DIR/global"
  save_path "$LEGACY_NGINX_SITE" "$NGINX_BACKUP_DIR/legacy"
  NGINX_UPDATE_STARTED=true

  # The old monolithic site references zones absent from the modular config.
  rm -f "$LEGACY_NGINX_SITE"
  [[ -f "$SCRIPTS_DIR/nginx/radio-global.conf" ]] && cp "$SCRIPTS_DIR/nginx/radio-global.conf" "$NGINX_GLOBAL_CONF"
  mkdir -p "$NGINX_RADIO_DIR"
  # cp -r only overwrites: a snippet or domain dropped from scripts/nginx/ would
  # survive here and keep being included by the entry point forever.
  rm -rf "$NGINX_RADIO_DIR/domains" "$NGINX_RADIO_DIR/snippets"
  cp -r "$SCRIPTS_DIR/nginx/domains" "$SCRIPTS_DIR/nginx/snippets" "$NGINX_RADIO_DIR/"
  cp "$SCRIPTS_DIR/nginx/radio-site.conf" "$NGINX_CONF"

  nginx -t && systemctl reload nginx || {
    error "Invalid Nginx configuration. Rolling back."
    exit 1
  }
else
  info "No Nginx changes detected. Skipping."
fi

# ------------------------------------------------------------------------------
# Step 7 — Permissions
# ------------------------------------------------------------------------------
step "7/8 — Applying permissions"
apply_permissions "$DEPLOY_BACKEND"

# ------------------------------------------------------------------------------
# Step 8 — Restart and health check
# ------------------------------------------------------------------------------
step "8/8 — Restarting backend and running health check"

if [[ "$DEPLOY_BACKEND" == "true" ]]; then
  BACKEND_RESTART_ATTEMPTED=true
  systemctl restart "$BACKEND_SERVICE"

  info "Waiting for health check..."
  if ! wait_for_backend; then
    error "Backend health check failed."
    exit 1
  fi
else
  info "Backend not targeted — skipping restart and health check."
fi

if command -v aide &>/dev/null && [[ -f /var/lib/aide/aide.db ]]; then
  info "Updating AIDE database..."
  aide --update 2>/dev/null \
    && mv /var/lib/aide/aide.db.new /var/lib/aide/aide.db \
    || warn "AIDE update failed. Next report may show file changes."
fi

if [[ "$DEPLOY_BACKEND" == "true" ]]; then
  BACKEND_HASH="$AFTER_HASH"
fi
if [[ "$DEPLOY_FRONTEND" == "true" ]]; then
  activate_frontend "$WEB_RELEASE"
  WEB_HASH="$AFTER_HASH"
fi
if [[ "$DEPLOY_NGINX" == "true" ]]; then
  NGINX_HASH="$AFTER_HASH"
fi

PENDING_STATE="$(mktemp "$DEPLOY_STATE_DIR/.commits.XXXXXX")"
printf '%s\n' "$BACKEND_HASH" "$WEB_HASH" "$NGINX_HASH" > "$PENDING_STATE"
# Once the verified commits are recorded, an interrupt must not restore old files.
trap '' INT TERM
mv -f -- "$PENDING_STATE" "$DEPLOY_STATE"
BACKEND_BUILD_STARTED=false
FRONTEND_ACTIVATION_STARTED=false
NGINX_UPDATE_STARTED=false

if [[ "$DEPLOY_FRONTEND" == "true" ]]; then
  prune_frontend_releases || warn "Could not prune old frontend files."
fi

DEPLOY_END="$(date '+%Y-%m-%d %H:%M:%S')"
echo "[$DEPLOY_START → $DEPLOY_END] SUCCESS (${BEFORE_HASH:0:8} → ${AFTER_HASH:0:8}) [targets: $(target_label)]" >> "$DEPLOY_LOG"

echo
echo -e "${GREEN}${BOLD}════════════════════════════════════════════════${NC}"
echo -e "${GREEN}${BOLD}  Deploy completed successfully${NC}"
echo -e "${GREEN}${BOLD}════════════════════════════════════════════════${NC}"
echo -e "  Targets : $(target_label)"
echo -e "  Commit  : ${BEFORE_HASH:0:8} → ${AFTER_HASH:0:8}"
echo -e "  Nginx   : $(systemctl is-active nginx)"
echo -e "  Backend : $(systemctl is-active "$BACKEND_SERVICE")"
echo -e "  Kokoro  : $(curl -sf --max-time 2 "$KOKORO_HEALTH_URL" >/dev/null && echo "active" || echo "inactive")"
echo -e "  Time    : $DEPLOY_END"
echo -e "  Log     : $DEPLOY_LOG"
echo
