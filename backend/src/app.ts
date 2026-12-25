import { logAdminActivity } from "./modules/auth/activity.middleware";
import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import { errorHandler } from "./shared/errors/error-handler";
import authRouter from "./modules/auth/auth.routes";
import usersRouter from "./modules/auth/users.routes";
import djRouter from "./modules/djs/dj.routes";
import proxyRouter from "./modules/azuracast/proxy.routes";
import publicRouter from "./modules/azuracast/public.routes";
import uploadRouter from "./modules/azuracast/upload.routes";
import webhookRouter from "./modules/webhook/webhook.routes";
import panelRouter from "./modules/azuracast/panel.routes";
import liveStatusRouter from "./modules/live/live.routes";
import liveAdminRouter from "./modules/live/live.admin.routes";
import bibleRouter from "./modules/bible/bible.routes";
import locutorRouter from "./modules/locutor/locutor.routes";
import announcementRouter from "./modules/locutor/announcement.routes";
import youtubeRouter from "./modules/youtube/youtube.routes";
import youtubeAdminRouter from "./modules/youtube/youtube.admin.routes";
import workerAdminRouter from "./modules/workers/workerAdmin.routes";
import { workerCredentialsRouter } from "./modules/workers/workerCredentials.routes";
import releasesRouter from "./modules/workers/releases.routes";
import prayerRouter from "./modules/prayer/prayer.routes";
import feedbackRouter from "./modules/feedback/feedback.routes";
import feedbackAdminRouter from "./modules/feedback/feedback.admin.routes";
import devicesRouter from "./modules/devices/devices.routes";
import { telemetryPublicRouter } from "./modules/telemetry/public.routes";
import { telemetryAdminRouter } from "./modules/telemetry/admin.routes";
import { privacyRouter } from "./modules/privacy/privacy.routes";
import internalTestRouter from "./modules/internal/internalTest.routes";
import scheduleCategoriesRouter from "./modules/schedule/category.routes";
import programCatalogAdminRouter from "./modules/notifications/programCatalog.routes";
import programCatalogPublicRouter from "./modules/notifications/public.routes";
import devicesAdminRouter from "./modules/devices/admin.routes";
import listenerHistoryRouter from "./modules/azuracast/listenerHistory.routes";
import rotationRouter from "./modules/rotation/rotation.routes";
import programsRouter from "./modules/programs/program.routes";
import bumpersRouter from "./modules/bumpers/bumper.routes";
import noticesPublicRouter from "./modules/notices/public.routes";
import noticesAdminRouter from "./modules/notices/admin.routes";
import noticeImagesRouter from "./modules/notices/noticeImages.routes";
import noticeVideosRouter from "./modules/notices/noticeVideos.routes";
import logsRouter from "./modules/systemLogs/logs.routes";
import systemJobsRouter from "./modules/systemJobs/systemJobs.routes";
import backupsRouter from "./modules/backups/backups.routes";
import playbackRouter from "./modules/playback/playback.routes";
import maintenanceRouter from "./modules/maintenance/maintenance.routes";
import { healthAdminRouter, healthPublicRouter } from "./modules/health/health.routes";
import { settingsRouter } from "./modules/settings/settings.routes";
import { voiceKeysRouter } from "./modules/settings/voiceKeys.routes";
import { getHealthStatusSnapshot } from "./modules/health/health.service";
import swaggerFile from "./swagger-output.json";
import { config } from "./config";
import { NOTICE_IMAGES_DIR, NOTICE_VIDEOS_DIR } from "./modules/notices/media/media.storage";
import { resolveStorageDir } from "./shared/storage/localStorage";
import { prisma } from "./infrastructure/database/prisma";

const ALLOWED_ORIGINS = ["http://localhost:5173", "http://localhost:4173"];

export function createApp(): Express {
  const app = express();

  // Exactly one reverse proxy (nginx) sits in front of this process and
  // appends the real peer to X-Forwarded-For. Without this, req.ip is always
  // 127.0.0.1 for every request, which collapses the login rate limiter into a
  // single global counter (30 attempts lock out the whole station) and makes
  // access logs useless. Hop count 1 trusts the socket peer and reads the
  // closest address nginx recorded; a client-supplied X-Forwarded-For cannot
  // spoof it because nginx appends the real peer as the last entry.
  app.set("trust proxy", 1);

  // "tiny" instead of "dev": same concise line without ANSI colors,
  // which pollute PM2 files and break the admin log viewer.
  // Skip the log-viewer own endpoints and healthchecks: without this,
  // every poll of the admin panel writes a morgan line into the PM2
  // file that the panel itself reads, creating self-amplifying noise.
  const SILENT_LOG_PATHS = [
    "/admin-api/logs",
    "/health",
    "/admin-api/health",
    "/api/health/public",
    // The feedback inbox polls itself so a new message shows up without a
    // reload; without this, every poll writes a morgan line into the log the
    // panel reads.
    "/admin-api/feedback",
    // The playback history page queries these paths with a wide window and a
    // 55 day range whenever the admin opens it or changes a filter. Without
    // this, each of those reads writes a morgan line into the PM2 file the
    // panel itself reads.
    "/admin-api/playback",
  ];
  app.use(
    morgan("tiny", {
      skip: (req) => SILENT_LOG_PATHS.some((p) => req.originalUrl === p || req.originalUrl.startsWith(`${p}?`) || req.originalUrl.startsWith(`${p}/`)),
    })
  );
  app.use(
    helmet({
      crossOriginResourcePolicy: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https:"],
          imgSrc: ["'self'", "data:", "https:", "blob:"],
          mediaSrc: ["'self'", "https:", "http:", "blob:", "data:"],
          fontSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'", "https:", "wss:", "ws:"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
    })
  );
  app.use(
    cors({
      origin: ALLOWED_ORIGINS,
      credentials: true,
    })
  );

  // Increase limits to avoid 413 on large JSON payloads (gallery, notices). Multer handles multipart separately.
  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true, limit: "10mb" }));

  app.use("/api", publicRouter);
  app.use("/api/maintenance", maintenanceRouter);
  app.use(["/admin-api", "/api/prayer"], logAdminActivity);
  app.use("/admin-api/auth", authRouter);
  app.use("/admin-api/users", usersRouter);
  app.use("/admin-api/djs", djRouter);
  app.use("/admin-api", proxyRouter);
  app.use("/admin-api/upload", uploadRouter);
  app.use("/webhook", webhookRouter);
  app.use("/panel-api", panelRouter);
  app.use("/live-status", liveStatusRouter);
  app.use("/admin-api/live", liveAdminRouter);
  app.use("/admin-api/locutor", locutorRouter);
  app.use("/admin-api/locutor/announcement", announcementRouter);
  // The webhook router first. The admin router guards every path below it with
  // requireAuth, so with the order reversed the hub gets a 401 instead of the
  // challenge, the subscription never verifies, and the only trace is a 202 that
  // the hub answers before it checks anything.
  app.use("/admin-api/youtube", youtubeRouter);
  app.use("/admin-api/youtube", youtubeAdminRouter);
  app.use("/api/bible", bibleRouter);
  app.use("/admin-api/workers/credentials", workerCredentialsRouter);
  app.use("/admin-api/workers", workerAdminRouter);
  app.use(releasesRouter);
  app.get("/internal/release-health", async (req, res) => {
    const peer = req.socket.remoteAddress;
    if (peer !== "127.0.0.1" && peer !== "::1" && peer !== "::ffff:127.0.0.1") {
      res.sendStatus(404);
      return;
    }
    try {
      await prisma.$queryRaw`SELECT COUNT(*) FROM _prisma_migrations`;
      res.type("text/plain").send(process.env.RADIO_BACKEND_RELEASE ?? "development");
    } catch {
      res.sendStatus(503);
    }
  });
  app.use("/internal", internalTestRouter);
  app.use("/admin-api/schedule-categories", scheduleCategoriesRouter);
  app.use("/admin-api/notification-programs", programCatalogAdminRouter);
  app.use("/api/notification-programs", programCatalogPublicRouter);
  app.use("/api/devices", devicesRouter);
  app.use("/admin-api/devices", devicesAdminRouter);
  app.use("/api/telemetry", telemetryPublicRouter);
  app.use("/api/privacy", privacyRouter);
  app.use("/admin-api/telemetry", telemetryAdminRouter);
  app.use("/admin-api/listeners", listenerHistoryRouter);
  app.use("/admin-api/rotations", rotationRouter);
  app.use("/admin-api/programs", programsRouter);
  app.use("/admin-api/bumpers", bumpersRouter);
  app.use("/api/notices", noticesPublicRouter);
  app.use("/admin-api/notices", noticesAdminRouter);
  app.use("/admin-api/notices", noticeImagesRouter);
  app.use("/admin-api/notices", noticeVideosRouter);
  app.use("/admin-api/logs", logsRouter);
  app.use("/admin-api/jobs", systemJobsRouter);
  app.use("/admin-api/backups", backupsRouter);
  app.use("/admin-api/playback", playbackRouter);
  app.use("/admin-api/health/watchdog", healthAdminRouter);
  // Before the settings router: both share a prefix and the child route owns
  // its own permissions, so the order must not decide who answers.
  app.use("/admin-api/settings/voice-keys", voiceKeysRouter);
  app.use("/admin-api/settings", settingsRouter);

  // Reusable optimized images - serve with immutable cache
  app.use(
    "/media/notices",
    express.static(NOTICE_IMAGES_DIR, {
      maxAge: "30d",
      immutable: true,
      setHeaders(res) {
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
      },
    })
  );
  // Alias for nginx compatibility: /api/media/notices proxies to same dir
  app.use(
    "/api/media/notices",
    express.static(NOTICE_IMAGES_DIR, {
      maxAge: "30d",
      immutable: true,
      setHeaders(res) {
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
      },
    })
  );

  app.use(
    ["/media/notice-videos", "/api/media/notice-videos"],
    (req, res, next) => {
      // Older notices can still reference a source video in one of these formats.
      if (!/^\/[A-Za-z0-9_-]+\.(mp4|webm|ogg|ogv|mov|avi|mkv|webp)$/i.test(req.path)) {
        res.sendStatus(404);
        return;
      }
      next();
    },
    express.static(NOTICE_VIDEOS_DIR, {
      maxAge: "30d",
      immutable: true,
      index: false,
      redirect: false,
      setHeaders(res) {
        res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
        res.setHeader("X-Content-Type-Options", "nosniff");
      },
    })
  );
  // Program artwork - the file name changes on every replacement, so it is
  // cached for a day instead of being immutable.
  const programArtDir = resolveStorageDir(config.programs.artDir);
  const programArtOptions = {
    maxAge: "1d",
    setHeaders(res: express.Response) {
      res.setHeader("Cache-Control", "public, max-age=86400");
    },
  };
  app.use(config.programs.artUrlPrefix, express.static(programArtDir, programArtOptions));
  app.use(`/api${config.programs.artUrlPrefix}`, express.static(programArtDir, programArtOptions));

  app.use("/api/prayer", prayerRouter);
  app.use("/api/feedback", feedbackRouter);
  app.use("/admin-api/feedback", feedbackAdminRouter);
  app.use("/api/health", healthPublicRouter);

  app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerFile));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.get("/admin-api/health", (_req, res) => {
    res.json({
      ok: true,
      time: new Date().toISOString(),
      status: getHealthStatusSnapshot().status,
    });
  });

  app.use(errorHandler);

  return app;
}
