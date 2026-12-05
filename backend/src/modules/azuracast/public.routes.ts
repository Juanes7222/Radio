import axios from "axios";
import type { Readable } from "node:stream";
import { Router, type Request, type Response } from "express";
import { config } from "../../config";
import { logger } from "../../shared/logger/logger";
import { getBogotaDateString } from "../../shared/utils/date";
import { normalizeSearch } from "../../shared/utils/sanitize";
import { SEARCH_DEFAULT_PAGE_SIZE, SEARCH_MAX_PAGE_SIZE } from "../../shared/constants";
import {
  categorizeSchedule,
  categoryToSummary,
  filterVisibleSchedule,
  getVisibleCategories,
} from "../schedule/categorizer.service";
import {
  fetchFromAzuraCast,
  getAllRequestableSongs,
  isConnectionError,
  rewriteInternalUrls,
  searchRequestableSongs,
  type ProxyRequest,
} from "./proxy.service";
import { sendProxyError } from "./proxy.routes";

const router = Router();

// Short-lived in-memory TTL cache. Protects AzuraCast from polling storms
// (e.g. many mobile clients losing their SSE at once) without going stale.
// 5s is the floor at which a fallback poll from a 10s client still hits the
// cache rather than reaching AzuraCast. Raising it does not make now-playing
// noticeably stale: the realtime SSE pushes every song change immediately, and
// this cache only backs the polling fallback.
const NOWPLAYING_CACHE_TTL_MS = 5_000;
const SCHEDULE_CACHE_TTL_MS = 60_000;

interface TimedCacheEntry {
  data: unknown;
  expiresAt: number;
}

const nowPlayingCache = new Map<string, TimedCacheEntry>();
const scheduleCache = new Map<string, TimedCacheEntry>();
const scheduleCategoriesCache = new Map<string, TimedCacheEntry>();
const SCHEDULE_CATEGORIES_KEY = "__all__";

function readCache(cache: Map<string, TimedCacheEntry>, key: string): unknown | undefined {
  const entry = cache.get(key);
  if (entry && entry.expiresAt > Date.now()) return entry.data;
  cache.delete(key);
  return undefined;
}

function writeCache(cache: Map<string, TimedCacheEntry>, key: string, data: unknown, ttlMs: number): void {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

function toProxyRequest(req: Request): ProxyRequest {
  return {
    method: req.method,
    headers: req.headers,
    query: req.query,
    body: req.body,
  };
}

function buildPublicUrl(req: Request): string {
  const host = req.headers["x-forwarded-host"] ?? req.headers["host"] ?? "";
  const protocol = req.headers["x-forwarded-proto"] ?? "https";
  return `${protocol}://${host}`;
}

router.get("/nowplaying", async (req, res) => {
  const publicUrl = buildPublicUrl(req);

  const cached = readCache(nowPlayingCache, publicUrl);
  if (cached !== undefined) {
    return res.status(200).json(cached);
  }

  try {
    const { status, data } = await fetchFromAzuraCast(
      toProxyRequest(req),
      `/api/nowplaying/${config.azuracast.stationId}`,
      (d) => rewriteInternalUrls(d, publicUrl)
    );
    if (status === 404) {
      return res.status(200).json({
        station: null,
        listeners: { total: 0, unique: 0, current: 0 },
        live: { is_live: false, streamer_name: null, broadcast_start: null, art: null },
        now_playing: null,
        playing_next: null,
        song_history: [],
      });
    }
    if (status === 200) {
      writeCache(nowPlayingCache, publicUrl, data, NOWPLAYING_CACHE_TTL_MS);
    }
    res.status(status).json(data);
  } catch (err) {
    sendProxyError(res, err);
  }
});

router.get("/search", async (req, res) => {
  const publicUrl = buildPublicUrl(req);

  try {
    const requestedPage = typeof req.query.page === "string" ? Number(req.query.page) : 1;
    const requestedSize = typeof req.query.per_page === "string" ? Number(req.query.per_page) : SEARCH_DEFAULT_PAGE_SIZE;
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const perPage = Number.isSafeInteger(requestedSize) && requestedSize > 0
      ? Math.min(SEARCH_MAX_PAGE_SIZE, requestedSize)
      : SEARCH_DEFAULT_PAGE_SIZE;
    const search = typeof req.query.search === "string" ? normalizeSearch(req.query.search) : "";
    const discovery = !search && req.query.sort === "discovery";

    const allSongs = await getAllRequestableSongs(toProxyRequest(req), discovery);
    const result = searchRequestableSongs(allSongs, search, page, perPage);

    res.status(200).json(rewriteInternalUrls(result, publicUrl));
  } catch (err) {
    if (isConnectionError(err)) {
      return res.status(502).json({ error: "AzuraCast not available yet" });
    }
    if (axios.isAxiosError(err) && err.response) {
      return res.status(err.response.status).json(err.response.data);
    }
    logger.error("AzuraProxy", "Search error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return res.status(502).json({ error: "Error de conexión con AzuraCast" });
  }
});

router.get("/schedule", async (req, res) => {
  const publicUrl = buildPublicUrl(req);

  if (!req.query.start || !req.query.end) {
    req.query.start = getBogotaDateString(0);
    req.query.end = getBogotaDateString(6);
  }

  const cacheKey = `${publicUrl}|${req.query.start}|${req.query.end}`;
  const cached = readCache(scheduleCache, cacheKey);
  if (cached !== undefined) {
    return res.status(200).json(cached);
  }

  try {
    const { status, data } = await fetchFromAzuraCast(
      toProxyRequest(req),
      `/api/station/${config.azuracast.stationId}/schedule`,
      async (d) => {
        const filtered = await filterVisibleSchedule(Array.isArray(d) ? d : []);
        const categorized = await categorizeSchedule(filtered as unknown[]);
        return rewriteInternalUrls(categorized, publicUrl);
      }
    );
    if (status === 200) {
      writeCache(scheduleCache, cacheKey, data, SCHEDULE_CACHE_TTL_MS);
    }
    res.status(status).json(data);
  } catch (err) {
    sendProxyError(res, err);
  }
});

router.get("/schedule/categories", async (_req, res) => {
  const cached = readCache(scheduleCategoriesCache, SCHEDULE_CATEGORIES_KEY);
  if (cached !== undefined) {
    return res.status(200).json(cached);
  }

  try {
    const categories = await getVisibleCategories();
    const data = categories.map(categoryToSummary);
    writeCache(scheduleCategoriesCache, SCHEDULE_CATEGORIES_KEY, data, SCHEDULE_CACHE_TTL_MS);
    res.status(200).json(data);
  } catch (err) {
    logger.error("ScheduleCategories", "Error fetching schedule categories", {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: "Error al obtener las categorías de programación" });
  }
});

function cleanArtId(artId: string): string {
  return artId.replace(/-\d+\.\w+$/, "").replace(/\.\w+$/, "").split("-")[0] ?? artId;
}

const ART_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"]);

function isPublicStationId(value: string): boolean {
  return value.length > 0 && value.length <= 128 && !/[^A-Za-z0-9_-]/.test(value);
}

router.get("/station/:stationId/art/:artId", async (req, res) => {
  const { stationId, artId } = req.params;
  if (!isPublicStationId(stationId) || artId.length > 160 || !/^[A-Za-z0-9]/.test(artId) || /[^A-Za-z0-9_.-]/.test(artId)) {
    res.status(404).end();
    return;
  }

  // Older clients may use the numeric station ID in the artwork URL.
  const configuredStation = encodeURIComponent(config.azuracast.stationId);
  const variants = new Set([artId, cleanArtId(artId), artId.split(".")[0] ?? artId]);
  for (const candidate of variants) {
    try {
      const response = await axios<Readable>({
        method: "GET",
        url: `${config.azuracast.url}/api/station/${configuredStation}/art/${candidate}`,
        responseType: "stream",
        timeout: 15_000,
        maxRedirects: 0,
        validateStatus: () => true,
      });
      if (response.status === 404) {
        response.data.destroy();
        continue;
      }
      const contentType = response.headers["content-type"];
      const mime = typeof contentType === "string" ? contentType.split(";")[0].trim().toLowerCase() : "";
      if (response.status !== 200 || !ART_IMAGE_TYPES.has(mime)) {
        response.data.destroy();
        res.status(502).end();
        return;
      }
      res.setHeader("Content-Type", mime);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.once("close", () => response.data.destroy());
      response.data.once("error", () => res.destroy());
      response.data.pipe(res);
      return;
    } catch (err) {
      logger.warn("AzuraArt", "Error proxying station art", { code: axios.isAxiosError(err) ? err.code : undefined });
      res.status(502).end();
      return;
    }
  }
  res.status(404).end();
});

router.post("/requests/:songId", (req, res) => {
  const { songId } = req.params;
  if (!isPublicStationId(songId)) {
    res.status(400).json({ error: "Identificador de canción inválido" });
    return;
  }
  void sendProxyRequestWithRewrite(
    { method: "POST", headers: {}, query: {}, useStationApiKey: false },
    res,
    `/api/station/${config.azuracast.stationId}/request/${songId}`,
    buildPublicUrl(req)
  );
});

router.post("/station/nowplaying/update", (req, res) => {
  const secret = req.headers["x-webhook-secret"] ?? "";
  if (!secret || secret !== config.webhook.secret) {
    return res.status(403).json({ error: "Invalid Webhook secret" });
  }
  const publicUrl = buildPublicUrl(req);
  void sendProxyRequestWithRewrite(toProxyRequest(req), res, `/api/station/${config.azuracast.stationId}/nowplaying/update`, publicUrl);
});

async function sendProxyRequestWithRewrite(request: ProxyRequest, res: Response, path: string, publicUrl: string): Promise<void> {
  try {
    const { status, data } = await fetchFromAzuraCast(
      request,
      path,
      (d) => rewriteInternalUrls(d, publicUrl)
    );
    res.status(status).json(data);
  } catch (err) {
    sendProxyError(res, err);
  }
}

export default router;
