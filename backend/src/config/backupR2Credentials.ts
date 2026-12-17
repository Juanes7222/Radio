import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { loadInfisicalSecrets } from "@radio/infisical-config";

export async function resolveBackupR2Credentials(identityFile: string): Promise<string> {
  const {
    INFISICAL_CLIENT_ID: clientId,
    INFISICAL_CLIENT_SECRET: clientSecret,
    INFISICAL_PROJECT_ID: projectId,
    INFISICAL_ENVIRONMENT: environment,
    BACKUP_R2_EXPECTED_ACCOUNT_ID: accountId,
    BACKUP_R2_EXPECTED_BUCKET: bucket,
  } = parseEnv(await readFile(identityFile, "utf8"));

  if (!clientId || !clientSecret || !projectId || !environment || !accountId || !bucket) {
    throw new Error("Dedicated Infisical backup configuration is incomplete.");
  }

  const secrets = await loadInfisicalSecrets({
    clientId,
    clientSecret,
    projectId,
    environment,
    secretPath: "/",
  });
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_ENDPOINT } = secrets;
  if (
    R2_ACCOUNT_ID !== accountId || !/^[a-f0-9]{32}$/.test(accountId) ||
    !R2_ACCESS_KEY_ID || !/^[a-f0-9]{32}$/.test(R2_ACCESS_KEY_ID) ||
    !R2_SECRET_ACCESS_KEY || !/^[a-f0-9]{64}$/.test(R2_SECRET_ACCESS_KEY) ||
    R2_BUCKET !== bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)
  ) {
    throw new Error("Infisical did not provide a valid credential for the configured backup account and bucket.");
  }

  const endpoints = ["", ".eu", ".us", ".fedramp"]
    .map((region) => `https://${R2_ACCOUNT_ID}${region}.r2.cloudflarestorage.com`);
  if (R2_ENDPOINT && !endpoints.includes(R2_ENDPOINT)) {
    throw new Error("The R2 endpoint does not belong to the configured backup account.");
  }

  return [
    `R2_ACCOUNT_ID=${R2_ACCOUNT_ID}`,
    `R2_ACCESS_KEY_ID=${R2_ACCESS_KEY_ID}`,
    `R2_SECRET_ACCESS_KEY=${R2_SECRET_ACCESS_KEY}`,
    `R2_BUCKET=${R2_BUCKET}`,
    `R2_ENDPOINT=${R2_ENDPOINT || endpoints[0]}`,
  ].join("\n");
}
