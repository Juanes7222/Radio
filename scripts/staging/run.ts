import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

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
if (!/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
  throw new Error("RADIO_STAGING_PORT must be a local port from 1024 to 65535.");
}

function compose(args: string[], input?: string): void {
  const result = spawnSync("docker", [
    "--context", dockerContext, "compose", "--env-file", "scripts/staging/compose.env",
    "-p", project, "-f", "docker-compose.staging.yml", ...args,
  ], {
    cwd: root,
    env: { ...process.env, RADIO_STAGING_PORT: port },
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
      compose(["up", "-d", "--build", "--wait", "--wait-timeout", "150", "radio", "gateway"]);
      if (action === "check") {
        compose(["exec", "-T", "radio", "node", "--disable-warning=ExperimentalWarning", "staging-check.ts"]);
        compose(["exec", "-T", "backup", "bash", "-euc", [
          'test "$(id -un)" = radio-backup',
          'test ! -w /staging/prisma/dev.db',
          'test ! -w /staging/storage',
          'set -- /staging/backups/daily/*.tar.gz',
          'checksum=$(sha256sum "$1"); test "${checksum%% *}" = "$(cat "$1.sha256")"',
          'dir=$(mktemp -d); tar -xzf "$1" -C "$dir"',
          'test "$(sqlite3 "$dir/dev.db" "PRAGMA integrity_check;")" = ok',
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
