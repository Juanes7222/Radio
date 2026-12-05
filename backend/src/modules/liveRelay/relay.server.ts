import { WebSocketServer, WebSocket } from "ws";
import type { IncomingMessage } from "http";
import type { Duplex } from "stream";
import jwt from "jsonwebtoken";
import { config } from "../../config";
import { logger } from "../../shared/logger/logger";
import { getAdminUserById, type AdminUserRecord } from "../auth/adminUsers.service";
import type { AdminSessionIdentity } from "../auth/auth.middleware";
import { effectivePermissions } from "../auth/permissions";
import {
  detachRelay,
  getRelaySessionUser,
  getRelayStatus,
  pushAudio,
  startRelay,
  stopRelayFromConnection,
  type RelayConnection,
} from "./relay.service";

const AUTH_TIMEOUT_MS = 10_000;
const MAX_CHUNK_BYTES = 256 * 1024;

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_CHUNK_BYTES });

function send(socket: WebSocket, payload: unknown): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

async function resolveUser(token: string): Promise<{ user: AdminUserRecord; session: AdminSessionIdentity }> {
  let decoded: { sub?: string; tv?: number; exp?: number };
  try {
    decoded = jwt.verify(token, config.jwt.secret) as typeof decoded;
  } catch {
    throw new Error("Token inválido o expirado");
  }
  if (!decoded.sub) throw new Error("Sesión anterior, vuelve a iniciar sesión");
  const user = await getAdminUserById(decoded.sub);
  if (!user || !user.isActive) throw new Error("Cuenta desactivada");
  if (decoded.tv !== undefined && decoded.tv !== user.tokenVersion) {
    throw new Error("Sesión revocada, vuelve a iniciar sesión");
  }
  const perms = effectivePermissions(user.role, user.permissions);
  if (!perms.includes("live") && !perms.includes("streaming")) {
    throw new Error("No tienes permiso para transmitir en vivo");
  }
  return {
    user,
    session: { sub: user.id, tv: user.tokenVersion, expiresAt: decoded.exp === undefined ? undefined : decoded.exp * 1000 },
  };
}

/**
 * Handles HTTP upgrade for GET /live-relay on the main HTTP server, so the
 * browser relay works on the same origin (and behind nginx) with no extra port.
 */
export function handleLiveUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
}

wss.on("connection", (socket: WebSocket) => {
  const controller = new AbortController();
  let connection: RelayConnection | null = null;
  let authenticating = false;

  const closeRevoked = () => {
    controller.abort();
    send(socket, { type: "error", message: "Sesión de transmisión revocada o expirada" });
    socket.close(1008, "session revoked");
  };

  const authTimer = setTimeout(() => {
    if (!connection) {
      send(socket, { type: "error", message: "Autenticación requerida" });
      socket.close(1008, "auth required");
    }
  }, AUTH_TIMEOUT_MS);

  async function handleMessage(raw: Buffer | string, isBinary: boolean): Promise<void> {
    if (isBinary) {
      if (!connection) {
        socket.close(1008, "not authenticated");
        return;
      }
      const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as string);
      if (chunk.length > MAX_CHUNK_BYTES) return;
      try {
        pushAudio(connection, chunk);
      } catch {
        send(socket, { type: "error", message: "No se pudo enviar audio" });
      }
      return;
    }

    let message: unknown;
    try {
      message = JSON.parse(raw.toString()) as unknown;
    } catch {
      send(socket, { type: "error", message: "Mensaje inválido" });
      return;
    }

    if (!message || typeof message !== "object" || !("type" in message)) {
      send(socket, { type: "error", message: "Mensaje inválido" });
      return;
    }

    if (message.type === "auth") {
      if (connection || authenticating) return;
      if (!("token" in message) || typeof message.token !== "string" || !message.token) {
        send(socket, { type: "error", message: "Falta el token" });
        return;
      }
      authenticating = true;
      try {
        const { user, session } = await resolveUser(message.token);
        if (socket.readyState !== WebSocket.OPEN) return;
        connection = { session, signal: controller.signal, onRevoked: closeRevoked };
        clearTimeout(authTimer);
        send(socket, { type: "authed", email: user.email, relay: getRelayStatus() });
      } catch (err) {
        send(socket, {
          type: "error",
          message: err instanceof Error ? err.message : "No autorizado",
        });
        socket.close(1008, "unauthorized");
      }
      return;
    }

    if (!connection) {
      socket.close(1008, "not authenticated");
      return;
    }
    const owner = connection;
    const user = await getRelaySessionUser(owner.session);
    if (socket.readyState !== WebSocket.OPEN) return;
    if (!user) {
      closeRevoked();
      return;
    }

    if (message.type === "start") {
      if (!("streamerUsername" in message) || typeof message.streamerUsername !== "string") {
        send(socket, { type: "error", message: "DJ requerido" });
        return;
      }
      try {
        const status = await startRelay(owner, {
          streamerUsername: message.streamerUsername,
          override: "override" in message && message.override === true,
        });
        send(socket, { type: "live", relay: status });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        logger.warn("LiveRelayServer", "Inicio rechazado", { admin: user.email, detail });
        send(socket, { type: "error", message: detail });
      }
      return;
    }

    if (message.type === "stop") {
      try {
        const status = stopRelayFromConnection(owner);
        send(socket, { type: "stopped", relay: status });
      } catch (err: unknown) {
        send(socket, {
          type: "error",
          message: err instanceof Error ? err.message : "No se pudo detener",
        });
      }
      return;
    }

    if (message.type === "ping") {
      send(socket, { type: "pong", relay: getRelayStatus() });
      return;
    }
  }

  socket.on("message", (raw: Buffer | string, isBinary: boolean) => {
    void handleMessage(raw, isBinary).catch((err: unknown) => {
      logger.error("LiveRelayServer", "Error procesando mensaje", { error: String(err) });
      socket.close(1011, "message processing failed");
    });
  });

  socket.on("close", () => {
    clearTimeout(authTimer);
    controller.abort();
    if (connection) detachRelay(connection);
  });

  socket.on("error", (err) => {
    logger.error("LiveRelayServer", "Socket error", { error: err.message });
  });
});
