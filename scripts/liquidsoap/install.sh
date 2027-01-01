#!/usr/bin/env bash
set -Eeuo pipefail

CLOCK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$CLOCK_DIR/../lib.sh"

station=""
container=azuracast
mode=activate
wait_seconds=300
while (( $# )); do
  case "$1" in
    --station) station="${2:?Indica el identificador de la estación}"; shift 2 ;;
    --container) container="${2:?Indica el nombre del contenedor}"; shift 2 ;;
    --wait-seconds) wait_seconds="${2:?Indica el tiempo de espera}"; shift 2 ;;
    --prepare-only|--dry-run)
      [[ "$mode" == activate ]] || { error "Usa solo uno de --prepare-only y --dry-run."; exit 1; }
      if [[ "$1" == --prepare-only ]]; then mode=prepare; else mode=dry_run; fi
      shift ;;
    -h|--help)
      printf '%s\n' "Uso: sudo bash scripts/liquidsoap/install.sh --station <estación> [--container <nombre>] [--wait-seconds <segundos>] [--prepare-only | --dry-run]"
      exit 0 ;;
    *) error "Opción desconocida $1"; exit 1 ;;
  esac
done

[[ "$station" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_-]*$ && "$container" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*$ &&
   "$wait_seconds" =~ ^(0|[1-9][0-9]{0,3})$ && "$wait_seconds" -le 3600 ]] ||
  { error "Indica una estación, un contenedor y una espera entre 0 y 3600 segundos."; exit 1; }
require_root
for tool in docker node flock; do
  command -v "$tool" >/dev/null || { error "Falta $tool en el servidor."; exit 1; }
done
if [[ "$mode" != dry_run ]]; then
  for tool in systemctl setfacl nsenter ss curl ffmpeg ffprobe; do
    command -v "$tool" >/dev/null || { error "Falta $tool en el servidor."; exit 1; }
  done
  acquire_deployment_lock
fi

umask 077
work=$(mktemp -d)
inside=""
runtime_pending=false
cleanup() {
  if [[ "$runtime_pending" == true ]]; then
    local current_hash
    current_hash=$(docker exec "$container" sha256sum "$liquidsoap_config" 2>/dev/null || true)
    if [[ "${current_hash%% *}" == "$candidate_hash" ]]; then
      replace_config previous.liq || warn "No se pudo restaurar el archivo previo de Liquidsoap."
    fi
  fi
  if [[ "$inside" =~ ^/tmp/radio-clock\.[a-zA-Z0-9]+$ ]]; then
    docker exec "$container" rm -rf -- "$inside" >/dev/null 2>&1 || true
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

inside=$(docker exec "$container" mktemp -d /tmp/radio-clock.XXXXXXXX)
[[ "$inside" =~ ^/tmp/radio-clock\.[a-zA-Z0-9]+$ ]]
docker cp "$CLOCK_DIR/configure.php" "$container:$inside/configure.php"
docker cp "$CLOCK_DIR/locutor.liq" "$container:$inside/locutor.liq"
az_config() { docker exec "$container" php "$inside/configure.php" "$1" "$station" "$inside"; }

keep_backup() {
  local root=/var/lib/radio/locutor-install
  install -d -m 0700 "$root"
  backup=$(mktemp -d "$root/run.XXXXXXXX")
  for file in plan.json previous.liq validation.log; do
    if docker cp "$container:$inside/$file" "$backup/$file" 2>/dev/null; then
      chmod 0600 "$backup/$file"
    fi
  done
  info "Respaldo privado de la instalación en $backup"
}

if ! az_config plan >"$work/plan.json"; then
  if [[ "$mode" != dry_run ]]; then keep_backup; fi
  exit 1
fi
read_plan() {
  node -e 'const p=require(process.argv[1]);const x=p[process.argv[2]];if(x===undefined)process.exit(1);process.stdout.write(String(x))' "$work/plan.json" "$1"
}

station_id=$(read_plan id)
container_bridge=$(read_plan bridge)
liquidsoap_config=$(read_plan config)
program=$(read_plan program)
harbor_port=$(read_plan port)
original_hash=$(read_plan configHash)
has_config=$(read_plan hasConfig)
same_file=$(read_plan sameFile)
same_section=$(read_plan sameSection)

docker inspect --format '{{json .Mounts}}' "$container" >"$work/mounts.json"
host_station=$(node - "$work/mounts.json" "$container_bridge" <<'JS'
const fs = require("node:fs");
const path = require("node:path");
const station = path.dirname(process.argv[3]);
const mounts = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const mount = mounts.filter(({Destination}) => station === Destination || station.startsWith(Destination + "/"))
  .sort((a, b) => b.Destination.length - a.Destination.length)[0];
if (!mount?.RW || !["bind", "volume"].includes(mount.Type)) {
  throw new Error("El directorio de la estación debe estar en un volumen local de Docker con escritura.");
}
const root = fs.realpathSync(mount.Source);
const host = fs.realpathSync(path.join(root, path.relative(mount.Destination, station)));
if (host !== root && !host.startsWith(root + "/")) throw new Error("La estación sale del volumen compartido.");
process.stdout.write(host);
JS
)
host_bridge="$host_station/locutor"
target=/var/azuracast/stations/1/locutor
[[ "$host_bridge" =~ ^/[a-zA-Z0-9/._-]+$ && ! -L "$host_bridge" && -d "$host_station/config" ]] ||
  { error "Ruta del volumen de la estación no válida."; exit 1; }
info "Estación $station_id validada con el Liquidsoap del contenedor $container"
info "Carpeta compartida $host_bridge"
[[ "$mode" != dry_run ]] || exit 0

backup=""
if [[ "$same_file" != true || "$same_section" != true ]]; then
  keep_backup
  [[ -s "$backup/plan.json" ]] || { error "No se pudo guardar el respaldo de la estación."; exit 1; }
  [[ "$has_config" != true || -s "$backup/previous.liq" ]] ||
    { error "No se pudo respaldar la configuración activa."; exit 1; }
fi

service_user=$(systemctl show "$BACKEND_SERVICE" -p User --value)
[[ "$service_user" =~ ^[a-z_][a-z0-9_-]*$ && "$service_user" != root ]] ||
  { error "Instala primero el servicio del backend con su usuario dedicado."; exit 1; }
uid=$(stat -c %u "$host_station/config")
if [[ ! -d "$host_bridge" ]]; then
  install -d -m 2770 -o "$uid" -g "$(id -gn "$service_user")" "$host_bridge"
fi
setfacl -m "u:$service_user:rwx,u:$uid:rwx,d:u:$service_user:rwx,d:u:$uid:rwx" "$host_bridge"
if [[ ! -d "$target" ]]; then install -d -m 0750 "$target"; fi
drop_in="/etc/systemd/system/$BACKEND_SERVICE.service.d/40-locutor-bridge.conf"
install -d -m 0755 "$(dirname "$drop_in")"
printf '[Unit]\nRequiresMountsFor=%s\n\n[Service]\nBindPaths=%s:%s\nEnvironment=LOCUTOR_BRIDGE_DIR=%s\n' \
  "$host_bridge" "$host_bridge" "$target" "$target" > "$work/drop-in"

backend_running=false
systemctl is-active --quiet "$BACKEND_SERVICE" && backend_running=true

backend_mount() {
  local pid host_inode backend_inode
  pid=$(systemctl show "$BACKEND_SERVICE" -p MainPID --value) || return 1
  [[ "$pid" =~ ^[0-9]+$ && "$pid" -gt 1 ]] || return 1
  host_inode=$(stat -Lc '%d:%i' "$host_bridge") || return 1
  backend_inode=$(nsenter -t "$pid" -m -- runuser -u "$service_user" -- stat -Lc '%d:%i' "$target") || return 1
  [[ "$host_inode" == "$backend_inode" ]] || return 1
  nsenter -t "$pid" -m -- runuser -u "$service_user" -- test -w "$target" || return 1
  printf '%s' "$pid"
}

restart_backend() {
  systemctl restart "$BACKEND_SERVICE" || return 1
  for attempt in {1..20}; do
    if curl -fsS --max-time 3 "${HEALTH_URL:-http://127.0.0.1:3000/health}" >/dev/null 2>&1 &&
       backend_mount >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

if ! cmp -s "$work/drop-in" "$drop_in"; then
  if [[ -e "$drop_in" ]]; then cp -p "$drop_in" "$work/drop-in.before"; fi
  install -m 0644 "$work/drop-in" "$drop_in"
  backend_ready=true
  if ! systemctl daemon-reload; then
    backend_ready=false
  elif [[ "$backend_running" == true ]] && ! restart_backend; then
    backend_ready=false
  fi
  if [[ "$backend_ready" != true ]]; then
    if [[ -f "$work/drop-in.before" ]]; then
      install -m 0644 "$work/drop-in.before" "$drop_in"
    else
      rm -f -- "$drop_in"
    fi
    systemctl daemon-reload
    if [[ "$backend_running" == true ]]; then systemctl restart "$BACKEND_SERVICE"; fi
    error "No se pudo montar el enlace en el backend. Se restauró su configuración."
    exit 1
  fi
fi

verify_bridge() {
  local pid
  pid=$(backend_mount) || return 1
  nsenter -t "$pid" -m -- runuser -u "$service_user" -- node - "$target/state.json" <<'JS'
const fs = require("node:fs");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const read = () => JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
(async () => {
  const first = read();
  await delay(1500);
  const second = read();
  if (typeof second.live !== "boolean" || !Number.isFinite(first.now) || !Number.isFinite(second.now) ||
      second.now <= first.now || Math.abs(Date.now() - second.now * 1000) > 3500) process.exitCode = 1;
})().catch(() => { process.exitCode = 1; });
JS
}

az_config save
if [[ "$same_file" == true ]] && verify_bridge; then
  az_config confirm
  info "El backend ya lee state.json y Liquidsoap lo actualiza."
  exit 0
fi
if [[ "$mode" == prepare ]]; then
  info "Configuración guardada. Ejecuta el instalador sin --prepare-only para activarla."
  exit 0
fi
if [[ "$has_config" != true ]]; then
  warn "AzuraCast aún no ha generado la configuración de esta estación. La activación queda pendiente."
  exit 3
fi
if [[ "$backend_running" != true ]] || ! backend_mount >/dev/null; then
  warn "El backend no puede usar todavía el volumen compartido. La activación queda pendiente."
  exit 3
fi

if [[ -z "$backup" ]]; then keep_backup; fi
http_port=$(docker exec "$container" sh -c '
  for port in "${AZURACAST_HTTP_PORT:-80}" 80 8080; do
    case "$port" in ""|*[!0-9]*) continue;; esac
    if curl -fsS --max-time 2 "http://127.0.0.1:$port/api/nowplaying/$1" >/dev/null 2>&1; then
      printf "%s" "$port"; exit 0
    fi
  done
  exit 1
' sh "$station_id") || { warn "No se pudo consultar el estado local de AzuraCast. La activación queda pendiente."; exit 3; }
container_pid=$(docker inspect --format '{{.State.Pid}}' "$container")
check_air() {
  docker exec "$container" curl -fsS --max-time 4 "http://127.0.0.1:$http_port/api/nowplaying/$station_id" >"$work/now.json" || return 1
  docker exec "$container" curl -fsS --max-time 4 "http://127.0.0.1:$http_port/api/station/$station_id/schedule?rows=30" >"$work/schedule.json" || return 1
  if (( harbor_port > 0 )); then
    local peers
    peers=$(nsenter -t "$container_pid" -n -- ss -Htn state established "( sport = :$harbor_port )") || return 1
    [[ -z "$peers" ]] || { printf '%s\n' "Hay una conexión de DJ activa." >&2; return 1; }
  fi
  node --experimental-strip-types "$CLOCK_DIR/check-air.mts" "$work/plan.json" "$work/now.json" "$work/schedule.json"
}

replace_config() {
  docker exec "$container" sh -eu -c '
    temp=$(mktemp "$(dirname "$2")/.radio-clock.XXXXXXXX")
    if ! (cp "$1" "$temp" && chown --reference="$2" "$temp" &&
          chmod --reference="$2" "$temp" && mv -fT "$temp" "$2"); then
      rm -f -- "$temp"
      exit 1
    fi
  ' sh "$inside/$1" "$liquidsoap_config"
}

deadline=$((SECONDS + wait_seconds))
ready=false
verified_at=$SECONDS
az_config verify
while true; do
  remaining=$(check_air 2>"$work/blocked") || remaining=""
  if [[ "$remaining" =~ ^[0-9]+$ && "$remaining" -le 12 ]]; then
    if (( SECONDS - verified_at >= 12 )); then
      az_config verify
      verified_at=$SECONDS
      remaining=$(check_air 2>"$work/blocked") || remaining=""
    fi
    if [[ "$remaining" =~ ^[0-9]+$ && "$remaining" -le 3 ]]; then
      ready=true
      break
    fi
  fi
  if (( SECONDS >= deadline )); then break; fi
  if [[ "$remaining" =~ ^[0-9]+$ && "$remaining" -le 9 ]]; then sleep 1; else sleep 3; fi
done
if [[ "$ready" != true ]]; then
  warn "La activación queda pendiente de una transición segura. $(cat "$work/blocked")"
  exit 3
fi

live_hash=$(docker exec "$container" sha256sum "$liquidsoap_config")
[[ "${live_hash%% *}" == "$original_hash" ]] ||
  { error "El archivo activo cambió durante la instalación."; exit 1; }
candidate_hash=$(docker exec "$container" sha256sum "$inside/candidate.liq")
candidate_hash="${candidate_hash%% *}"
runtime_pending=true
replace_config candidate.liq
remaining=$(check_air 2>"$work/blocked") || remaining=""
if [[ ! "$remaining" =~ ^[0-9]+$ || "$remaining" -gt 3 ]]; then
  warn "La transición cambió antes de recargar. La activación queda pendiente."
  exit 3
fi
runtime_pending=false
if ! docker exec "$container" supervisorctl restart "$program"; then
  service_status=$(docker exec "$container" supervisorctl status "$program" || true)
  if [[ "$service_status" =~ [[:space:]](FATAL|BACKOFF|EXITED|STOPPED)([[:space:]]|$) ]]; then
    replace_config previous.liq
    az_config restore
    docker exec "$container" supervisorctl start "$program" || true
  fi
  error "Liquidsoap no confirmó la recarga. Revisa el proceso $program y el respaldo."
  exit 1
fi

for attempt in {1..20}; do
  if verify_bridge; then
    az_config confirm
    info "Locutor activo. El backend lee un state.json actualizado por Liquidsoap."
    exit 0
  fi
  sleep 2
done
error "Liquidsoap está recargado, pero todavía no se verifica state.json desde el backend."
exit 1
