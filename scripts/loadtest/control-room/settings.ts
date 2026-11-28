import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { parseRunArgs, PROFILES } from "../lib/cli.js";
import type { RunSettings, SettingsResponse } from "./model.ts";

const defaults: RunSettings = { profile: "smoke", path: "edge" };
const settingsKeys = new Set(["profile", "path", "vus", "duration", "vusMax", "instances"]);

export function prepareSettings(input: unknown): { settings: RunSettings; args: string[] } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("Envía una configuración válida.");
  }
  const fields = input as Record<string, unknown>;
  if (Object.keys(fields).some((key) => !settingsKeys.has(key))) {
    throw new Error("La configuración contiene campos no permitidos.");
  }
  const { profile, path, vus, duration, vusMax, instances } = fields;
  if (typeof profile !== "string" || !PROFILES.includes(profile)) throw new Error("Selecciona un perfil de k6.");
  if (path !== "edge" && path !== "origin") throw new Error("Selecciona edge u origin.");

  const settings: RunSettings = { profile, path };
  const flags = ["--path", path];
  if (profile.startsWith("capacity")) {
    if (vusMax !== undefined && vusMax !== 800 && vusMax !== 1600) throw new Error("Elige la escala de 800 o 1600 VUs.");
    if (vusMax !== undefined) {
      settings.vusMax = vusMax;
      flags.push("--vus-max", String(vusMax));
    }
    if (instances !== undefined) {
      if (typeof instances !== "number" || !Number.isSafeInteger(instances) || instances < 1) throw new Error("Ingresa un número entero de instancias mayor que cero.");
      settings.instances = instances;
      flags.push("--instances", String(instances));
    }
  } else {
    if (profile !== "search-isolated" && vus !== undefined) {
      if (typeof vus !== "number" || !Number.isSafeInteger(vus) || vus < 1) throw new Error("Ingresa un número entero de VUs mayor que cero.");
      settings.vus = vus;
      flags.push("--vus", String(vus));
    }
    if (duration !== undefined) {
      if (typeof duration !== "string" || !/^[1-9][0-9]{0,8}[smh]$/.test(duration)) throw new Error("Usa una duración positiva como 30s, 2m o 1h.");
      settings.duration = duration;
      flags.push("--duration", duration);
    }
  }

  const args = [profile, ...flags];
  parseRunArgs(args);
  return { settings, args };
}

export function settingsResponse(input: unknown): SettingsResponse {
  const { settings, args } = prepareSettings(input);
  return { settings, profiles: PROFILES, command: ["node", "scripts/loadtest/run.mjs", ...args].join(" ") };
}

export async function loadSettings(file: string): Promise<SettingsResponse> {
  try {
    return settingsResponse(JSON.parse(await readFile(file, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return settingsResponse(defaults);
    throw error;
  }
}

export async function saveSettings(file: string, settings: RunSettings): Promise<void> {
  const temporaryFile = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryFile, `${JSON.stringify(settings, null, 2)}\n`, { flag: "wx" });
    await rename(temporaryFile, file);
  } finally {
    await rm(temporaryFile, { force: true });
  }
}
