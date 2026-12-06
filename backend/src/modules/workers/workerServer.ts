import { WebSocketServer, WebSocket } from "ws";
import type { IncomingMessage } from "http";
import { prisma } from "../../infrastructure/database/prisma";
import { config } from "../../config";
import { logger } from "../../shared/logger/logger";
import type { RegisterMessage } from "./protocol.types";
import {
  registerWorker,
  getWorker,
  updateWorkerHeartbeat,
  markWorkerIdle,
  removeWorker,
  pruneDeadWorkers,
  getAllWorkers,
} from "./workerPool";
import { handleJobDone, handleJobError, handleJobStatus } from "./jobDispatcher";
import { authenticateWorker, isWorkerCredentialCurrent, WORKER_ACTIVE_STATUSES } from "./workerAuthorization";
import { confirmWorkerCredential } from "./workerCredentials.service";

const PING_INTERVAL_MS = 30_000;

export function startWorkerServer(): WebSocketServer {
  const wss = new WebSocketServer({ port: config.worker.port, maxPayload: 64 * 1024 });

  logger.info("WorkerServer", "WebSocket server started", { port: config.worker.port });

  wss.on("connection", (socket: WebSocket, req: IncomingMessage) => {
    logger.info("WorkerServer", "New connection attempt", { ip: req.socket.remoteAddress });

    let authenticatedWorkerId: string | null = null;
    let processing = Promise.resolve();

    async function processMessage(raw: string): Promise<void> {
      let value: unknown;
      try {
        value = JSON.parse(raw) as unknown;
      } catch {
        socket.close(1008, "Invalid JSON");
        return;
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        socket.close(1008, "Invalid worker message");
        return;
      }
      const message = value as Record<string, unknown>;

      if (message.type === "register") {
        const { workerId, secret, name, maxConcurrentJobs, version } = message;
        if (authenticatedWorkerId ||
          typeof name !== "string" || !name.trim() || name.length > 128 ||
          typeof maxConcurrentJobs !== "number" || !Number.isInteger(maxConcurrentJobs) ||
          maxConcurrentJobs < 1 || maxConcurrentJobs > 32 ||
          (version !== undefined && (typeof version !== "string" || version.length > 128))) {
          socket.close(1008, "Invalid worker registration");
          return;
        }
        const authorization = await authenticateWorker(workerId, secret);
        if (!authorization) {
          socket.close(1008, "Invalid worker credential");
          return;
        }
        authenticatedWorkerId = await handleRegister(socket, {
          workerId: authorization.workerId, name, maxConcurrentJobs, version,
        }, authorization.secretHash);
        return;
      }

      const workerId = authenticatedWorkerId;
      const worker = workerId ? getWorker(workerId) : undefined;
      if (!workerId || !worker || message.workerId !== workerId || worker.socket !== socket ||
        !await isWorkerCredentialCurrent(workerId, worker.credentialHash) || getWorker(workerId) !== worker) {
        socket.close(1008, "Not authenticated");
        return;
      }

      if (message.type === "pong" || message.type === "heartbeat") {
        updateWorkerHeartbeat(workerId);
        return;
      }
      const jobId = message.jobId;
      if (typeof jobId !== "string" || !jobId || jobId.length > 128) {
        socket.close(1008, "Invalid job identifier");
        return;
      }
      const authorization = { workerId, secretHash: worker.credentialHash };
      switch (message.type) {
        case "job_ack":
          await handleJobStatus(authorization, jobId, "ACKED");
          break;
        case "job_status":
          if (typeof message.status === "string") await handleJobStatus(authorization, jobId, message.status);
          break;
        case "job_done":
          if (typeof message.duration !== "number" || !Number.isFinite(message.duration) || message.duration < 0) break;
          if (await handleJobDone(authorization, jobId, message.duration, message.ignored === true) && getWorker(workerId) === worker) {
            markWorkerIdle(workerId, jobId);
          }
          break;
        case "job_error":
          if (typeof message.error !== "string" || typeof message.retryable !== "boolean") break;
          if (await handleJobError(authorization, jobId, message.error.slice(0, 2000), message.retryable) && getWorker(workerId) === worker) {
            markWorkerIdle(workerId, jobId);
          }
          break;
      }
    }

    socket.on("message", (raw) => {
      processing = processing.then(async () => {
        if (socket.readyState === WebSocket.OPEN) await processMessage(raw.toString());
      }).catch((err: unknown) => {
        logger.error("WorkerServer", "Worker message failed", { error: String(err) });
        socket.close(1011, "Worker message failed");
      });
    });

    socket.on("close", () => {
      if (authenticatedWorkerId && getWorker(authenticatedWorkerId)?.socket === socket) {
        removeWorker(authenticatedWorkerId);
        logger.info("WorkerServer", "Worker disconnected", { workerId: authenticatedWorkerId });
      }
    });

    socket.on("error", (err) => {
      logger.error("WorkerServer", "Socket error", { error: err.message });
    });
  });

  setInterval(() => {
    for (const worker of getAllWorkers()) {
      void isWorkerCredentialCurrent(worker.workerId, worker.credentialHash).then((valid) => {
        if (worker.socket.readyState !== WebSocket.OPEN) return;
        if (valid) worker.socket.send(JSON.stringify({ type: "ping" }));
        else worker.socket.close(1008, "Worker credential retired");
      }).catch(() => worker.socket.close(1011, "Worker credential check failed"));
    }
  }, PING_INTERVAL_MS);

  // Prune dead workers every 30 seconds
  setInterval(() => {
    pruneDeadWorkers(config.worker.heartbeatTimeoutMs);
  }, PING_INTERVAL_MS);

  return wss;
}

export function broadcastUpdateAvailable(payload: {
  version: string;
  sha256: string;
  mandatory: boolean;
}): void {
  const msg = JSON.stringify({
    type: "update_available",
    version: payload.version,
    sha256: payload.sha256,
    url: `/workers/updates/${payload.version}/download`,
    mandatory: payload.mandatory,
  });
  for (const worker of getAllWorkers()) {
    if (worker.socket.readyState === WebSocket.OPEN) {
      try {
        worker.socket.send(msg);
      } catch {
        // ignore
      }
    }
  }
  logger.info("WorkerServer", "Broadcast update_available", { version: payload.version });
}

async function handleRegister(
  socket: WebSocket,
  message: Omit<RegisterMessage, "secret" | "type">,
  credentialHash: string,
): Promise<string | null> {
  await prisma.workerNode.upsert({
    where: { workerId: message.workerId },
    create: {
      workerId: message.workerId,
      name: message.name,
      status: "ONLINE",
      version: message.version,
    },
    update: {
      name: message.name,
      status: "ONLINE",
      version: message.version,
      lastSeenAt: new Date(),
    },
  });

  const jobs = await prisma.processingJob.findMany({
    where: { workerId: message.workerId, status: { in: WORKER_ACTIVE_STATUSES } },
    select: { id: true },
  });
  if (socket.readyState !== WebSocket.OPEN) return null;
  await confirmWorkerCredential(message.workerId, credentialHash);
  if (!await isWorkerCredentialCurrent(message.workerId, credentialHash) || socket.readyState !== WebSocket.OPEN) {
    socket.close(1008, "Worker credential retired");
    return null;
  }
  const previous = getWorker(message.workerId);
  if (previous?.socket.readyState === WebSocket.OPEN) {
    socket.close(1008, "Worker already connected");
    return null;
  }
  const currentJobs = jobs.map((job) => job.id);
  registerWorker({
    workerId: message.workerId,
    name: message.name,
    socket,
    credentialHash,
    status: currentJobs.length > 0 ? "busy" : "idle",
    version: message.version,
    maxConcurrentJobs: message.maxConcurrentJobs,
    currentJobs,
    currentJobId: currentJobs[0],
    lastSeenAt: new Date(),
  });

  socket.send(JSON.stringify({ type: "acknowledge", message: "registered" }));
  logger.info("WorkerServer", "Worker authenticated", { workerId: message.workerId });
  return message.workerId;
}
