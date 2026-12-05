import { Router, type Request, type Response } from "express";
import multer from "multer";
import path from "path";
import { randomUUID } from "crypto";
import { requireAuth, requirePermission } from "../auth/auth.middleware";
import { logger } from "../../shared/logger/logger";
import {
  NOTICE_VIDEOS_DIR,
  ensureDir,
  getMediaFilePath,
  deleteMediaFileIfExists,
} from "./media/media.storage";
import { NOTICE_VIDEO_MAX_BYTES, NOTICE_VIDEO_URL_PREFIX } from "./media/media.config";
import { isAllowedVideoMime } from "./media/media.validation";
import { optimizeVideo, VideoConversionError } from "./media/media.transcode";

const router = Router();

function getPrisma(): any {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { prisma } = require("../../infrastructure/database/prisma") as { prisma: any };
  return prisma as any;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: NOTICE_VIDEO_MAX_BYTES },
  fileFilter: (_req, file, cb) => cb(null, isAllowedVideoMime(file.mimetype)),
});

/** POST /admin-api/notices/videos - publishes only a verified and normalized MP4. */
router.post("/videos", requireAuth, requirePermission("notices"), upload.single("video"), async (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "Se requiere un video MP4, WebM, OGG, MOV, AVI o MKV" });
    return;
  }

  const baseName = randomUUID();
  const filename = baseName + ".mp4";
  const posterFilename = baseName + "_poster.webp";

  try {
    ensureDir(NOTICE_VIDEOS_DIR);
    const { size, width, height, durationMs, hasPoster } = await optimizeVideo(file.buffer, NOTICE_VIDEOS_DIR, baseName);
    const record = await getPrisma().noticeVideo.create({
      data: {
        filename,
        originalName: file.originalname,
        url: `${NOTICE_VIDEO_URL_PREFIX}/${filename}`,
        posterUrl: hasPoster ? `${NOTICE_VIDEO_URL_PREFIX}/${posterFilename}` : null,
        mimeType: "video/mp4",
        size,
        width,
        height,
        durationMs,
      },
    });

    res.status(201).json({
      id: record.id,
      filename: record.filename,
      originalName: record.originalName,
      url: record.url,
      posterUrl: record.posterUrl ?? null,
      mimeType: record.mimeType,
      size: record.size,
      width: record.width ?? null,
      height: record.height ?? null,
      durationMs: record.durationMs ?? null,
      createdAt: record.createdAt.toISOString(),
    });
  } catch (err) {
    deleteMediaFileIfExists(getMediaFilePath(NOTICE_VIDEOS_DIR, filename));
    deleteMediaFileIfExists(getMediaFilePath(NOTICE_VIDEOS_DIR, posterFilename));
    if (err instanceof VideoConversionError) {
      res.status(422).json({ error: err.message });
      return;
    }
    logger.error("NoticeVideos", "upload failed", { error: String(err) });
    res.status(500).json({ error: "Error al guardar video" });
  }
});

/**
 * GET /admin-api/notices/videos - reusable video library with pagination.
 * Returns posterUrl for efficient thumbnail loading on slow networks.
 */
router.get("/videos", requireAuth, requirePermission("notices"), async (req: Request, res: Response) => {
  const prisma = getPrisma();
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 24));
    const skip = (page - 1) * limit;
    const [rows, total] = await Promise.all([
      prisma.noticeVideo.findMany({ orderBy: { createdAt: "desc" }, skip, take: limit }),
      prisma.noticeVideo.count(),
    ]);
    res.json({
      rows: rows.map((r: any) => ({
        id: r.id,
        filename: r.filename,
        originalName: r.originalName,
        url: r.url,
        posterUrl: r.posterUrl ?? null,
        mimeType: r.mimeType,
        size: r.size,
        width: r.width,
        height: r.height,
        durationMs: r.durationMs,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    logger.error("NoticeVideos", "list failed", { error: String(err) });
    res.status(500).json({ error: "Error al listar videos" });
  }
});

/**
 * DELETE /admin-api/notices/videos/:id - remove video and poster from DB and disk
 */
router.delete("/videos/:id", requireAuth, requirePermission("notices"), async (req: Request, res: Response) => {
  const prisma = getPrisma();
  try {
    const row = await prisma.noticeVideo.findUnique({ where: { id: req.params.id } });
    if (!row) {
      res.status(404).json({ error: "Video no encontrado" });
      return;
    }
    deleteMediaFileIfExists(getMediaFilePath(NOTICE_VIDEOS_DIR, row.filename));
    // Delete poster thumbnail if exists
    if (row.posterUrl) {
      const posterFilename = path.basename(row.posterUrl);
      deleteMediaFileIfExists(getMediaFilePath(NOTICE_VIDEOS_DIR, posterFilename));
    } else {
      // Legacy fallback: try to delete poster with baseName pattern
      const base = path.parse(row.filename).name;
      deleteMediaFileIfExists(getMediaFilePath(NOTICE_VIDEOS_DIR, `${base}_poster.webp`));
    }
    await prisma.noticeVideo.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (err) {
    logger.error("NoticeVideos", "delete failed", { error: String(err) });
    res.status(500).json({ error: "Error al eliminar" });
  }
});

export default router;
