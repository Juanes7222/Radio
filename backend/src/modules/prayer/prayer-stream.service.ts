import type { Response } from "express";
import { randomUUID } from "crypto";
import { hasCurrentSessionPermission, type AdminSessionIdentity } from "../auth/auth.middleware";

const clients = new Map<Response, AdminSessionIdentity>();
const tickets = new Map<string, { session: AdminSessionIdentity; expiresAt: number }>();

const TICKET_TTL_MS = 30_000;
const HEARTBEAT_INTERVAL_MS = 30_000;

let heartbeat: ReturnType<typeof setInterval> | null = null;

function removeClient(client: Response): void {
  clients.delete(client);
  if (heartbeat && clients.size === 0) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
}

async function sendToCurrentClients(message: string): Promise<void> {
  await Promise.all([...clients].map(async ([client, session]) => {
    const authorized = await hasCurrentSessionPermission(session, "prayer");
    if (!clients.has(client) || client.destroyed || client.writableEnded) return;
    if (!authorized) {
      removeClient(client);
      client.end();
      return;
    }
    try {
      client.write(message);
    } catch {
      removeClient(client);
      client.destroy();
    }
  }));
}

function ensureHeartbeat(): void {
  if (heartbeat) return;
  heartbeat = setInterval(() => {
    void sendToCurrentClients(":heartbeat\n\n");
  }, HEARTBEAT_INTERVAL_MS);
}

function pruneExpiredTickets(): void {
  const now = Date.now();
  for (const [ticket, { expiresAt }] of tickets) {
    if (expiresAt <= now) tickets.delete(ticket);
  }
}

export function issueStreamTicket(session: AdminSessionIdentity): { ticket: string; expiresInMs: number } {
  pruneExpiredTickets();
  const ticket = randomUUID();
  tickets.set(ticket, { session, expiresAt: Date.now() + TICKET_TTL_MS });
  return { ticket, expiresInMs: TICKET_TTL_MS };
}

export function consumeStreamTicket(ticket: string | null): AdminSessionIdentity | null {
  if (!ticket) return null;
  const entry = tickets.get(ticket);
  tickets.delete(ticket);
  return entry && entry.expiresAt > Date.now() ? entry.session : null;
}

export function openPrayerStream(res: Response, session: AdminSessionIdentity): void {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 5000\n\n");

  clients.set(res, session);
  res.once("close", () => removeClient(res));
  ensureHeartbeat();
}

export function broadcastPrayerCreated(payload: { id: string; name: string }): Promise<void> {
  return sendToCurrentClients(`event: prayer_created\ndata: ${JSON.stringify(payload)}\n\n`);
}
