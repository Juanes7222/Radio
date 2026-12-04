import { timingSafeEqual } from "node:crypto";
import { config } from "../../config";

export function hasWorkerNodeCredential(workerId: unknown, nodeSecret: unknown): workerId is string {
  if (typeof workerId !== "string" || typeof nodeSecret !== "string" || nodeSecret.length > 256) return false;
  const expected = config.worker.nodeSecrets.get(workerId);
  if (!expected || expected.length < 32 || expected === config.worker.authSecret) return false;

  const supplied = Buffer.from(nodeSecret);
  const stored = Buffer.from(expected);
  return supplied.length === stored.length && timingSafeEqual(supplied, stored);
}

export const WORKER_PROCESSING_STATUSES = ["ASSIGNED", "ACKED", "CHECKING_METADATA", "DOWNLOADING", "UPLOADING"];
export const WORKER_ACTIVE_STATUSES = [...WORKER_PROCESSING_STATUSES, "UPLOAD_PENDING"];
