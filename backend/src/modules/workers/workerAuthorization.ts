import { createHash, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";

type CredentialReader = Pick<Prisma.TransactionClient, "workerCredential">;

export interface WorkerAuthorization {
  workerId: string;
  secretHash: string;
}

export function hashWorkerSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function hashesMatch(stored: string | null, hash: string): boolean {
  return stored !== null && stored.length === hash.length &&
    timingSafeEqual(Buffer.from(stored, "utf8"), Buffer.from(hash, "utf8"));
}

export async function isWorkerCredentialCurrent(
  workerId: string, secretHash: string, db: CredentialReader = prisma
): Promise<boolean> {
  const row = await db.workerCredential.findUnique({
    where: { workerId },
    select: { secretHash: true, previousHash: true, previousExpiresAt: true, revokedAt: true },
  });
  if (!row || row.revokedAt) return false;
  return hashesMatch(row.secretHash, secretHash) || (
    row.previousExpiresAt !== null && row.previousExpiresAt.getTime() > Date.now() &&
    hashesMatch(row.previousHash, secretHash)
  );
}

export async function authenticateWorker(workerId: unknown, secret: unknown): Promise<WorkerAuthorization | null> {
  if (typeof workerId !== "string" || workerId.length === 0 || workerId.length > 128 ||
    typeof secret !== "string" || secret.length < 32 || secret.length > 256) return null;
  const secretHash = hashWorkerSecret(secret);
  return await isWorkerCredentialCurrent(workerId, secretHash) ? { workerId, secretHash } : null;
}

export const WORKER_PROCESSING_STATUSES = ["ASSIGNED", "ACKED", "CHECKING_METADATA", "DOWNLOADING", "UPLOADING"];
export const WORKER_ACTIVE_STATUSES = [...WORKER_PROCESSING_STATUSES, "UPLOAD_PENDING"];
