import { randomUUID } from "node:crypto";
import { copyFile, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { config } from "../../config";
import { logger } from "../../shared/logger/logger";
import { getAudioDuration, mixWithBed } from "./tts.service";
import type { AnnouncementSettings } from "./settings.service";
import type { GenerationResult } from "./audioGeneration.service";

const directory = config.locutor.bridgeDir;
const MINUTE_MS = 60_000;
const OUTPUT_MARGIN_MS = 3_000;

export interface TrackState {
  track: string;
  playlist: number;
  measuredAt: number;
  remainingMs: number;
  bufferMs: number;
}

export type BridgeState =
  | { kind: "music"; track: TrackState }
  | { kind: "live" | "unavailable"; detail: string };

export function parseBridgeState(value: unknown, now: number): BridgeState {
  if (!value || typeof value !== "object") {
    return { kind: "unavailable", detail: "Estado inválido de Liquidsoap" };
  }
  const data = value as Record<string, unknown>;
  if (typeof data.now !== "number" || !Number.isFinite(data.now) ||
      Math.abs(now - data.now * 1000) > 3500) {
    return { kind: "unavailable", detail: "Liquidsoap no actualiza state.json o los relojes no coinciden" };
  }
  if (data.live === true) return { kind: "live", detail: "Hay una transmisión en vivo" };
  if (data.live !== false) {
    return { kind: "unavailable", detail: "Liquidsoap no informa si hay un DJ al aire" };
  }
  if (
    typeof data.track !== "string" || !/^\d{13}$/.test(data.track) ||
    typeof data.playlist !== "string" || !/^[1-9]\d{0,9}$/.test(data.playlist)
  ) {
    return { kind: "unavailable", detail: "La pista en Liquidsoap no identifica su lista de reproducción" };
  }
  if (typeof data.remaining !== "number" || !Number.isFinite(data.remaining) ||
      data.remaining < 0 || typeof data.buffer !== "number" ||
      !Number.isFinite(data.buffer) || data.buffer < 0 || data.buffer > 30) {
    return { kind: "unavailable", detail: "Liquidsoap no pudo medir el final de la pista" };
  }
  return {
    kind: "music",
    track: {
      track: data.track, playlist: Number(data.playlist),
      measuredAt: data.now * 1000, remainingMs: data.remaining * 1000, bufferMs: data.buffer * 1000,
    },
  };
}

async function readJson(name: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path.join(directory, name), "utf8"));
  } catch {
    return null;
  }
}

export async function readBridgeState(): Promise<BridgeState> {
  if (!path.isAbsolute(directory) || path.resolve(directory) === path.parse(path.resolve(directory)).root) {
    return { kind: "unavailable", detail: "LOCUTOR_BRIDGE_DIR debe apuntar a una carpeta privada compartida" };
  }
  try {
    const value: unknown = JSON.parse(await readFile(path.join(directory, "state.json"), "utf8"));
    return parseBridgeState(value, Date.now());
  } catch (error) {
    if (error instanceof SyntaxError) {
      return { kind: "unavailable", detail: "state.json de Liquidsoap contiene datos inválidos" };
    }
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { kind: "unavailable", detail: "Falta state.json en el enlace con Liquidsoap. Revisa la carpeta compartida y el script de la estación" };
    }
    return { kind: "unavailable", detail: "No se pudo leer state.json de Liquidsoap. Revisa los permisos de la carpeta compartida" };
  }
}

/** Both limits apply to the selector upstream of the crossfade buffer. */
export function selectionWindow(targetMs: number, durationMs: number, bufferMs: number, deadline: number) {
  const start = Math.floor(targetMs / MINUTE_MS) * MINUTE_MS;
  const stop = Math.min(start + MINUTE_MS, deadline) - durationMs - bufferMs - OUTPUT_MARGIN_MS;
  if (!Number.isFinite(stop) || durationMs <= 0 || stop <= start) return null;
  return { start: start / 1000, stop: stop / 1000 };
}

async function prepareFile(audio: GenerationResult, outputPath: string, settings: AnnouncementSettings) {
  const beds = settings.bedVolume > 0
    ? (await readdir(settings.bedsDir).catch(() => [] as string[]))
      .filter((name) => /\.(mp3|ogg|m4a|wav)$/i.test(name))
    : [];
  if (beds.length) {
    try {
      await mixWithBed({
        voicePath: audio.filepath,
        bedPath: path.join(settings.bedsDir, beds[Math.floor(Math.random() * beds.length)]),
        outputPath,
        durationSeconds: audio.durationMs / 1000,
        bedVolume: settings.bedVolume,
        tailSeconds: Math.min(settings.trailingSilenceSeconds, 1),
      });
      return;
    } catch {
      logger.warn("PlaybackJob", "Instrumental unavailable, using voice only");
    }
  }
  await copyFile(audio.filepath, outputPath);
}

export async function prepareNotice(audio: GenerationResult, settings: AnnouncementSettings) {
  const id = randomUUID().replaceAll("-", "");
  const filepath = path.join(directory, id + ".mp3");
  const cleanup = async () => {
    await unlink(filepath).catch(() => {});
    await unlink(filepath + ".tmp").catch(() => {});
  };
  try {
    await prepareFile(audio, filepath, settings);
    const durationMs = Math.ceil(await getAudioDuration(filepath) * 1000);
    if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("Audio sin duración válida");
    return { id, filepath, durationMs, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function publishNotice(
  notice: Awaited<ReturnType<typeof prepareNotice>>,
  track: string,
  window: { start: number; stop: number }
): Promise<void> {
  const temp = notice.filepath + ".tmp";
  await writeFile(temp, JSON.stringify({ id: notice.id, track, ...window }));
  await rename(temp, path.join(directory, "offer.json"));
}

export async function withdrawNotice(id: string): Promise<void> {
  const manifest = await readJson("offer.json");
  if (manifest && typeof manifest === "object" && "id" in manifest && manifest.id === id) {
    await unlink(path.join(directory, "offer.json")).catch(() => {});
  }
}

export async function confirmedAt(id: string): Promise<Date | null> {
  const result = await readJson("played.json");
  if (!result || typeof result !== "object" || !("id" in result) || result.id !== id ||
      !("now" in result) || typeof result.now !== "number" || !Number.isFinite(result.now)) return null;
  const time = result.now * 1000;
  return Math.abs(Date.now() - time) < 60_000 ? new Date(time) : null;
}
