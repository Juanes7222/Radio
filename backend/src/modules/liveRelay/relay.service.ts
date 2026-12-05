import { spawn, type ChildProcess } from "child_process";
import { config } from "../../config";
import { logger } from "../../shared/logger/logger";
import { getMyAssignments, findStreamer } from "../djs/dj.service";
import type { AdminUserRecord } from "../auth/adminUsers.service";
import { getCurrentAdminSessionUser, type AdminSessionIdentity } from "../auth/auth.middleware";
import { effectivePermissions } from "../auth/permissions";

export interface RelayStart {
  streamerUsername: string;
  override?: boolean;
}

export interface RelayStatus {
  active: boolean;
  streamerUsername: string | null;
  adminEmail: string | null;
  startedAt: string | null;
  bytesReceived: number;
}

export interface RelayConnection {
  session: AdminSessionIdentity;
  signal: AbortSignal;
  onRevoked: () => void;
}

interface ActiveRelay {
  streamerUsername: string;
  adminUserId: string;
  adminEmail: string;
  session: AdminSessionIdentity;
  owner: RelayConnection | null;
  override: boolean;
  proc: ChildProcess;
  startedAt: Date;
  bytesReceived: number;
  lastChunkAt: number;
  slotTimer: NodeJS.Timeout;
  sessionTimer: NodeJS.Timeout;
  detachedAt: number | null;
  graceTimer: NodeJS.Timeout | null;
}

let active: ActiveRelay | null = null;
let ffmpegChecked: boolean | null = null;

function checkFfmpeg(): Promise<boolean> {
  if (ffmpegChecked !== null) return Promise.resolve(ffmpegChecked);
  return new Promise((resolve) => {
    const probe = spawn(config.live.ffmpegPath, ["-version"]);
    probe.on("error", () => {
      ffmpegChecked = false;
      resolve(false);
    });
    probe.on("exit", (code) => {
      ffmpegChecked = code === 0;
      resolve(ffmpegChecked);
    });
    setTimeout(() => {
      if (ffmpegChecked === null) {
        ffmpegChecked = false;
        try {
          probe.kill();
        } catch {
          // ignore
        }
        resolve(false);
      }
    }, 5000);
  });
}

function resolveIcecastTarget(): { host: string; port: number; mount: string } {
  const fromEnv = config.live.icecastHost;
  let host = fromEnv;
  if (!host) {
    for (const candidate of [config.azuracast.publicUrl, config.azuracast.url]) {
      try {
        host = new URL(candidate).hostname;
        if (host) break;
      } catch {
        // try next candidate
      }
    }
  }
  if (!host) throw new Error("Sin host Icecast: define LIVE_ICECAST_HOST");
  const mount = config.live.icecastMount || `/${config.azuracast.stationId}`;
  return { host, port: config.live.icecastPort, mount };
}

function canOverride(user: AdminUserRecord): boolean {
  if (user.role === "SUPERADMIN") return true;
  if (user.role === "ADMIN") {
    return effectivePermissions(user.role, user.permissions).includes("streaming");
  }
  return false;
}

export function canStopAnyRelay(user: Pick<AdminUserRecord, "role" | "permissions">): boolean {
  return canOverride(user as AdminUserRecord);
}

function hasLiveAccess(user: AdminUserRecord): boolean {
  const perms = effectivePermissions(user.role, user.permissions);
  return perms.includes("live") || perms.includes("streaming");
}

export async function getRelaySessionUser(session: AdminSessionIdentity): Promise<AdminUserRecord | null> {
  const user = await getCurrentAdminSessionUser(session);
  return user && hasLiveAccess(user) ? user : null;
}

export function getRelayStatus(): RelayStatus {
  if (!active) {
    return { active: false, streamerUsername: null, adminEmail: null, startedAt: null, bytesReceived: 0 };
  }
  return {
    active: true,
    streamerUsername: active.streamerUsername,
    adminEmail: active.adminEmail,
    startedAt: active.startedAt.toISOString(),
    bytesReceived: active.bytesReceived,
  };
}

export function isRelayActive(): boolean {
  return active !== null;
}

/**
 * Starts a live relay: browser audio -> ffmpeg -> Icecast as the DJ source.
 * Throws with a user-facing (Spanish) message when the start is denied.
 */
export async function startRelay(connection: RelayConnection, input: RelayStart): Promise<RelayStatus> {
  const user = await getRelaySessionUser(connection.session);
  connection.signal.throwIfAborted();
  if (!user) throw new Error("No tienes permiso para transmitir en vivo");
  if (active) {
    // Reconexión del mismo DJ dentro de la ventana de gracia: reatacha.
    if (
      active.adminUserId === user.id &&
      active.session.tv === connection.session.tv &&
      active.streamerUsername.toLowerCase() === input.streamerUsername.trim().toLowerCase() &&
      active.detachedAt !== null
    ) {
      if (active.override && !canOverride(user)) throw new Error("Solo un admin puede transmitir fuera de franja");
      if (active.session.expiresAt !== undefined && Date.now() >= active.session.expiresAt) {
        stopRelay("Sesión expirada");
        throw new Error("La sesión de la transmisión expiró");
      }
      active.owner = connection;
      active.session = connection.session;
      if (active.graceTimer) clearTimeout(active.graceTimer);
      active.graceTimer = null;
      active.detachedAt = null;
      logger.info("LiveRelay", "DJ reatachado tras reconexión", {
        streamer: active.streamerUsername,
      });
      return getRelayStatus();
    }
    if (active.adminUserId === user.id) throw new Error("Ya tienes una transmisión activa");
    throw new Error(`Otro DJ está en vivo (${active.streamerUsername})`);
  }

  const override = input.override === true && canOverride(user);
  if (input.override === true && !canOverride(user)) {
    throw new Error("Solo un admin puede transmitir fuera de franja");
  }

  const streamerUsername = input.streamerUsername.trim();
  if (!streamerUsername) throw new Error("DJ requerido");

  if (!override) {
    const mine = await getMyAssignments(user.id);
    const assignment = mine.rows.find(
      (r) => r.streamerUsername.toLowerCase() === streamerUsername.toLowerCase() && r.isActive
    );
    if (!assignment) throw new Error("Ese DJ no está asignado a tu cuenta");
    if (!assignment.inSlot) throw new Error("Fuera de tu franja asignada");
  }

  if (!(await checkFfmpeg())) {
    throw new Error("Transmisión no disponible en el servidor (ffmpeg ausente)");
  }

  const streamer = await findStreamer(streamerUsername);
  if (!streamer) throw new Error("No se encontró el DJ en AzuraCast");
  if (!streamer.isActive) throw new Error("Ese DJ está desactivado en AzuraCast");
  const password = config.live.streamerPasswords.get(streamer.username.toLowerCase()) ?? streamer.password;
  if (!password) throw new Error("La credencial de emisión de este DJ no está configurada");

  const currentUser = await getRelaySessionUser(connection.session);
  connection.signal.throwIfAborted();
  if (!currentUser || (override && !canOverride(currentUser))) {
    throw new Error("No tienes permiso para transmitir en vivo");
  }
  if (active) throw new Error("Ya hay una transmisión activa");

  const target = resolveIcecastTarget();
  // FFmpeg's Icecast protocol requires a named mount. Liquidsoap accepts a source PUT at its root mount.
  const rootMount = target.mount === "/";
  const protocol = rootMount ? "http" : "icecast";
  const sourceUrl = `${protocol}://${encodeURIComponent(streamer.username)}:${encodeURIComponent(
    password
  )}@${target.host}:${target.port}${target.mount}`;

  const args = [
    "-hide_banner",
    "-loglevel",
    "warning",
    "-i",
    "pipe:0",
    "-vn",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "128k",
    "-f",
    "mp3",
    ...(rootMount ? ["-method", "PUT", "-auth_type", "basic", "-content_type", "audio/mpeg", "-chunked_post", "0"] : []),
    sourceUrl,
  ];
  const proc = spawn(config.live.ffmpegPath, args, { stdio: ["pipe", "ignore", "pipe"] });
  let checkingSession = false;

  const relay: ActiveRelay = {
    streamerUsername: streamer.username,
    adminUserId: user.id,
    adminEmail: user.email,
    session: connection.session,
    owner: connection,
    override,
    proc,
    startedAt: new Date(),
    bytesReceived: 0,
    lastChunkAt: Date.now(),
    slotTimer: setInterval(() => {
      void enforceSlot(relay);
    }, 30_000),
    sessionTimer: setInterval(() => {
      if (checkingSession) return;
      checkingSession = true;
      void enforceSession(relay).finally(() => { checkingSession = false; });
    }, 2500),
    detachedAt: null,
    graceTimer: null,
  };

  // FFmpeg may include the authenticated Icecast URL in its diagnostics.
  proc.stderr?.resume();
  proc.on("exit", (code) => {
    logger.warn("LiveRelay", "ffmpeg terminó", {
      code,
      streamer: relay.streamerUsername,
    });
    if (active === relay) {
      active = null;
      clearInterval(relay.slotTimer);
      clearInterval(relay.sessionTimer);
      if (relay.graceTimer) clearTimeout(relay.graceTimer);
    }
  });
  proc.on("error", (err) => {
    logger.error("LiveRelay", "No se pudo iniciar ffmpeg", { error: err.message });
    if (active === relay) {
      active = null;
      clearInterval(relay.slotTimer);
      clearInterval(relay.sessionTimer);
      if (relay.graceTimer) clearTimeout(relay.graceTimer);
    }
  });

  const maxMs = config.live.maxSessionMinutes * 60_000;
  setTimeout(() => {
    if (active === relay) {
      logger.info("LiveRelay", "Sesión detenida por duración máxima", {
        streamer: relay.streamerUsername,
      });
      stopRelay("Duración máxima alcanzada");
    }
  }, maxMs).unref?.();

  active = relay;
  logger.info("LiveRelay", "Transmisión iniciada", {
    streamer: relay.streamerUsername,
    admin: relay.adminEmail,
    override,
  });
  return getRelayStatus();
}

async function enforceSlot(relay: ActiveRelay): Promise<void> {
  if (relay.override || active !== relay) return;
  try {
    const mine = await getMyAssignments(relay.adminUserId);
    if (active !== relay) return;
    const assignment = mine.rows.find(
      (r) => r.streamerUsername.toLowerCase() === relay.streamerUsername.toLowerCase()
    );
    if (!assignment || !assignment.isActive || !assignment.inSlot) {
      logger.info("LiveRelay", "Franja terminada, deteniendo transmisión", {
        streamer: relay.streamerUsername,
      });
      stopRelay("Tu franja terminó");
    }
  } catch (err) {
    logger.error("LiveRelay", "Error verificando franja", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function enforceSession(relay: ActiveRelay): Promise<void> {
  const session = relay.session;
  const user = await getRelaySessionUser(session);
  if (active !== relay || relay.session !== session) return;
  if (!user || (relay.override && !canOverride(user))) {
    revokeRelay(relay);
  }
}

function revokeRelay(relay: ActiveRelay): void {
  relay.proc.stdin?.destroy();
  stopRelay("Sesión de transmisión revocada o expirada");
  try {
    relay.proc.kill("SIGTERM");
  } catch {
    // The process may already have exited.
  }
  relay.owner?.onRevoked();
}

export function pushAudio(connection: RelayConnection, chunk: Buffer): void {
  if (!active || active.owner !== connection || connection.signal.aborted) return;
  if (connection.session.expiresAt !== undefined && Date.now() >= connection.session.expiresAt) {
    revokeRelay(active);
    return;
  }
  if (!active.proc.stdin || active.proc.stdin.destroyed) return;
  active.bytesReceived += chunk.length;
  active.lastChunkAt = Date.now();
  const ok = active.proc.stdin.write(chunk);
  if (!ok) {
    active.proc.stdin.once("drain", () => undefined);
  }
}

/** Marks the caller's relay as detached: ffmpeg keeps running for the grace window. */
export function detachRelay(connection: RelayConnection): void {
  const relay = active;
  if (!relay || relay.owner !== connection) return;
  relay.owner = null;
  relay.detachedAt = Date.now();
  const graceMs = config.live.reconnectGraceSeconds * 1000;
  relay.graceTimer = setTimeout(() => {
    if (active === relay && relay.detachedAt !== null) {
      logger.info("LiveRelay", "Ventana de reconexión agotada", {
        streamer: relay.streamerUsername,
      });
      stopRelay("Desconexión prolongada");
    }
  }, graceMs);
  relay.graceTimer.unref();
}

export function stopRelayFromConnection(connection: RelayConnection): RelayStatus {
  if (active && active.owner !== connection) {
    throw new Error("Esa conexión no es propietaria de la transmisión");
  }
  return stopRelay("Detenida por el DJ");
}

/** Stops the active relay owned by this user (or any, for admins). */
export function stopRelay(reason = "Detenida", requesterId?: string): RelayStatus {
  if (!active) return getRelayStatus();
  if (requesterId && active.adminUserId !== requesterId) {
    throw new Error("Esa transmisión pertenece a otro usuario");
  }
  const relay = active;
  active = null;
  clearInterval(relay.slotTimer);
  clearInterval(relay.sessionTimer);
  if (relay.graceTimer) clearTimeout(relay.graceTimer);
  try {
    relay.proc.stdin?.end();
  } catch {
    // ignore
  }
  setTimeout(() => {
    try {
      if (!relay.proc.killed) relay.proc.kill("SIGTERM");
    } catch {
      // ignore
    }
  }, 3000).unref?.();
  logger.info("LiveRelay", "Transmisión detenida", {
    streamer: relay.streamerUsername,
    reason,
    bytes: relay.bytesReceived,
  });
  return getRelayStatus();
}
