import { Router, type NextFunction, type Request, type Response } from "express";
import { isDiagnosticError } from "@radio/types";
import { AppError } from "../../shared/errors/app-error";
import { logger } from "../../shared/logger/logger";
import { requireInstallation } from "../devices/installationAuth";
import { recordActivity, recordError, recordErrorReport } from "./telemetry.service";
import {
  isValidDeviceId,
  normalizeAppVersion,
  normalizePlatform,
  parseConsentedErrorReport,
} from "./telemetry.utils";

export const telemetryPublicRouter = Router();

const WRITE_WINDOW_MS = 60_000;
const MAX_OPENS_PER_WINDOW = 20;
const MAX_ERRORS_PER_WINDOW = 20;
const MAX_REPORTS_PER_WINDOW = 10;
const LIMITERS_PURGE_THRESHOLD = 1000;

interface WriteWindow {
  count: number;
  resetAt: number;
}

function respondError(res: Response, err: unknown, context: string): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  logger.error("Telemetry", context, {
    error: err instanceof Error ? err.message : String(err),
  });
  res.status(500).json({ error: "Error del servidor" });
}

/**
 * Per-process limit for public telemetry writes. Authenticated routes can key
 * by installation so listeners behind a carrier IP do not share their quota.
 */
function createWriteLimiter(maxPerWindow: number, useDeviceId = true) {
  const windows = new Map<string, WriteWindow>();

  function purgeExpired(now: number): void {
    for (const [key, window] of windows) {
      if (window.resetAt <= now) windows.delete(key);
    }
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (windows.size > LIMITERS_PURGE_THRESHOLD) purgeExpired(now);

    const body = req.body as { deviceId?: unknown } | undefined;
    const key = useDeviceId && isValidDeviceId(body?.deviceId) ? body.deviceId : (req.ip ?? "unknown");
    const current = windows.get(key);

    if (!current || current.resetAt <= now) {
      windows.set(key, { count: 1, resetAt: now + WRITE_WINDOW_MS });
      next();
      return;
    }

    if (current.count >= maxPerWindow) {
      res.status(429).json({ error: "Demasiadas solicitudes, intenta más tarde." });
      return;
    }

    current.count += 1;
    next();
  };
}

const openLimiter = createWriteLimiter(MAX_OPENS_PER_WINDOW);
const errorLimiter = createWriteLimiter(MAX_ERRORS_PER_WINDOW);
const reportLimiter = createWriteLimiter(MAX_REPORTS_PER_WINDOW, false);

telemetryPublicRouter.post("/report", reportLimiter, async (req, res) => {
  const report = parseConsentedErrorReport(req.body);
  if (!report) {
    res.status(400).json({ error: "El informe de fallo o su autorización no son válidos." });
    return;
  }

  try {
    await recordErrorReport(report);
    res.status(204).end();
  } catch (err) {
    respondError(res, err, "Error recording individual app failure");
  }
});

telemetryPublicRouter.use((req, res, next) => {
  if (requireInstallation(req, res, req.body?.deviceId)) next();
});

telemetryPublicRouter.post("/open", openLimiter, async (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;

  if (!isValidDeviceId(body?.deviceId)) {
    res.status(400).json({ error: "deviceId invalido" });
    return;
  }

  try {
    await recordActivity({
      deviceId: body.deviceId.trim(),
      appVersion: normalizeAppVersion(body?.appVersion),
      platform: normalizePlatform(body?.platform),
    });
    res.status(204).end();
  } catch (err) {
    respondError(res, err, "Error recording app open");
  }
});

telemetryPublicRouter.post("/error", errorLimiter, async (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;
  if (!isValidDeviceId(body?.deviceId) || !isDiagnosticError(body?.category)) {
    res.status(400).json({ error: "Diagnóstico no válido." });
    return;
  }

  try {
    await recordError({
      deviceId: body.deviceId,
      category: body.category,
      appVersion: normalizeAppVersion(body?.appVersion),
      platform: normalizePlatform(body?.platform),
    });
    res.status(204).end();
  } catch (err) {
    respondError(res, err, "Error recording app failure");
  }
});
