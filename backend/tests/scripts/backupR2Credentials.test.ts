import { readFile } from "node:fs/promises";
import { afterEach, expect, test, vi } from "vitest";
import { loadInfisicalSecrets } from "@radio/infisical-config";
import { resolveBackupR2Credentials } from "../../src/config/backupR2Credentials";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock("@radio/infisical-config", () => ({ loadInfisicalSecrets: vi.fn() }));

const identityFile = "/etc/radio/backup-infisical.env";
const accountId = "a".repeat(32);
const secrets = {
  R2_ACCOUNT_ID: accountId,
  R2_ACCESS_KEY_ID: "b".repeat(32),
  R2_SECRET_ACCESS_KEY: "c".repeat(64),
  R2_BUCKET: "radio-backups-staging",
};

function mockIdentity(): void {
  vi.mocked(readFile).mockResolvedValue([
    "INFISICAL_CLIENT_ID=backup-client",
    "INFISICAL_CLIENT_SECRET=backup-secret",
    "INFISICAL_PROJECT_ID=backup-project",
    "INFISICAL_ENVIRONMENT=staging",
    `BACKUP_R2_EXPECTED_ACCOUNT_ID=${accountId}`,
    "BACKUP_R2_EXPECTED_BUCKET=radio-backups-staging",
  ].join("\n"));
}

afterEach(() => vi.resetAllMocks());

test("loads only the R2 values from the configured staging project", async () => {
  mockIdentity();
  vi.mocked(loadInfisicalSecrets).mockResolvedValue({ ...secrets, JWT_SECRET: "exclude-this-value" });

  const resolved = await resolveBackupR2Credentials(identityFile);

  expect(loadInfisicalSecrets).toHaveBeenCalledWith({
    clientId: "backup-client",
    clientSecret: "backup-secret",
    projectId: "backup-project",
    environment: "staging",
    secretPath: "/",
  });
  expect(resolved).toContain(`R2_ENDPOINT=https://${accountId}.r2.cloudflarestorage.com`);
  expect(resolved).not.toContain("exclude-this-value");
});

test("rejects credentials for a different account, bucket or endpoint", async () => {
  mockIdentity();
  vi.mocked(loadInfisicalSecrets).mockResolvedValueOnce({ ...secrets, R2_ACCOUNT_ID: "d".repeat(32) });
  await expect(resolveBackupR2Credentials(identityFile)).rejects.toThrow("configured backup account and bucket");

  vi.mocked(loadInfisicalSecrets).mockResolvedValueOnce({ ...secrets, R2_BUCKET: "radio-backups" });
  await expect(resolveBackupR2Credentials(identityFile)).rejects.toThrow("configured backup account and bucket");

  vi.mocked(loadInfisicalSecrets).mockResolvedValueOnce({ ...secrets, R2_ENDPOINT: "https://example.invalid" });
  await expect(resolveBackupR2Credentials(identityFile)).rejects.toThrow("configured backup account");
});

test("propagates Infisical failures so a configured identity cannot fall back", async () => {
  mockIdentity();
  vi.mocked(loadInfisicalSecrets).mockRejectedValue(new Error("Authentication failed"));
  await expect(resolveBackupR2Credentials(identityFile)).rejects.toThrow("Authentication failed");
});
