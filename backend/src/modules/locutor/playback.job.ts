import { setTimeout as sleep } from "node:timers/promises";
import cron from "node-cron";
import type { AnnouncementSlot } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma";
import { logger } from "../../shared/logger/logger";
import { getStationDayStart, getStationTime } from "../../shared/utils/date";
import { ANNOUNCEMENT_WINDOW_MS, replanAnnouncements } from "./announcementPlan.service";
import { generateOrReuseAudio } from "./audioGeneration.service";
import { getGroupForHour } from "./timeSlotPlanner.service";
import { SARAH_VOICE } from "./tts/elevenLabs.provider";
import { getBooleanSetting, getTextSetting } from "../settings/settings.cache";
import { evaluateLiveState } from "./liveState.service";
import { getAnnouncementPolicy, getSettings } from "./settings.service";
import {
  confirmedAt, currentTrack, prepareNotice, publishNotice, selectionWindow, withdrawNotice,
  type TrackState,
} from "./liquidsoap.service";

const PREPARE_MS = 65_000;
let planning: Promise<number> | null = null;
let busy = false;

export async function rescheduleAnnouncements(date: Date = new Date()): Promise<number> {
  if (!planning) {
    planning = refreshPlan(date).finally(() => { planning = null; });
  }
  return planning;
}

async function refreshPlan(date: Date): Promise<number> {
  await prisma.announcementSlot.updateMany({
    where: {
      status: { in: ["pending", "deferred", "running"] },
      plannedFor: { lte: new Date(date.getTime() - ANNOUNCEMENT_WINDOW_MS) },
    },
    data: { status: "skipped", settledAt: date, reason: "Ventana vencida" },
  });
  return replanAnnouncements(date);
}

type Result =
  | { status: "skipped" | "failed"; reason: string }
  | { status: "played"; reason: string; playedAt: Date; audioId: string; durationMs: number };

function skip(reason: string): Result {
  return { status: "skipped", reason };
}

async function checkMusic(state: TrackState) {
  return evaluateLiveState({
    playlistId: state.playlist,
    respectLiveStreamer: true,
    respectScheduledPrograms: true,
  });
}

async function waitForConfirmation(id: string, state: TrackState, stop: number): Promise<Date | null> {
  const timeout = stop * 1000 + state.bufferMs + 3000;
  while (Date.now() < timeout) {
    const played = await confirmedAt(id);
    if (played) return played;
    const track = await currentTrack();
    if (!track || track.track !== state.track || track.live || !getBooleanSetting("announcements.enabled")) {
      await withdrawNotice(id);
      // A selected notice can still be crossing the output buffer.
      await sleep(state.bufferMs + 2000);
      return confirmedAt(id);
    }
    await sleep(750);
  }
  return confirmedAt(id);
}

async function tryTransition(state: TrackState, targetMs: number, deadline: number): Promise<Result | null> {
  const verdict = await checkMusic(state);
  if (!verdict.allowed) return skip(verdict.detail);

  const target = getStationTime(new Date(targetMs));
  const settings = await getSettings();
  if (!settings.enabled) return skip("Deshabilitado desde el panel");
  const policy = getAnnouncementPolicy();
  const playedToday = await prisma.announcementSlot.count({
    where: { planDate: target.dayKey, status: "played" },
  });
  if (playedToday >= policy.perDay) return skip("Tope diario de avisos");
  const recent = await prisma.announcementSlot.findMany({
    where: {
      status: "played",
      playedAt: { gte: new Date(targetMs - Math.max(settings.minGapMinutes, 60) * 60_000) },
    },
    select: { playedAt: true },
  });
  const starts = recent.flatMap(({ playedAt }) => playedAt ? [playedAt] : []);
  if (starts.some((start) => targetMs - start.getTime() < settings.minGapMinutes * 60_000)) {
    return skip("Separación mínima entre avisos");
  }
  if (starts.filter((start) => getStationTime(start).hour === target.hour).length >= settings.perHour) {
    return skip("Tope de avisos de la hora");
  }
  const audio = await generateOrReuseAudio({
    hour: target.hour, minutes: target.minute, group: getGroupForHour(target.hour), localOnly: true,
  });

  const notice = await prepareNotice(audio, settings);
  try {
    const window = selectionWindow(targetMs, notice.durationMs, state.bufferMs, deadline);
    if (!window || Date.now() >= window.stop * 1000) return null;

    const finalCheck = await checkMusic(state);
    if (!finalCheck.allowed) return skip(finalCheck.detail);
    const current = await currentTrack();
    if (!current || current.live || !getBooleanSetting("announcements.enabled")) return skip("Emisión no disponible");
    if (current.track !== state.track || current.playlist !== state.playlist ||
        current.bufferMs !== state.bufferMs || Date.now() >= window.stop * 1000) return null;

    const decisionMs = current.measuredAt + current.remainingMs;
    if (decisionMs < window.start * 1000 || decisionMs >= window.stop * 1000) return null;
    await publishNotice(notice, state.track, window);
    const playedAt = await waitForConfirmation(notice.id, state, window.stop);
    if (!playedAt) return skip("Liquidsoap no confirmó el aviso dentro del minuto previsto");
    const engine = audio.provider === "elevenlabs"
      ? (audio.voice === SARAH_VOICE ? "ElevenLabs (Sarah)" : "ElevenLabs")
      : "Kokoro";
    return {
      status: "played", playedAt, durationMs: notice.durationMs, audioId: audio.audioId,
      reason: `Reproducido entre canciones · ${engine} · ${audio.wasReused ? "banco" : "generado"} · ${audio.textRendered}`,
    };
  } finally {
    await withdrawNotice(notice.id);
    await notice.cleanup();
  }
}

async function runSlot(slot: AnnouncementSlot): Promise<Result> {
  const deadline = slot.plannedFor.getTime() + ANNOUNCEMENT_WINDOW_MS;
  const attempted = new Set<string>();
  const policy = getAnnouncementPolicy();
  while (Date.now() < deadline) {
    if (!getBooleanSetting("announcements.enabled")) return skip("Deshabilitado desde el panel");
    const state = await currentTrack();
    if (!state) return skip("Sin datos recientes de Liquidsoap o pista sin identificar");
    if (state.live) return skip("Hay una transmisión en vivo");
    const decisionMs = state.measuredAt + state.remainingMs;
    const targetMs = decisionMs + state.bufferMs;
    const target = getStationTime(new Date(targetMs));
    if (targetMs >= deadline || target.dayKey !== slot.planDate ||
        target.hour < policy.activeFromHour || target.hour >= policy.activeToHour) {
      return skip("La canción termina fuera de la ventana de cinco minutos");
    }

    if (state.remainingMs <= PREPARE_MS && state.remainingMs > 2500 && !attempted.has(state.track)) {
      attempted.add(state.track);
      const window = selectionWindow(targetMs, 6000, state.bufferMs, deadline);
      if (window && decisionMs >= window.start * 1000 && decisionMs < window.stop * 1000) {
        const result = await tryTransition(state, targetMs, deadline);
        if (result) return result;
      }
    }
    await sleep(2000);
  }
  return skip("Sin transición segura antes de vencer el aviso");
}

async function settle(slot: AnnouncementSlot, result: Result): Promise<void> {
  const played = result.status === "played" ? result : null;
  await prisma.$transaction([
    prisma.announcementSlot.update({
      where: { id: slot.id },
      data: {
        status: result.status, reason: result.reason, settledAt: new Date(),
        playedAt: played?.playedAt ?? null,
      },
    }),
    prisma.announcementRunLog.create({
      data: {
        slotId: slot.id, outcome: result.status, detail: result.reason,
        durationMs: played?.durationMs ?? null,
      },
    }),
    ...(played ? [prisma.generatedAudio.updateMany({
      where: { id: played.audioId },
      data: {
        useCount: { increment: 1 }, lastUsedAt: played.playedAt,
        lastUsedDate: getStationDayStart(played.playedAt),
      },
    })] : []),
  ]);
  logger.info("PlaybackJob", "Announcement settled", { slotId: slot.id, ...result });
}

export async function pollSlots(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const now = new Date();
    const start = new Date(now.getTime() - ANNOUNCEMENT_WINDOW_MS);
    const slot = await prisma.announcementSlot.findFirst({
      where: {
        planDate: getStationTime(now).dayKey, status: { in: ["pending", "deferred"] },
        plannedFor: { gt: start, lte: now },
      },
      orderBy: { plannedFor: "asc" },
    });
    if (!slot) return;
    const claim = await prisma.announcementSlot.updateMany({
      where: { id: slot.id, status: { in: ["pending", "deferred"] } },
      data: { status: "running", reason: "Esperando el final de la canción" },
    });
    if (!claim.count) return;
    const result = await runSlot(slot).catch((error: unknown): Result => {
      logger.error("PlaybackJob", "Announcement failed", { slotId: slot.id, error: String(error) });
      return { status: "failed", reason: "No se pudo preparar o entregar el aviso" };
    });
    await settle(slot, result);
  } finally {
    busy = false;
  }
}

export function registerPlaybackJob(): void {
  const plan = () => void rescheduleAnnouncements().catch((error) => {
    logger.error("PlaybackJob", "Replan failed", { error: String(error) });
  });
  plan();
  cron.schedule("*/15 * * * *", plan, { timezone: getTextSetting("station.timezone") });
  setInterval(() => void pollSlots().catch((error) => {
    logger.error("PlaybackJob", "Slot check failed", { error: String(error) });
  }), 5000);
}
