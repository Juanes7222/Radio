import { spawn } from "node:child_process";
import { chmodSync, rmSync } from "node:fs";
import { createConnection, createServer } from "node:net";

const socketPath = "/staging/control/backup.sock";

if (process.argv[2] === "serve") {
  if (process.getuid?.() === 0) throw new Error("Run the backup service as its dedicated user.");
  rmSync(socketPath, { force: true });
  createServer((socket) => {
    socket.on("error", () => {});
    const child = spawn(process.execPath, ["/app/backend/dist/run-backup.js"], { stdio: "inherit" });
    child.on("error", () => socket.end("1"));
    child.on("exit", (code) => socket.end(String(code ?? 1)));
  }).listen(socketPath, () => chmodSync(socketPath, 0o660));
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
