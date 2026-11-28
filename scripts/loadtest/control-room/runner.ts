import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../config.js";
import { secretGuardFailure, writeGuardFailure } from "../lib/guards.js";
import type { ManagedRun, RunInstance, RunSettings } from "./model.ts";
import { reportFile } from "./reports.ts";

export class RunConflict extends Error {}

export function createRunner({ file = fileURLToPath(new URL("../run.mjs", import.meta.url)), env = process.env } = {}) {
  let run: ManagedRun | null = null;
  let child: ReturnType<typeof fork> | null = null;
  let stopConfirmed = false;

  function start(settings: RunSettings, args: string[]): ManagedRun {
    if (child) throw new RunConflict("Ya hay una prueba en ejecución en esta sala.");
    if ((settings.instances ?? 1) > 2) throw new Error("Desde la sala puedes ejecutar hasta dos instancias, como en el runbook.");
    if (secretGuardFailure(settings.profile, env)) {
      throw new Error("Configura las credenciales de este perfil según el runbook y vuelve a iniciar la sala.");
    }
    const writeGuard = settings.profile === "public-writes" ? writeGuardFailure(env) : null;
    if (writeGuard) {
      const variable = writeGuard.code === 2 ? "K6_ALLOW_WRITES" : "K6_EMAIL_CHECK_COMMAND";
      throw new Error(`Configura ${variable} según el runbook y vuelve a iniciar la sala.`);
    }
    const targetVariable = settings.path === "edge" ? "K6_BASE_URL" : "K6_ORIGIN_URL";
    try {
      loadConfig({ ...env, K6_PATH: settings.path });
    } catch {
      throw new Error(`Configura ${targetVariable} según el runbook y vuelve a iniciar la sala.`);
    }

    const state: ManagedRun = {
      id: randomUUID(), settings, status: "starting", marker: null, startedAt: Date.now(),
      finishedAt: null, instances: [], error: null,
    };
    const process = fork(file, args, { env, stdio: ["ignore", "inherit", "inherit", "ipc"], execArgv: [] });
    child = process;
    run = state;
    stopConfirmed = false;

    process.on("message", (message) => {
      if (typeof message !== "object" || message === null) return;
      const event = message as Record<string, unknown>;
      if (event.type === "started" && typeof event.marker === "string" && /^\d+$/.test(event.marker)) {
        state.marker = event.marker;
        if (state.status === "starting") state.status = "running";
      }
      if (event.type === "stopping") {
        stopConfirmed = true;
        state.status = "stopping";
      }
      if (event.type !== "instance" || typeof event.report !== "string" || !event.report.startsWith("reports/")) return;
      const report = reportFile(event.report.slice("reports/".length));
      const { status, exitCode } = event;
      if (!report || report.path !== settings.path || report.profile !== settings.profile || report.instance !== event.id) return;
      if (status !== "starting" && status !== "running" && status !== "finished" && status !== "failed" && status !== "truncated") return;
      const instance: RunInstance = { id: report.instance, report: report.name, status, exitCode: typeof exitCode === "number" ? exitCode : null };
      state.instances = [...state.instances.filter(({ id }) => id !== instance.id), instance].sort((a, b) => a.id - b.id);
    });

    process.once("error", () => { state.error = "No se pudo acceder al proceso de k6. Revisa la terminal de la sala."; });
    process.once("close", (code) => {
      child = null;
      state.finishedAt = Date.now();
      state.status = stopConfirmed ? "truncated" : code === 0 && state.error === null ? "finished" : "failed";
      if (state.status === "failed" && !state.error) {
        state.error = state.instances.some(({ exitCode }) => exitCode === 99)
          ? "k6 incumplió uno o más umbrales. Revisa el reporte de la instancia."
          : "El arnés terminó con un error. Verifica k6 en el PATH y revisa la terminal de la sala.";
      }
      state.instances = state.instances.map((instance) => instance.status === "running" || instance.status === "starting"
        ? { ...instance, status: state.status === "truncated" ? "truncated" : "failed" }
        : instance);
    });
    return state;
  }

  function stop(id: string): ManagedRun {
    if (!run || run.id !== id || !child?.connected) throw new RunConflict("Esa prueba ya no está activa en la sala.");
    if (run.status === "stopping") return run;
    const state = run;
    const previousStatus = state.status;
    state.status = "stopping";
    child.send({ type: "stop" }, (error) => {
      if (error && !stopConfirmed && state.finishedAt === null) state.status = previousStatus;
    });
    return state;
  }

  return {
    start, stop,
    state: () => run,
    close() { if (child?.connected) child.disconnect(); },
  };
}
