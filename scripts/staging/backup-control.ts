import { execFile, spawn } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { createConnection, createServer } from "node:net";

const socketPath = "/staging/control/backup.sock";
const restoreSocketPath = "/staging/control/restore.sock";

function listenForRestores(): void {
  let restoring = false;
  let lastRestore: string | undefined;
  rmSync(restoreSocketPath, { force: true });
  createServer((socket) => {
    let request = "";
    socket.on("error", () => {});
    socket.setTimeout(5_000, () => socket.destroy());
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      request += chunk;
      if (request.length > 16) return socket.end("failed");
      if (!request.endsWith("\n")) return;
      socket.pause();
      socket.setTimeout(0);
      if (!/^\d{8}-\d{6}\n$/.test(request)) return socket.end("failed");
      if (restoring) return socket.end("busy");
      restoring = true;
      const target = mkdtempSync("/staging/backups/.restored.");
      execFile("bash", [
        "/app/scripts/radio-restore.sh", "--from=r2", "--date=" + request.trim(), "--into=" + target,
      ], { timeout: 120_000 }, (error, stdout, stderr) => {
        restoring = false;
        if (error) {
          rmSync(target, { recursive: true, force: true });
          console.error("[staging restore]", stderr || stdout || error.message);
          socket.end("failed");
          return;
        }
        if (lastRestore) rmSync(lastRestore, { recursive: true, force: true });
        lastRestore = target;
        console.log(stdout.trim());
        socket.end("restored");
      });
    });
  }).listen(restoreSocketPath, () => chmodSync(restoreSocketPath, 0o660));
}

if (process.argv[2] === "serve") {
  if (process.getuid?.() === 0) throw new Error("Run the backup service as its dedicated user.");
  rmSync(socketPath, { force: true });
  createServer((socket) => {
    socket.on("error", () => {});
    const child = spawn(process.execPath, ["/app/backend/dist/run-backup.js"], { stdio: "inherit" });
    child.on("error", () => socket.end("1"));
    child.on("exit", (code) => socket.end(String(code ?? 1)));
  }).listen(socketPath, () => chmodSync(socketPath, 0o660));
  listenForRestores();
} else if (process.argv[2] === "request") {
  const socket = createConnection(socketPath);
  let status = "";
  socket.setEncoding("utf8");
  socket.on("data", (data) => { status += data; });
  socket.on("end", () => { process.exitCode = status === "0" ? 0 : 1; });
  socket.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
} else {
  throw new Error("Use serve or request.");
}
