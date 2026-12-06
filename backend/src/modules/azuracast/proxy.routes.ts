import axios from "axios";
import type { AdminPermission } from "@radio/types";
import { Router, type Request, type Response } from "express";
import { config } from "../../config";
import { logger } from "../../shared/logger/logger";
import { getBogotaDateString } from "../../shared/utils/date";
import { requireAuth, requirePermission } from "../auth/auth.middleware";
import { hasPermission } from "../auth/permissions";
import { categorizeSchedule, filterVisibleSchedule } from "../schedule/categorizer.service";
import {
  fetchFromAzuraCast,
  isConnectionError,
  rewriteInternalUrls,
  type ProxyRequest,
  type ProxyResult,
} from "./proxy.service";

const router = Router();

function toProxyRequest(req: Request): ProxyRequest {
  return {
    method: req.method,
    headers: req.headers,
    query: req.query,
    body: req.body,
  };
}

async function proxyToAzuraCast(
  req: Request,
  res: Response,
  azuracastPath: string,
  transform?: (data: unknown) => unknown | Promise<unknown>
): Promise<void> {
  try {
    const { status, data } = await fetchFromAzuraCast(toProxyRequest(req), azuracastPath, transform);
    res.status(status).json(data);
  } catch (err) {
    sendProxyError(res, err);
  }
}

/**
 * Maps AzuraCast failures to client responses. Kept as a small HTTP
 * helper so all proxy endpoints share the same error contract.
 */
function sendProxyError(res: Response, err: unknown): void {
  if (isConnectionError(err)) {
    logger.warn("AzuraProxy", "AzuraCast not available, responding 502");
    res.status(502).json({ error: "AzuraCast not available yet" });
    return;
  }

  if (axios.isAxiosError(err) && err.response) {
    res.status(err.response.status).json(err.response.data);
    return;
  }

  logger.error("AzuraProxy", "Proxy error", {
    error: err instanceof Error ? err.message : String(err),
  });
  res.status(502).json({ error: "Error de conexión con AzuraCast" });
}

export { sendProxyError };
export type { ProxyResult };

const stationOperations: ReadonlyArray<{
  path: RegExp;
  methods: readonly string[];
  permission: AdminPermission;
}> = [
  { path: /^(status|listeners)$/, methods: ["GET"], permission: "dashboard" },
  { path: /^(backend\/skip|restart)$/, methods: ["POST"], permission: "dashboard" },
  { path: /^playlists$/, methods: ["GET", "POST"], permission: "playlists" },
  { path: /^playlist\/[0-9]+$/, methods: ["GET", "PUT", "DELETE"], permission: "playlists" },
  { path: /^playlist\/[0-9]+\/order$/, methods: ["GET", "PUT"], permission: "playlists" },
  { path: /^playlist\/[0-9]+\/toggle$/, methods: ["PUT"], permission: "playlists" },
  { path: /^playlist\/[0-9]+\/clone$/, methods: ["POST"], permission: "playlists" },
  { path: /^files(\/directories)?$/, methods: ["GET"], permission: "playlists" },
  { path: /^file\/[A-Za-z0-9_-]{1,128}$/, methods: ["GET", "PUT"], permission: "playlists" },
  { path: /^requests$/, methods: ["GET"], permission: "requests" },
  { path: /^request\/[A-Za-z0-9_-]{1,128}$/, methods: ["DELETE"], permission: "requests" },
  { path: /^streamers$/, methods: ["GET", "POST"], permission: "streaming" },
  { path: /^streamer\/[0-9]+$/, methods: ["DELETE"], permission: "streaming" },
];

/**
 * Admin schedule needs the same enrichment as the public schedule:
 * default week range, visible-category filtering and category assignment,
 * plus URL rewriting. Without this, `GET /admin-api/station/schedule?now=…`
 * hits AzuraCast with an unsupported `now` param and returns empty.
 */
router.get("/station/schedule", requireAuth, requirePermission("schedule"), (req, res) => {
  // Allow the frontend to omit start/end — default to the Bogotá week.
  if (!req.query.start || !req.query.end) {
    req.query.start = getBogotaDateString(0);
    req.query.end = getBogotaDateString(6);
  }
  // Drop legacy `now` param that AzuraCast ignores and that would poison the cache key.
  if (req.query.now) delete req.query.now;

  void proxyToAzuraCast(req, res, `/api/station/${config.azuracast.stationId}/schedule`, async (d) => {
    const filtered = await filterVisibleSchedule(Array.isArray(d) ? d : []);
    const categorized = await categorizeSchedule(filtered as unknown[]);
    // Rebuild public URL for rewrite (mirrors public.routes buildPublicUrl)
    const host = req.headers["x-forwarded-host"] ?? req.headers.host ?? "";
    const protocol = req.headers["x-forwarded-proto"] ?? "https";
    const publicUrl = `${protocol}://${host}`;
    return rewriteInternalUrls(categorized, publicUrl);
  });
});

router.all("/station/*", requireAuth, (req, res) => {
  const path = ((req.params as Record<string, string>)[0] ?? "").replace(/\/$/, "");
  const method = req.method === "HEAD" ? "GET" : req.method;
  const operation = /[^A-Za-z0-9_/-]/.test(path)
    ? undefined
    : stationOperations.find((entry) => entry.path.test(path) && entry.methods.includes(method));
  const isPlaylistListRead = path === "playlists" && method === "GET";
  const session = req.session;
  const allowed = session && operation && (
    hasPermission(session.role, session.permissions, operation.permission) ||
    (isPlaylistListRead && hasPermission(session.role, session.permissions, "upload"))
  );
  if (!allowed) {
    res.status(403).json({ error: "No tienes permiso para esta operación" });
    return;
  }

  const host = req.headers["x-forwarded-host"] ?? req.headers.host ?? "";
  const protocol = req.headers["x-forwarded-proto"] ?? "https";
  const publicUrl = `${protocol}://${host}`;
  void proxyToAzuraCast(req, res, `/api/station/${config.azuracast.stationId}/${path}`, (d) =>
    rewriteInternalUrls(d, publicUrl)
  );
});

router.get("/nowplaying", requireAuth, (req, res) => {
  const host = req.headers["x-forwarded-host"] ?? req.headers.host ?? "";
  const protocol = req.headers["x-forwarded-proto"] ?? "https";
  const publicUrl = `${protocol}://${host}`;
  void proxyToAzuraCast(req, res, `/api/nowplaying/${config.azuracast.stationId}`, (d) =>
    rewriteInternalUrls(d, publicUrl)
  );
});

export default router;
