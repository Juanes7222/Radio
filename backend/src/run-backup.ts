import "./config/releaseRuntime";
import { execFile } from "child_process";
import fs from "fs";
import path from "path";

const RUN_TIMEOUT_MS = 15 * 60_000;

function resolveScriptPath(): string {
  const override = process.env.BACKUP_SCRIPT_PATH;
  if (override) return override;
  const candidates = [
    path.resolve(process.cwd(), "scripts", "radio-backup.sh"),
    path.resolve(process.cwd(), "..", "scripts", "radio-backup.sh"),
    path.resolve(__dirname, "..", "scripts", "radio-backup.sh"),
    path.resolve(__dirname, "..", "..", "scripts", "radio-backup.sh"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

async function main(): Promise<void> {
  if (process.argv[2] === "--r2-credentials") {
    try {
      const { resolveBackupR2Credentials } = await import("./config/backupR2Credentials");
      process.stdout.write(await resolveBackupR2Credentials(process.argv[3]));
    } catch {
      console.error("[run-backup] Could not load the dedicated R2 credential from Infisical.");
      process.exitCode = 1;
    }
    return;
  }

  const script = resolveScriptPath();
  if (!fs.existsSync(script)) {
    console.error(`[run-backup] Backup script not found: ${script}`);
    process.exit(1);
  }

  await new Promise<void>((resolve, reject) => {
    const child = execFile(
      "bash",
      [script],
      { timeout: RUN_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
      (err) => {
        if (err) reject(err);
        else resolve();
      }
    );
    child.stdout?.pipe(process.stdout);
    child.stderr?.pipe(process.stderr);
  });
  console.log("[run-backup] Done");
}

main().catch((err: unknown) => {
  console.error("[run-backup] Failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
