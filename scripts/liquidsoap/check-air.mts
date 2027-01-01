import { readFileSync } from "node:fs";

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function playlistName(value: unknown): string {
  return typeof value === "string"
    ? value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
    : "";
}

try {
  const [planPath, nowPlayingPath, schedulePath] = process.argv.slice(2);
  const plan = record(readJson(planPath));
  const station = record(readJson(nowPlayingPath));
  const schedule = readJson(schedulePath);
  const music = Array.isArray(plan.music) ? new Set(plan.music.map(playlistName).filter(Boolean)) : new Set();
  const current = record(station.now_playing);
  const next = record(station.playing_next);
  const now = Date.now() / 1000;

  if (station.is_online !== true || record(station.live).is_live !== false) {
    throw new Error("Hay un DJ al aire o no se pudo confirmar el estado de la señal.");
  }
  if (!music.has(playlistName(current.playlist)) || !music.has(playlistName(next.playlist))) {
    throw new Error("La pista actual o la siguiente no pertenecen a una lista de rotación libre.");
  }
  if (!Array.isArray(schedule) || schedule.some((item: unknown) => {
    const { start_timestamp: start, end_timestamp: end, is_now: active } = record(item);
    return typeof start !== "number" || !Number.isFinite(start) ||
      typeof end !== "number" || !Number.isFinite(end) ||
      active === true || (start <= now + 120 && end > now);
  })) {
    throw new Error("Hay un programa reservado en curso o próximo, o su horario no se pudo confirmar.");
  }

  const { played_at: start, duration } = current;
  const { crossfade } = plan;
  if (typeof start !== "number" || !Number.isFinite(start) ||
      typeof duration !== "number" || !Number.isFinite(duration) || duration <= 0 ||
      typeof crossfade !== "number" || !Number.isFinite(crossfade) || crossfade < 0 ||
      start + duration < now - 3) {
    throw new Error("AzuraCast todavía no publica un final de pista fiable.");
  }
  process.stdout.write(String(Math.max(0, Math.ceil(start + duration - now - crossfade))));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
