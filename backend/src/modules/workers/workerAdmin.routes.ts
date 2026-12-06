import { Router, type Request, type Response } from "express";
import multer from "multer";
import fs from "fs";
import os from "os";
import path from "path";
import { getAllWorkers, markWorkerIdle } from "./workerPool";
import { prisma } from "../../infrastructure/database/prisma";
import { uploadMp3ToAzuracast } from "../azuracast/upload-mp3.service";
import { channelCategoryOf } from "../youtube/channel.service";
import { logger } from "../../shared/logger/logger";
import { config } from "../../config";
import { requireAuth, requirePermission } from "../auth/auth.middleware";
import { AppError } from "../../shared/errors/app-error";
import { asyncHandler } from "../../shared/errors/async-handler";
import {
  authenticateWorker, isWorkerCredentialCurrent, WORKER_ACTIVE_STATUSES, WORKER_PROCESSING_STATUSES, type WorkerAuthorization,
} from "./workerAuthorization";

const router = Router();

const UPLOAD_TMP_DIR = path.join(os.tmpdir(), "lavoz-worker-uploads");
const receiveWorkerFile = multer({
  dest: UPLOAD_TMP_DIR,
  limits: { fileSize: 100 * 1024 * 1024, files: 1, fields: 8 },
}).single("file");

const requireWorkerUploadAuth = asyncHandler(async (req, res, next) => {
  const worker = await authenticateWorker(req.headers["x-worker-id"], req.headers["x-worker-secret"]);
  if (!worker) {
    res.status(403).json({ error: "Invalid worker secret" });
    return;
  }
  const jobId = req.headers["x-job-id"];
  if (typeof jobId !== "string" || !jobId || jobId.length > 128) {
    throw new AppError(400, "jobId is required");
  }
  const job = await prisma.processingJob.findFirst({
    where: { id: jobId, workerId: worker.workerId },
    select: { id: true, status: true },
  });
  if (!job) throw new AppError(404, "Job not found");
  if (job.status === "UPLOAD_PENDING" || job.status === "DONE") {
    res.status(202).json({ accepted: true, jobId });
    return;
  }
  if (!WORKER_PROCESSING_STATUSES.includes(job.status)) throw new AppError(409, "Job is not active");
  res.locals.workerCredential = worker;
  next();
});

async function removeWorkerUpload(filePath: string): Promise<void> {
  try {
    await fs.promises.unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return;
    logger.warn("WorkerAdmin", "Failed to cleanup upload file", { error: String(err) });
  }
}

router.get("/workers", requireAuth, requirePermission("youtube"), (_req: Request, res: Response) => {
  const workers = getAllWorkers().map((w) => ({
    workerId: w.workerId,
    name: w.name,
    status: w.status,
    version: w.version ?? null,
    maxConcurrentJobs: w.maxConcurrentJobs,
    currentJobs: w.currentJobs,
    currentJobId: w.currentJobId,
    lastSeenAt: w.lastSeenAt,
  }));
  res.json(workers);
});

router.get("/jobs", requireAuth, requirePermission("youtube"), async (_req: Request, res: Response) => {
  const jobs = await prisma.processingJob.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { video: { select: { title: true, videoId: true } } },
  });
  res.json(jobs);
});

router.post("/jobs/:id/retry", requireAuth, requirePermission("youtube"), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const job = await prisma.processingJob.findUnique({ where: { id } });
  if (!job) {
    res.status(404).json({ error: "Job no encontrado" });
    return;
  }
  if (job.status === "DONE") {
    res.status(409).json({ error: "Job ya completado, no requiere reintento" });
    return;
  }
  if (WORKER_ACTIVE_STATUSES.includes(job.status)) {
    res.status(409).json({ error: "Job en ejecución, no se puede reintentar" });
    return;
  }

  const now = new Date();
  const newDeadline = new Date(now.getTime() + config.processing.jobDeadlineHours * 60 * 60 * 1000);

  if (job.workerId) {
    markWorkerIdle(job.workerId, job.id);
    await prisma.workerNode.updateMany({
      where: { workerId: job.workerId },
      data: { status: "ONLINE", currentJobId: null },
    });
  }

  const updated = await prisma.processingJob.update({
    where: { id: job.id },
    data: {
      status: "PENDING",
      workerId: null,
      lastError: null,
      nextRetryAt: null,
      finishedAt: null,
      deadlineAt: newDeadline,
      attempts: 0,
    },
    include: { video: { select: { title: true, videoId: true } } },
  });

  await prisma.youTubeVideo.updateMany({
    where: { videoId: job.videoId },
    data: { status: "PENDING", lastError: null },
  });

  logger.info("WorkerAdmin", "Job retry forzoso", { jobId: job.id, previousStatus: job.status });
  res.json(updated);
});

async function processBackgroundUpload(
  jobId: string,
  videoId: string,
  filePath: string,
  title: string,
  artist: string,
  playlistId: string | undefined,
  folder: string | undefined
): Promise<void> {
  try {
    logger.info("WorkerAdmin", "Background upload to AzuraCast started", { jobId, videoId });
    const result = await uploadMp3ToAzuracast(filePath, title, artist, playlistId, folder);

    await prisma.youTubeVideo.updateMany({
      where: { videoId },
      data: {
        status: "DONE",
        azuracastFileId: result.fileId,
        azuracastPath: result.azuraPath,
      },
    });

    logger.info("WorkerAdmin", "Background upload to AzuraCast completed", {
      jobId,
      videoId,
      fileId: result.fileId,
    });
  } catch (err) {
    logger.error("WorkerAdmin", "Background upload to AzuraCast failed", {
      jobId,
      videoId,
      error: String(err),
    });
    await prisma.youTubeVideo.updateMany({
      where: { videoId },
      data: { status: "UPLOAD_PENDING", lastError: String(err) },
    });
  } finally {
    await removeWorkerUpload(filePath);
  }
}

router.post(
  "/upload",
  requireWorkerUploadAuth,
  (req, res, next) => {
    req.setTimeout(600_000);
    res.setTimeout(600_000);
    receiveWorkerFile(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      if (err instanceof multer.MulterError) {
        next(err.code === "LIMIT_FILE_SIZE"
          ? new AppError(413, "Audio demasiado grande. Máximo 100 MB.")
          : new AppError(400, "Carga de audio inválida."));
        return;
      }
      next(err);
    });
  },
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "No file provided" });
      return;
    }

    let queued = false;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const jobId = req.get("x-job-id");
      const worker = res.locals.workerCredential as WorkerAuthorization | undefined;
      if (!jobId || !worker) throw new AppError(403, "Invalid worker assignment");
      const { workerId, secretHash } = worker;

      const job = await prisma.processingJob.findFirst({ where: { id: jobId, workerId } });
      if (!job) throw new AppError(404, "Job not found");

      const videoId = job.videoId;
      const video = await prisma.youTubeVideo.findUnique({ where: { videoId } });
      const category = await channelCategoryOf(video?.channelId ?? "");
      const playlistId = (category === "NEWS" ? config.azuracast.newsPlaylistId : config.azuracast.playlistId) || undefined;
      const folder = category === "NEWS" ? "NOTICIAS" : "CONTENIDO VARIADO";
      const title = typeof body.title === "string" && body.title ? body.title : file.originalname;
      const artist = typeof body.artist === "string" ? body.artist : "";

      const reserved = await prisma.$transaction(async (tx) => {
        if (!await isWorkerCredentialCurrent(workerId, secretHash, tx)) {
          throw new AppError(403, "Worker credential retired");
        }
        const result = await tx.processingJob.updateMany({
          where: { id: jobId, workerId, status: { in: WORKER_PROCESSING_STATUSES } },
          data: { status: "UPLOAD_PENDING" },
        });
        if (!result.count) return false;
        await tx.youTubeVideo.updateMany({
          where: { videoId },
          data: { status: "UPLOAD_PENDING", lastError: null },
        });
        return true;
      });
      if (!reserved) {
        const current = await prisma.processingJob.findFirst({ where: { id: jobId, workerId }, select: { status: true } });
        if (current?.status !== "UPLOAD_PENDING" && current?.status !== "DONE") {
          throw new AppError(409, "Job is not active");
        }
        res.status(202).json({ accepted: true, jobId });
        return;
      }

      setImmediate(() => {
        void processBackgroundUpload(jobId, videoId, file.path, title, artist, playlistId, folder)
          .catch((err: unknown) => {
            logger.error("WorkerAdmin", "Failed to record background upload result", { jobId, error: String(err) });
          });
      });
      queued = true;
      res.status(202).json({ accepted: true, jobId });
    } finally {
      if (!queued) await removeWorkerUpload(file.path);
    }
  })
);

export default router;
