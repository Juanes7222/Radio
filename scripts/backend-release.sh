#!/usr/bin/env bash

BACKEND_RELEASES="$(realpath -m -- "$DEPLOY_DIR/backend-releases")"
BACKEND_CURRENT="$BACKEND_DIR/dist"
BACKEND_PREVIOUS="$BACKEND_RELEASES/previous"
BACKEND_LEGACY_DIST="$BACKEND_DIR/dist.pre-releases"

link_legacy_data() {
  local source="$1" target="$2"
  if [[ -L "$source" && $(readlink -- "$source") == "$target" ]]; then
    return 0
  fi
  if [[ -e "$source" || -L "$source" ]]; then
    if [[ -e "$source.pre-releases" || -L "$source.pre-releases" ]]; then
      error "Cannot preserve $source. Its .pre-releases copy already exists."
      return 1
    fi
    mv -T -- "$source" "$source.pre-releases" || return 1
  fi
  ln -s -- "$target" "$source"
}

prepare_backend_state() {
  local legacy_db="$BACKEND_DIR/prisma/dev.db" staging
  [[ ! -f "$BACKEND_STATE_READY" ]] || return 0
  install -d -m 755 /etc/radio "$(dirname "$BACKEND_STATE_DIR")" "$BACKEND_DIR/prisma" "$BACKEND_DIR/data" "$BACKEND_DIR/backend"
  if [[ ! -f "$BACKEND_ENV_FILE" ]]; then
    local legacy_env=/dev/null pending_env
    if [[ -f "$BACKEND_DIR/.env" ]]; then
      legacy_env="$BACKEND_DIR/.env"
    fi
    pending_env="$(mktemp /etc/radio/.backend-env.XXXXXXXX)"
    install -o root -g "$SERVICE_USER" -m 640 "$legacy_env" "$pending_env"
    mv -Tf -- "$pending_env" "$BACKEND_ENV_FILE"
  fi

  if [[ ! -d "$BACKEND_STATE_DIR" ]]; then
    staging="$(mktemp -d "${BACKEND_STATE_DIR}.import.XXXXXXXX")"
    BACKEND_IMPORT="$staging"
    mkdir -p "$staging/database" "$staging/storage" "$staging/data"
    if [[ -s "$legacy_db" ]]; then
      sqlite3 "$legacy_db" ".backup '$staging/database/radio.sqlite'"
      [[ "$(sqlite3 "$staging/database/radio.sqlite" 'PRAGMA integrity_check;')" == "ok" ]]
      [[ "$(sqlite3 "$legacy_db" 'PRAGMA wal_checkpoint(TRUNCATE);')" == '0|'* ]]
      rm -f -- "$legacy_db-wal" "$legacy_db-shm"
    fi
    if [[ -d "$BACKEND_DIR/storage" ]]; then
      cp -a -- "$BACKEND_DIR/storage/." "$staging/storage/"
    fi
    if [[ -d "$BACKEND_DIR/backend/storage" ]]; then
      cp -a -- "$BACKEND_DIR/backend/storage/." "$staging/storage/"
    fi
    if [[ -d "$BACKEND_DIR/data/worker-releases" ]]; then
      cp -a -- "$BACKEND_DIR/data/worker-releases" "$staging/data/"
    fi
    if [[ -f "$DEPLOY_DIR/live-state.json" ]]; then
      cp -a -- "$DEPLOY_DIR/live-state.json" "$staging/data/"
    fi
    touch "$staging/.imported"
    chown -R "$SERVICE_USER:$SERVICE_USER" "$staging"
    chmod 750 "$staging"
    mv -T -- "$staging" "$BACKEND_STATE_DIR"
  fi
  if [[ ! -f "$BACKEND_STATE_DIR/.imported" ]]; then
    error "Persistent backend directory already exists without a Radio data handoff."
    return 1
  fi

  # Legacy entry points must see the same files if the first activation falls back.
  link_legacy_data "$legacy_db" "$BACKEND_SQLITE"
  link_legacy_data "$BACKEND_DIR/storage" "$BACKEND_STATE_DIR/storage"
  link_legacy_data "$BACKEND_DIR/backend/storage" "$BACKEND_STATE_DIR/storage"
  link_legacy_data "$BACKEND_DIR/data/worker-releases" "$BACKEND_STATE_DIR/data/worker-releases"
  link_legacy_data "$DEPLOY_DIR/live-state.json" "$BACKEND_STATE_DIR/data/live-state.json"
  prepare_backend_data_permissions
  touch "$BACKEND_STATE_READY"
}

backend_db_environment() {
  if [[ -f "$BACKEND_STATE_READY" ]]; then
    export DATABASE_URL="file:$BACKEND_SQLITE" DOTENV_CONFIG_PATH="$BACKEND_ENV_FILE"
  else
    export DATABASE_URL="file:$BACKEND_DIR/prisma/dev.db" DOTENV_CONFIG_PATH="$BACKEND_DIR/.env"
  fi
}

build_backend_release() {
  local release="$1" commit="$2" workspace="$1/workspace"
  mkdir -m 755 "$workspace"
  git archive "$commit" package.json pnpm-lock.yaml pnpm-workspace.yaml patches \
    backend/package.json backend/tsconfig.json backend/prisma.config.ts backend/prisma backend/src backend/scripts \
    packages/types packages/infisical-config |
    tar -xf - -C "$workspace"
  chmod 755 "$release"
  chown -hR radio-deploy:radio-deploy "$workspace"
  (
    cd "$workspace"
    as_builder "$PNPM_BIN" --filter "$BACKEND_PACKAGE..." install --frozen-lockfile --package-import-method=copy
    as_builder "$PNPM_BIN" --filter "$TYPES_PACKAGE" run build
    as_builder "$PNPM_BIN" --filter "$INFISICAL_PACKAGE" run build
    as_builder "$PNPM_BIN" --filter "$BACKEND_PACKAGE" run build
  )
  chown -hR root:root "$workspace"
  chmod -R a+rX,go-w "$workspace"
  [[ -s "$workspace/backend/dist/index.js" && -s "$workspace/backend/dist/run-backup.js" ]]
  printf '%s\n' "$commit" > "$release/commit"
  printf '%s\n' \
    "DATABASE_URL=file:$BACKEND_SQLITE" \
    "DOTENV_CONFIG_PATH=$BACKEND_ENV_FILE" \
    "RADIO_STORAGE_DIR=$BACKEND_STATE_DIR/storage" \
    "RADIO_DATA_DIR=$BACKEND_STATE_DIR/data" \
    "BACKUP_SCRIPT_PATH=$SCRIPTS_DIR/radio-backup.sh" \
    "RADIO_BACKEND_RELEASE=$(basename -- "$release")" > "$workspace/backend/.radio-release.env"
  chmod 755 "$release"
}

backend_schema_revision() {
  if [[ ! -s "$BACKEND_SQLITE" ]]; then
    echo uninitialized
    return
  fi
  local schema migrations="" has_migrations
  schema="$(sqlite3 -readonly "$BACKEND_SQLITE" "SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type, name;")" || return 1
  has_migrations="$(sqlite3 -readonly "$BACKEND_SQLITE" "SELECT COUNT(*) FROM sqlite_schema WHERE name = '_prisma_migrations';")" || return 1
  if [[ "$has_migrations" == 1 ]]; then
    migrations="$(sqlite3 -readonly "$BACKEND_SQLITE" 'SELECT migration_name, checksum, finished_at IS NOT NULL, rolled_back_at IS NOT NULL FROM _prisma_migrations ORDER BY migration_name, started_at;')" || return 1
  fi
  printf '%s\n' "$schema" "$migrations" | sha256sum | cut -d ' ' -f 1
}

backend_release_for_dist() {
  local dist="$1" release="${1%/workspace/backend/dist}"
  if [[ "$dist" != "$release" && "$release" == "$BACKEND_RELEASES"/releases/release.* && -f "$release/commit" ]]; then
    printf '%s\n' "$release"
  fi
}

select_backend_path() {
  local target="$1" selector="$2" next="$2.next"
  rm -f -- "$next" && ln -s -- "$target" "$next" && mv -Tf -- "$next" "$selector"
}

prune_backend_releases() {
  local dist active previous="" release
  dist="$(readlink -e -- "$BACKEND_CURRENT")" || return 1
  active="$(backend_release_for_dist "$dist")"
  [[ -n "$active" ]] || return 1
  if [[ -L "$BACKEND_PREVIOUS" ]]; then
    dist="$(readlink -e -- "$BACKEND_PREVIOUS")" || return 1
    previous="$(backend_release_for_dist "$dist")"
  fi
  for release in "$BACKEND_RELEASES"/releases/release.*; do
    if [[ "$release" != "$active" && "$release" != "$previous" ]]; then
      rm -rf -- "$release" || return 1
    fi
  done
}
