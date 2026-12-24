import { execSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { parseRunArgs, reportFilename } from "./lib/cli.js";
import { isEmailRecipientsEmpty, secretGuardFailure, writeGuardFailure } from "./lib/guards.js";
import { readFeedbackCategory } from "./lib/feedback-category.mjs";
import { DATA_POLICY_VERSION } from "../../packages/types/src/privacy.ts";

const harnessDir = dirname(fileURLToPath(import.meta.url));
const stopFile = join(harnessDir, ".stop");
const k6Binary = process.platform === "win32" ? "k6.exe" : "k6";

function publish(event) {
  if (process.connected) process.send(event, () => {});
}

function fail(message, code) {
  console.error(message);
  process.exit(code);
}

function timestampNow() {
  return new Date().toISOString().replace(/[-:.]/g, "");
}

async function main() {
  const args = parseRunArgs(process.argv.slice(2));
  if (args.path) {
    process.env.K6_PATH = args.path;
  }
  if (args.duration) {
    process.env.K6_DURATION = args.duration;
  }
  if (args.profile.startsWith("capacity")) {
    if (args.vusMax !== undefined) {
      process.env.K6_VUS_MAX = String(args.vusMax);
    }
    delete process.env.K6_VUS;
  } else if (args.vus !== undefined) {
    process.env.K6_VUS = String(args.vus);
  }

  const secretFailure = secretGuardFailure(args.profile, process.env);
  if (secretFailure) {
    fail(secretFailure.message, secretFailure.code);
  }

  if (args.profile === "public-writes") {
    const guardFailure = writeGuardFailure(process.env);
    if (guardFailure) {
      fail(guardFailure.message, guardFailure.code);
    }
    let recipients;
    try {
      recipients = execSync(process.env.K6_EMAIL_CHECK_COMMAND, {
        encoding: "utf8",
        timeout: 15000,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      fail(`Email guard command failed: ${error.message ?? String(error)}`, 3);
    }
    if (!isEmailRecipientsEmpty(recipients ?? "")) {
      fail(
        "PRAYER_EMAIL_RECIPIENTS is not empty in radio-backend. Empty it in Infisical and run pm2 restart radio-backend before the maintenance window.",
        3
      );
    }
    process.env.K6_FEEDBACK_CATEGORY = readFeedbackCategory("SUGERENCIA");
    process.env.K6_DATA_POLICY_VERSION = DATA_POLICY_VERSION;
  }

  const config = loadConfig();
  const scenario = join(harnessDir, "scenarios", `${args.profile}.js`);
  if (!existsSync(scenario)) {
    fail(`Missing scenario: ${scenario}`, 2);
  }

  const marker = String(Date.now());
  process.env.K6_MARKER = marker;
  console.log(`K6_MARKER=${marker}`);

  mkdirSync("reports", { recursive: true });

  const instances = args.instances ?? 1;
  process.env.K6_INSTANCES = String(instances);
  const timestamp = timestampNow();
  const children = [];
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    publish({ type: "stopping" });
    for (const child of children) child.kill();
  };
  const onMessage = (message) => {
    if (message?.type === "stop") stop();
  };
  if (process.connected) {
    process.on("message", onMessage);
    process.once("disconnect", stop);
  }
  publish({ type: "started", marker });

  const stopWatcher = setInterval(() => {
    if (!existsSync(stopFile)) {
      return;
    }
    unlinkSync(stopFile);
    console.log(".stop detected: terminating k6. The run is truncated; the JSON output is partial evidence.");
    stop();
  }, 500);

  const runInstance = (instanceId) =>
    new Promise((resolve) => {
      const report = reportFilename(args.profile, config.path, instanceId, timestamp);
      publish({ type: "instance", id: instanceId, report, status: "starting", exitCode: null });
      const child = spawn(
        k6Binary,
        ["run", scenario, "--out", `json=${report}`],
        {
          stdio: "inherit",
          env: { ...process.env, K6_INSTANCE_ID: String(instanceId) },
        }
      );
      children.push(child);
      child.once("spawn", () => publish({ type: "instance", id: instanceId, report, status: "running", exitCode: null }));
      child.on("error", (error) => {
        console.error(`Failed to start k6: ${error.message}`);
      });
      child.once("close", (code) => {
        publish({ type: "instance", id: instanceId, report, status: stopped ? "truncated" : code === 0 ? "finished" : "failed", exitCode: code });
        resolve(stopped ? 0 : (code ?? 1));
      });
    });

  try {
    const exitCodes = await Promise.all(
      Array.from({ length: instances }, (_, index) => runInstance(index + 1))
    );
    if (exitCodes.some((code) => code !== 0)) {
      process.exitCode = 1;
    }
  } finally {
    clearInterval(stopWatcher);
    process.removeListener("message", onMessage);
    process.removeListener("disconnect", stop);
    if (process.connected) process.disconnect();
  }
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error), 2));
