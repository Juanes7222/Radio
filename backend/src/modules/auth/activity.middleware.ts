import type { RequestHandler } from "express";
import { logger } from "../../shared/logger/logger";

const writes = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const sections = new Set([
  "users", "djs", "station", "upload", "live", "locutor", "youtube", "workers",
  "schedule-categories", "notification-programs", "devices", "telemetry", "rotations",
  "programs", "bumpers", "notices", "jobs", "backups", "health", "settings",
  "prayer", "feedback", "maintenance",
]);
const stationResources = new Set([
  "playlist", "playlists", "file", "files", "request", "streamer", "streamers", "restart",
]);

function stationOperation(resource: string, action: string, operation: string): string {
  if (resource === "backend" && action === "skip") return "/backend/skip";
  if (resource === "playlist" && ["toggle", "order", "clone"].includes(operation)) {
    return "/playlist/" + operation;
  }
  return stationResources.has(resource) ? "/" + resource : "";
}

/** Only log known categories and matched route templates, never request values. */
export const logAdminActivity: RequestHandler = (req, res, next) => {
  const [, area, resource, action, subAction] = req.path.split("/");
  const section = req.baseUrl === "/api/prayer" ? "prayer" : area;
  if (writes.has(req.method) && sections.has(section) && !req.path.endsWith("/events/ticket")) {
    res.once("finish", () => {
      if (!req.session) return;
      const route: unknown = req.route?.path;
      const template = typeof route === "string" && route !== "/" ? route : "";
      const operation = section === "station" ? stationOperation(resource, action, subAction) : template;
      logger.info("AdminActivity", `${req.method} ${section}${operation} · HTTP ${res.statusCode}`, {
        operatorId: req.session.sub,
        status: res.statusCode,
      });
    });
  }
  next();
};
