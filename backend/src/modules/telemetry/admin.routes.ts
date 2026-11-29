import { Router, type Request, type Response } from "express";
import { requireAuth, requirePermission } from "../auth/auth.middleware";
import { AppError } from "../../shared/errors/app-error";
import { logger } from "../../shared/logger/logger";
import { readSnapshot, setErrorResolved } from "./telemetry.service";
import {
  parseErrorFilters,
  parseErrorId,
  parseResolvedFlag,
  parseWindowDays,
} from "./telemetry.utils";

export const telemetryAdminRouter = Router();

function respondWithError(res: Response, err: unknown, fallback: string): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  logger.error("Telemetry", fallback, {
    error: err instanceof Error ? err.message : String(err),
  });
  res.status(500).json({ error: fallback });
}

// Reads device activity, so it shares the permission of the devices section
// instead of adding a new one to the RBAC catalog for a single read endpoint.
telemetryAdminRouter.get(
  "/",
  requireAuth,
  requirePermission("devices"),
  async (req: Request, res: Response) => {
    try {
      const windowDays = parseWindowDays(req.query.days);
      const errorFilters = parseErrorFilters({
        platform: req.query.platform,
        appVersion: req.query.appVersion,
        status: req.query.status,
      });

      res.json(await readSnapshot(windowDays, errorFilters));
    } catch (err) {
      respondWithError(res, err, "Error al leer la telemetria");
    }
  }
);

// Resolution state is a triage note, not a deletion: the grouped failure and
// its occurrences stay available for the record.
telemetryAdminRouter.patch(
  "/errors/:id",
  requireAuth,
  requirePermission("devices"),
  async (req: Request, res: Response) => {
    try {
      const id = parseErrorId(req.params.id);
      const resolved = parseResolvedFlag(req.body);

      res.json(await setErrorResolved(id, resolved));
    } catch (err) {
      respondWithError(res, err, "Error al actualizar el fallo");
    }
  }
);
