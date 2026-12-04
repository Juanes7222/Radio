import { intEnvOr, keyValueEnvOr, requiredEnv } from "./env";

const authSecret = requiredEnv("WORKER_AUTH_SECRET");
const nodeSecrets = new Map(Object.entries(keyValueEnvOr("WORKER_NODE_SECRETS")));
const distinctSecrets = new Set(nodeSecrets.values());
if (distinctSecrets.size !== nodeSecrets.size || [...distinctSecrets].some((secret) =>
  secret.length < 32 || secret.length > 256 || secret === authSecret)) {
  throw new Error("WORKER_NODE_SECRETS must contain distinct per-worker secrets of 32–256 characters");
}

export const workersConfig = {
  authSecret,
  nodeSecrets,
  port: intEnvOr("WS_PORT", 3001),
  heartbeatTimeoutMs: intEnvOr("WORKER_HEARTBEAT_TIMEOUT_MS", 60_000),
  jobDispatchIntervalMs: intEnvOr("JOB_DISPATCH_INTERVAL_MS", 2000),
};
