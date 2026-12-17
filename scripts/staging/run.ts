import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const action = process.argv[2] ?? "check";
if (!["check", "recovery", "up", "down"].includes(action)) {
  throw new Error("Use check, recovery, up or down.");
}

const context = spawnSync("docker", ["context", "show"], { encoding: "utf8" });
if (context.status !== 0) throw new Error("Docker is required.");
const dockerContext = context.stdout.trim();
const endpoint = spawnSync(
  "docker",
  ["context", "inspect", dockerContext, "--format", "{{.Endpoints.docker.Host}}"],
  { encoding: "utf8" },
);
if (
  endpoint.status !== 0 ||
  !/^(npipe|unix):\/\//.test(endpoint.stdout.trim()) ||
  (process.env.DOCKER_HOST && !/^(npipe|unix):\/\//.test(process.env.DOCKER_HOST))
) {
  throw new Error("This staging command requires a local Docker context.");
}

const disposable = action === "check" || action === "recovery";
const project = disposable ? "radio-staging-check-" + randomBytes(4).toString("hex") : "radio-staging";
const port = process.env.RADIO_STAGING_PORT ?? (action === "check" ? "18766" : "18765");
const remoteCredentialFile = process.env.RADIO_STAGING_R2_CREDENTIAL_FILE;
const infisicalCredentialFile = process.env.RADIO_STAGING_INFISICAL_CREDENTIAL_FILE;
if (action === "check" && remoteCredentialFile && infisicalCredentialFile) {
  throw new Error("Choose either the staging Infisical identity or a direct R2 credential.");
}
const remoteCredentials = action === "check" && remoteCredentialFile
  ? readStagingR2Credential(remoteCredentialFile)
  : null;
const infisicalCredentials = action === "check" && infisicalCredentialFile
  ? readStagingInfisicalCredential(infisicalCredentialFile)
  : null;
const useRemoteStorage = remoteCredentials !== null || infisicalCredentials !== null;
const expectedAccessKey = process.env.RADIO_STAGING_EXPECTED_R2_ACCESS_KEY_ID;
if (action === "check" && expectedAccessKey && (!useRemoteStorage || !/^[a-f0-9]{32}$/.test(expectedAccessKey))) {
  throw new Error("The expected R2 access key must belong to a remote staging check.");
}
const accessKey = "GK" + randomBytes(16).toString("hex");
const secretKey = randomBytes(32).toString("hex");
if (!/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
  throw new Error("RADIO_STAGING_PORT must be a local port from 1024 to 65535.");
}

function readStagingR2Credential(file: string): string[] {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_ENDPOINT } =
    parseEnv(readFileSync(file, "utf8"));
  if (
    !R2_ACCOUNT_ID || !/^[a-f0-9]{32}$/.test(R2_ACCOUNT_ID) ||
    !R2_ACCESS_KEY_ID || !/^[a-f0-9]{32}$/.test(R2_ACCESS_KEY_ID) ||
    !R2_SECRET_ACCESS_KEY || !/^[a-f0-9]{64}$/.test(R2_SECRET_ACCESS_KEY) ||
    !R2_BUCKET || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(R2_BUCKET) ||
    !R2_BUCKET.split("-").includes("staging")
  ) {
    throw new Error("Use a dedicated Cloudflare credential for a bucket with 'staging' in its name.");
  }
  const allowedEndpoints = ["", ".eu", ".us", ".fedramp"]
    .map((region) => `https://${R2_ACCOUNT_ID}${region}.r2.cloudflarestorage.com`);
  if (R2_ENDPOINT && !allowedEndpoints.includes(R2_ENDPOINT)) {
    throw new Error("The staging R2 endpoint must belong to the configured Cloudflare account.");
  }
  return [
    "R2_ACCOUNT_ID=" + R2_ACCOUNT_ID,
    "R2_ACCESS_KEY_ID=" + R2_ACCESS_KEY_ID,
    "R2_SECRET_ACCESS_KEY=" + R2_SECRET_ACCESS_KEY,
    "R2_BUCKET=" + R2_BUCKET,
    "R2_ENDPOINT=" + (R2_ENDPOINT || allowedEndpoints[0]),
    "R2_PREFIX=" + project,
  ];
}

function readStagingInfisicalCredential(file: string): string[] {
  const {
    INFISICAL_CLIENT_ID,
    INFISICAL_CLIENT_SECRET,
    INFISICAL_PROJECT_ID,
    INFISICAL_ENVIRONMENT,
    BACKUP_R2_EXPECTED_ACCOUNT_ID,
    BACKUP_R2_EXPECTED_BUCKET,
  } = parseEnv(readFileSync(file, "utf8"));
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  if (
    !INFISICAL_CLIENT_ID || !uuid.test(INFISICAL_CLIENT_ID) ||
    !INFISICAL_PROJECT_ID || !uuid.test(INFISICAL_PROJECT_ID) ||
    !INFISICAL_CLIENT_SECRET || !/^[A-Za-z0-9._~-]+$/.test(INFISICAL_CLIENT_SECRET) ||
    INFISICAL_ENVIRONMENT !== "staging" ||
    !BACKUP_R2_EXPECTED_ACCOUNT_ID || !/^[a-f0-9]{32}$/.test(BACKUP_R2_EXPECTED_ACCOUNT_ID) ||
    !BACKUP_R2_EXPECTED_BUCKET || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(BACKUP_R2_EXPECTED_BUCKET) ||
    !BACKUP_R2_EXPECTED_BUCKET.split("-").includes("staging")
  ) {
    throw new Error("Use a dedicated Infisical identity for the staging environment and a staging R2 bucket.");
  }
  return [
    `INFISICAL_CLIENT_ID=${INFISICAL_CLIENT_ID}`,
    `INFISICAL_CLIENT_SECRET=${INFISICAL_CLIENT_SECRET}`,
    `INFISICAL_PROJECT_ID=${INFISICAL_PROJECT_ID}`,
    `INFISICAL_ENVIRONMENT=${INFISICAL_ENVIRONMENT}`,
    `BACKUP_R2_EXPECTED_ACCOUNT_ID=${BACKUP_R2_EXPECTED_ACCOUNT_ID}`,
    `BACKUP_R2_EXPECTED_BUCKET=${BACKUP_R2_EXPECTED_BUCKET}`,
  ];
}

function compose(args: string[], input?: string): void {
  const result = spawnSync("docker", [
    "--context", dockerContext, "compose", "--env-file", "scripts/staging/compose.env",
    "-p", project, "-f", "docker-compose.staging.yml",
    ...(useRemoteStorage ? ["-f", "scripts/staging/r2.compose.yml"] : []), ...args,
  ], {
    cwd: root,
    env: {
      ...process.env,
      RADIO_STAGING_PORT: port,
      RADIO_STAGING_ACCESS_KEY: accessKey,
      RADIO_STAGING_SECRET_KEY: secretKey,
      RADIO_STAGING_BACKUP_PREFIX: useRemoteStorage ? project : "",
    },
    stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"],
    input,
    timeout: 600_000,
  });
  if (result.status !== 0) throw new Error("Docker Compose failed: " + args.join(" "));
}

if (action === "down") {
  compose(["down", "--volumes"]);
} else {
  try {
    if (disposable) {
      compose(["run", "--rm", "--no-deps", "--build", "recovery"]);
    }
    if (action !== "recovery") {
      compose(["up", "-d", "--wait", "--wait-timeout", "150", "azuracast"]);
      const fixture = readFileSync(new URL("azuracast-init.sh", import.meta.url), "utf8").replace(/\r\n/g, "\n");
      compose(["exec", "-T", "azuracast", "sh", "-s"], fixture);
      compose(["build", "radio"]);
      const credentials = infisicalCredentials ?? remoteCredentials ?? [
        "R2_ACCESS_KEY_ID=" + accessKey,
        "R2_SECRET_ACCESS_KEY=" + secretKey,
        "R2_BUCKET=radio-staging-backups",
        "R2_ENDPOINT=http://storage:3900",
        "R2_PREFIX=staging",
      ];
      const loadMode = infisicalCredentials ? "--load-infisical" : "--load-credentials";
      compose(["run", "--rm", "--no-deps", "-T", "permissions", "bash", "/app/scripts/staging/permissions.sh", loadMode], credentials.join("\n") + "\n");
      compose(["up", "-d", "--wait", "--wait-timeout", "150", "radio", "gateway"]);
      if (action === "check") {
        if (!useRemoteStorage) compose(["exec", "-T", "storage", "/garage", "bucket", "create", "radio-staging-outside"]);
        compose(["exec", "-T", "radio", "node", "--disable-warning=ExperimentalWarning", "staging-check.ts"]);
        compose(["exec", "-T", "backup", "bash", "-euc", [
          'source /app/scripts/lib.sh; source /app/scripts/radio-backup-r2.sh; load_backup_r2',
          ...(!useRemoteStorage ? [
            'if result=$(backup_r2_aws s3api list-objects-v2 --bucket radio-staging-outside 2>&1); then exit 1; fi',
            'grep -Eq "AccessDenied|Forbidden" <<< "$result"',
          ] : []),
          'test "$(id -un)" = radio-backup',
          'test ! -w /staging/prisma/dev.db',
          'test ! -w /staging/storage',
          'set -- /staging/backups/daily/*.tar.gz',
          'checksum=$(sha256sum "$1"); test "${checksum%% *}" = "$(cat "$1.sha256")"',
          'set -- /staging/backups/.restored.*/dev.db; test "$#" -eq 1',
          'test "$(sqlite3 -readonly "$1" "PRAGMA integrity_check;")" = ok',
          'test "$(sqlite3 -readonly "$1" "SELECT value FROM staging_backup_probe;")" = before-backup',
          'echo "OK Restore / datos del snapshot recuperados en staging"',
        ].join("\n")]);
      } else {
        console.log("Preproducción de Radio disponible en http://127.0.0.1:" + port);
      }
    }
  } catch (error) {
    try { compose(["logs", "--tail", "40"]); } catch {}
    throw error;
  } finally {
    if (disposable) compose(["down", "--volumes"]);
  }
}
