import { randomBytes } from "node:crypto";
import type { Prisma, WorkerCredential } from "@prisma/client";
import type {
  IssuedWorkerCredential, WorkerCredentialAuditEvent, WorkerCredentialInfo, WorkerCredentialsOverview,
} from "@radio/types";
import { config } from "../../config";
import { keyValueEnvOr } from "../../config/env";
import { prisma } from "../../infrastructure/database/prisma";
import { AppError } from "../../shared/errors/app-error";
import { logger } from "../../shared/logger/logger";
import { hashWorkerSecret, isWorkerCredentialCurrent } from "./workerAuthorization";
import { getWorker, removeWorker } from "./workerPool";

const ROTATION_WINDOW_MS = 24 * 60 * 60 * 1000;
const WORKER_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;

function toCredentialInfo(row: WorkerCredential, now = new Date()): WorkerCredentialInfo {
  const previousExpiresAt = row.previousHash && row.previousExpiresAt && row.previousExpiresAt > now
    ? row.previousExpiresAt.toISOString()
    : null;
  const state = row.revokedAt ? "revoked" : previousExpiresAt ? "rotating" : row.confirmedAt ? "active" : "waiting";
  return { workerId: row.workerId, revision: row.revision, state, previousExpiresAt, updatedAt: row.updatedAt.toISOString() };
}

async function recordEvent(
  tx: Prisma.TransactionClient, workerId: string, action: WorkerCredentialAuditEvent["action"], actor: string | null
): Promise<void> {
  await tx.workerCredentialEvent.create({ data: { workerId, action, actor } });
}

export async function importLegacyWorkerCredentials(): Promise<void> {
  const entries = Object.entries(keyValueEnvOr("WORKER_NODE_SECRETS"));
  const secrets = new Set(entries.map(([, secret]) => secret));
  if (secrets.size !== entries.length || entries.some(([id, secret]) =>
    !id || id.length > 128 || secret.length < 32 || secret.length > 256 || secret === config.worker.authSecret
  )) {
    throw new Error("WORKER_NODE_SECRETS contains invalid or duplicate worker credentials");
  }
  if (!entries.length) return;

  await prisma.$transaction(async (tx) => {
    for (const [workerId, secret] of entries) {
      const created = await tx.$executeRaw`
        INSERT INTO "WorkerCredential" ("workerId", "secretHash", "imported", "updatedAt")
        VALUES (${workerId}, ${hashWorkerSecret(secret)}, true, ${new Date()})
        ON CONFLICT ("workerId") DO NOTHING
      `;
      if (created) await recordEvent(tx, workerId, "imported", null);
    }
  });
}

export async function getWorkerCredentialsOverview(): Promise<WorkerCredentialsOverview> {
  const [rows, events] = await Promise.all([
    prisma.workerCredential.findMany({ orderBy: { workerId: "asc" } }),
    prisma.workerCredentialEvent.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 30 }),
  ]);
  return {
    credentials: rows.map((row) => toCredentialInfo(row)),
    events: events.map(({ id, workerId, action, actor, createdAt }) => ({
      id, workerId, action: action as WorkerCredentialAuditEvent["action"], actor, createdAt: createdAt.toISOString(),
    })),
  };
}

export async function issueWorkerCredential(workerId: string, actor: string): Promise<IssuedWorkerCredential> {
  if (!WORKER_ID.test(workerId)) throw new AppError(400, "El ID del worker debe tener de 1 a 128 caracteres válidos.");
  const secret = randomBytes(32).toString("base64url");
  try {
    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.workerCredential.create({ data: { workerId, secretHash: hashWorkerSecret(secret) } });
      await recordEvent(tx, workerId, "issued", actor);
      return created;
    });
    return { credential: toCredentialInfo(row), secret };
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") throw new AppError(409, "Este worker ya tiene una credencial.");
    throw err;
  }
}

type CredentialAction = "rotated" | "retired" | "revoked";

async function changeCredential(
  workerId: string, revision: number, actor: string, action: CredentialAction, secret?: string
): Promise<WorkerCredentialInfo> {
  const now = new Date();
  const row = await prisma.$transaction(async (tx) => {
    const current = await tx.workerCredential.findUnique({ where: { workerId } });
    if (!current) throw new AppError(404, "No encontramos la credencial de este worker.");
    if (current.revision !== revision) throw new AppError(409, "El acceso cambió. Actualiza la lista e inténtalo de nuevo.");

    const previousIsValid = current.previousExpiresAt !== null && current.previousExpiresAt > now;
    let data: Prisma.WorkerCredentialUpdateManyMutationInput;
    if (action === "rotated" && secret) {
      const preserveCurrent = !current.revokedAt && (current.confirmedAt !== null || current.imported);
      data = {
        secretHash: hashWorkerSecret(secret), confirmedAt: null, revokedAt: null, imported: false,
        previousHash: preserveCurrent ? current.secretHash : previousIsValid ? current.previousHash : null,
        previousExpiresAt: preserveCurrent ? new Date(now.getTime() + ROTATION_WINDOW_MS)
          : previousIsValid ? current.previousExpiresAt : null,
      };
    } else if (action === "revoked" && !current.revokedAt) {
      data = { secretHash: null, previousHash: null, previousExpiresAt: null, revokedAt: now, imported: false };
    } else if (action === "retired" && previousIsValid && current.previousHash) {
      data = { previousHash: null, previousExpiresAt: null };
    } else {
      throw new AppError(409, "El acceso cambió. Actualiza la lista e inténtalo de nuevo.");
    }

    const result = await tx.workerCredential.updateMany({
      where: { workerId, revision }, data: { ...data, revision: { increment: 1 } },
    });
    if (!result.count) throw new AppError(409, "El acceso cambió. Actualiza la lista e inténtalo de nuevo.");
    await recordEvent(tx, workerId, action, actor);
    return tx.workerCredential.findUniqueOrThrow({ where: { workerId } });
  });
  await disconnectIfRetired(workerId);
  return toCredentialInfo(row, now);
}

export async function rotateWorkerCredential(workerId: string, revision: number, actor: string): Promise<IssuedWorkerCredential> {
  const secret = randomBytes(32).toString("base64url");
  const credential = await changeCredential(workerId, revision, actor, "rotated", secret);
  return { credential, secret };
}

export function revokeWorkerCredential(workerId: string, revision: number, actor: string): Promise<WorkerCredentialInfo> {
  return changeCredential(workerId, revision, actor, "revoked");
}

export function retirePreviousWorkerCredential(workerId: string, revision: number, actor: string): Promise<WorkerCredentialInfo> {
  return changeCredential(workerId, revision, actor, "retired");
}

export async function confirmWorkerCredential(workerId: string, secretHash: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const result = await tx.workerCredential.updateMany({
      where: { workerId, secretHash, revokedAt: null, confirmedAt: null },
      data: { confirmedAt: new Date(), previousHash: null, previousExpiresAt: null, revision: { increment: 1 } },
    });
    if (result.count) await recordEvent(tx, workerId, "confirmed", null);
  });
  await disconnectIfRetired(workerId);
}

async function disconnectIfRetired(workerId: string): Promise<void> {
  const worker = getWorker(workerId);
  if (!worker) return;
  const valid = await isWorkerCredentialCurrent(workerId, worker.credentialHash).catch(() => {
    logger.warn("WorkerCredentials", "Unable to verify connected worker credential", { workerId });
    return false;
  });
  if (valid || getWorker(workerId) !== worker) return;
  removeWorker(workerId);
  worker.socket.close(1008, "Worker credential retired");
}
