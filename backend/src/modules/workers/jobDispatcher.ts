import type { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { config } from "../../config";
import { logger } from "../../shared/logger/logger";
import {
  getAvailableWorker,
  markWorkerBusy,
  markWorkerIdle,
} from "./workerPool";
import type { AssignJobMessage } from "./protocol.types";
import {
  isWorkerCredentialCurrent, WORKER_ACTIVE_STATUSES, WORKER_PROCESSING_STATUSES, type WorkerAuthorization,
} from "./workerAuthorization";

const DEADLINE_MS = config.processing.jobDeadlineHours * 60 * 60 * 1000;
const MAX_BACKOFF_MS = 60 * 60 * 1000; // 1 hour

function calculateNextRetry(attempts: number): Date {
  const delay = Math.min(2 ** (attempts - 1) * 60_000, MAX_BACKOFF_MS);
  return new Date(Date.now() + delay);
}

function isPastDeadline(job: { deadlineAt: Date | null; createdAt: Date }): boolean {
  if (job.deadlineAt) {
    return Date.now() > job.deadlineAt.getTime();
  }
  return Date.now() > job.createdAt.getTime() + DEADLINE_MS;
}

export async function dispatchJobById(jobId: string): Promise<void> {
  const job = await prisma.processingJob.findUnique({
    where: { id: jobId },
  });

  if (!job) {
    throw new Error(`Job ${jobId} not found`);
  }
  if (job.status !== "PENDING" && job.status !== "RETRYING") return;

  if (isPastDeadline(job)) {
    await abandonJob(job.id, "Deadline exceeded before dispatch");
    return;
  }

  const video = await prisma.youTubeVideo.findUnique({
    where: { videoId: job.videoId },
  });

  if (!video) {
    throw new Error(`Video ${job.videoId} not found`);
  }

  const worker = getAvailableWorker(config.worker.heartbeatTimeoutMs);
  if (!worker) throw new Error("No available workers");
  markWorkerBusy(worker.workerId, job.id);

  const message: AssignJobMessage = {
    type: "assign_job",
    jobId: job.id,
    videoId: video.videoId,
    url: `https://www.youtube.com/watch?v=${video.videoId}`,
    title: video.title,
    channelId: video.channelId,
    maxDurationSeconds: config.processing.maxDurationSeconds,
    uploadProxyUrl: `${config.publicUrl}/admin-api/workers/upload`,
  };

  let assigned = false;
  try {
    assigned = await prisma.$transaction(async (tx) => {
      if (!await isWorkerCredentialCurrent(worker.workerId, worker.credentialHash, tx)) return false;
      const updated = await tx.processingJob.updateMany({
        where: { id: job.id, status: job.status, updatedAt: job.updatedAt },
        data: {
          status: "ASSIGNED",
          workerId: worker.workerId,
          startedAt: job.startedAt ?? new Date(),
          attempts: { increment: 1 },
          nextRetryAt: null,
        },
      });
      if (!updated.count) return false;
      await tx.workerNode.update({
        where: { workerId: worker.workerId },
        data: { currentJobId: job.id, status: "BUSY" },
      });
      return true;
    });
    if (!assigned) {
      if (!worker.currentJobs.includes(job.id)) return;
      const current = await prisma.processingJob.findUnique({ where: { id: job.id }, select: { workerId: true } });
      if (current?.workerId !== worker.workerId) markWorkerIdle(worker.workerId, job.id);
      return;
    }
    worker.socket.send(JSON.stringify(message));

    logger.info("JobDispatcher", "Job assigned", {
      jobId: job.id,
      workerId: worker.workerId,
    });
  } catch (sendErr) {
    markWorkerIdle(worker.workerId, job.id);

    if (assigned) await prisma.$transaction([
      prisma.processingJob.updateMany({
        where: { id: job.id, workerId: worker.workerId, status: "ASSIGNED" },
        data: { status: job.status, workerId: null, startedAt: job.startedAt },
      }),
      prisma.workerNode.updateMany({
        where: { workerId: worker.workerId, currentJobId: job.id },
        data: { currentJobId: null, status: "ONLINE" },
      }),
    ]);

    logger.error("JobDispatcher", "Failed to send job to worker, rolled back", {
      jobId: job.id,
      workerId: worker.workerId,
      error: String(sendErr),
    });

    throw sendErr;
  }
}

export async function dispatchPendingJobs(): Promise<void> {
  const now = new Date();
  const pendingJobs = await prisma.processingJob.findMany({
    where: {
      status: { in: ["PENDING", "RETRYING"] },
      AND: [
        { OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }] },
        { OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }] },
      ],
    },
    orderBy: [{ nextRetryAt: "asc" }, { createdAt: "asc" }],
    take: 5,
  });

  for (const job of pendingJobs) {
    try {
      await dispatchJobById(job.id);
    } catch (err) {
      logger.error("JobDispatcher", "Failed dispatching pending job", {
        jobId: job.id,
        error: String(err),
      });
    }
  }
}

async function updateOwnedJob(
  { workerId, secretHash }: WorkerAuthorization,
  jobId: string,
  previousStatuses: string[],
  jobData: Prisma.ProcessingJobUpdateManyMutationInput,
  videoData: Prisma.YouTubeVideoUpdateManyMutationInput,
  finished = false
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    if (!await isWorkerCredentialCurrent(workerId, secretHash, tx)) return false;
    const result = await tx.processingJob.updateMany({
      where: { id: jobId, workerId, status: { in: previousStatuses } },
      data: jobData,
    });
    if (!result.count) return false;
    await tx.youTubeVideo.updateMany({ where: { jobs: { some: { id: jobId } } }, data: videoData });
    if (finished) {
      await tx.workerNode.updateMany({
        where: { workerId, currentJobId: jobId },
        data: { currentJobId: null, status: "ONLINE" },
      });
    }
    return true;
  });
}

export async function handleJobStatus(authorization: WorkerAuthorization, jobId: string, status: string): Promise<void> {
  const index = WORKER_PROCESSING_STATUSES.indexOf(status);
  if (index > 0) {
    await updateOwnedJob(authorization, jobId, WORKER_PROCESSING_STATUSES.slice(0, index), { status }, { status });
  }
}

export function handleJobDone(authorization: WorkerAuthorization, jobId: string, duration: number, ignored: boolean): Promise<boolean> {
  const status = ignored ? "IGNORED" : "DONE";
  return updateOwnedJob(
    authorization,
    jobId,
    ignored ? WORKER_PROCESSING_STATUSES.slice(0, 3) : ["UPLOAD_PENDING"],
    { status, finishedAt: new Date(), nextRetryAt: null },
    ignored ? { status, duration, azuracastFileId: null, azuracastPath: null } : { duration },
    true
  );
}

export async function handleJobError(authorization: WorkerAuthorization, jobId: string, error: string, retryable: boolean): Promise<boolean> {
  const job = await prisma.processingJob.findFirst({
    where: { id: jobId, workerId: authorization.workerId, status: { in: WORKER_PROCESSING_STATUSES } },
  });
  if (!job) return false;

  const status = isPastDeadline(job) ? "ABANDONED" : retryable ? "RETRYING" : "ERROR";
  const nextRetryAt = status === "RETRYING" ? calculateNextRetry(job.attempts + 1) : null;
  return updateOwnedJob(
    authorization,
    jobId,
    WORKER_PROCESSING_STATUSES,
    { status, lastError: error, finishedAt: nextRetryAt ? null : new Date(), nextRetryAt },
    { status, lastError: error },
    true
  );
}

async function abandonJob(jobId: string, lastError: string): Promise<void> {
  await prisma.processingJob.update({
    where: { id: jobId },
    data: { status: "ABANDONED", lastError, finishedAt: new Date(), nextRetryAt: null },
  });

  await prisma.youTubeVideo.updateMany({
    where: { jobs: { some: { id: jobId } } },
    data: { status: "ABANDONED", lastError },
  });

  logger.error("JobDispatcher", "Job abandoned", { jobId, lastError });
}

export async function recoverStaleJobs(): Promise<void> {
  const now = new Date();

  const staleAssigned = await prisma.processingJob.findMany({
    where: {
      status: { in: WORKER_ACTIVE_STATUSES },
      updatedAt: { lt: new Date(Date.now() - 30 * 60 * 1000) },
    },
  });

  for (const job of staleAssigned) {
    const expired = isPastDeadline(job);
    const status = expired ? "ABANDONED" : "RETRYING";
    const reason = expired ? "Worker timed out and deadline exceeded" : null;
    const recovered = await prisma.$transaction(async (tx) => {
      const update = await tx.processingJob.updateMany({
        where: { id: job.id, workerId: job.workerId, status: job.status, updatedAt: job.updatedAt },
        data: { status, workerId: null, nextRetryAt: expired ? null : now, finishedAt: expired ? now : null, lastError: reason },
      });
      if (!update.count) return false;
      if (job.workerId) {
        await tx.workerNode.updateMany({
          where: { workerId: job.workerId, currentJobId: job.id },
          data: { status: "ONLINE", currentJobId: null },
        });
      }
      await tx.youTubeVideo.updateMany({
        where: { jobs: { some: { id: job.id } } },
        data: { status, lastError: reason },
      });
      return true;
    });
    if (!recovered) continue;
    if (job.workerId) markWorkerIdle(job.workerId, job.id);
    logger.warn("JobDispatcher", "Recovered stale assigned job", { jobId: job.id, status });
  }

  const oldErrors = await prisma.processingJob.findMany({
    where: {
      status: "ERROR",
      OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }],
    },
  });

  for (const job of oldErrors) {
    if (isPastDeadline(job)) {
      await abandonJob(job.id, job.lastError ?? "Deadline exceeded");
    } else {
      await prisma.processingJob.update({
        where: { id: job.id },
        data: { status: "RETRYING", nextRetryAt: now },
      });
      await prisma.youTubeVideo.updateMany({
        where: { jobs: { some: { id: job.id } } },
        data: { status: "RETRYING" },
      });
      logger.warn("JobDispatcher", "Recovered old error job", { jobId: job.id });
    }
  }
}
