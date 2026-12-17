import { existsSync } from "node:fs";
import { createConnection } from "node:net";

const socketPath = "/staging/control/restore.sock";

export function canRestoreInStaging(): boolean {
  return process.env.RADIO_STAGING_BACKUP_RESTORE === "true"
    && process.env.DATABASE_URL === "file:/staging/prisma/dev.db"
    && process.env.RADIO_BACKEND_RELEASE === "staging-release"
    && existsSync(socketPath);
}

export async function restoreInStaging(stamp: string): Promise<"restored" | "busy" | "failed"> {
  return new Promise((resolve) => {
    const socket = createConnection(socketPath, () => socket.write(stamp + "\n"));
    let result = "";
    socket.setEncoding("utf8");
    socket.setTimeout(125_000, () => socket.destroy());
    socket.on("data", (chunk: string) => {
      result += chunk;
      if (result.length > 10) socket.destroy();
    });
    socket.on("error", () => resolve("failed"));
    socket.on("close", () => resolve(result === "restored" || result === "busy" ? result : "failed"));
  });
}
