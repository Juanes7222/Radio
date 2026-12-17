#!/usr/bin/env bash

FRONTEND_ROOT="$(realpath -m -- "$DEPLOY_DIR/frontend")"
FRONTEND_CURRENT="$FRONTEND_ROOT/current"
FRONTEND_HEALTH_URL="${FRONTEND_HEALTH_URL:-https://lavozverdad.com/}"

prepare_frontend_directories() {
  install -d -m 755 "$FRONTEND_ROOT" "$FRONTEND_ROOT/releases" "$FRONTEND_ROOT/activations"
}

frontend_asset() {
  find "$1/assets/" -maxdepth 1 -type f -name '*.js' -size +0c -printf '/assets/%f\n' -quit
}

finalize_frontend_release() {
  local release="$1" commit="$2" asset
  asset="$(frontend_asset "$release/site")" || return 1
  if [[ ! -s "$release/site/index.html" || -z "$asset" ]]; then
    error "Frontend build must include index.html and a JavaScript asset."
    return 1
  fi
  printf '%s\n' "$commit" > "$release/commit" || return 1
  chmod -R u=rwX,go=rX "$release"
}

select_frontend_activation() {
  local activation="$1" next_link="$FRONTEND_ROOT/.current.next"
  rm -f -- "$next_link" && ln -s -- "$activation" "$next_link" &&
    mv -Tf -- "$next_link" "$FRONTEND_CURRENT"
}

publish_frontend() {
  local release="$1" previous_site="$2" activation
  activation="$(mktemp -d "$FRONTEND_ROOT/activations/activation.XXXXXXXX")" || return 1
  chmod 755 "$activation" && ln -s -- "$release/site" "$activation/site" || return 1
  if [[ -n "$previous_site" ]]; then
    ln -s -- "$previous_site" "$activation/previous" || return 1
  fi
  select_frontend_activation "$activation"
}

adopt_legacy_frontend() {
  local commit="$1" release
  if [[ -L "$FRONTEND_CURRENT" || ! -s "$FRONTEND_DIR/dist/index.html" ]]; then
    return 0
  fi
  prepare_frontend_directories || return 1
  release="$(mktemp -d "$FRONTEND_ROOT/releases/release.XXXXXXXX")" || return 1
  cp -a -- "$FRONTEND_DIR/dist" "$release/site" && finalize_frontend_release "$release" "$commit" &&
    publish_frontend "$release" ""
}

check_frontend_http() {
  local site="$FRONTEND_CURRENT/site" url="${FRONTEND_HEALTH_URL%/}" asset
  asset="$(frontend_asset "$site")" || return 1
  [[ -n "$asset" ]] || return 1
  local options=(--fail --silent --show-error --max-time 5 --noproxy '*' --resolve lavozverdad.com:443:127.0.0.1)
  curl "${options[@]}" "$url/" | cmp -s -- "$site/index.html" - || return 1
  curl "${options[@]}" "$url$asset" | cmp -s -- "$site$asset" -
}

wait_for_frontend() {
  local attempt
  for attempt in 1 2 3 4 5; do
    if check_frontend_http; then
      return 0
    fi
    if [[ "$attempt" != 5 ]]; then
      sleep 1
    fi
  done
  return 1
}

prune_frontend_releases() {
  local active previous activation directory
  activation="$(readlink -e -- "$FRONTEND_CURRENT")" || return 1
  active="$(readlink -e -- "$activation/site")" || return 1
  previous=""
  if [[ -L "$activation/previous" ]]; then
    previous="$(readlink -e -- "$activation/previous")" || return 1
  fi
  for directory in "$FRONTEND_ROOT"/activations/activation.*; do
    if [[ "$directory" != "$activation" ]]; then
      rm -rf -- "$directory" || return 1
    fi
  done
  for directory in "$FRONTEND_ROOT"/releases/release.*; do
    if [[ "$directory/site" != "$active" && "$directory/site" != "$previous" ]]; then
      rm -rf -- "$directory" || return 1
    fi
  done
}
