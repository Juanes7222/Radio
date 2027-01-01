import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  slot: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  log: vi.fn(), used: vi.fn(), track: vi.fn(), verdict: vi.fn(), generate: vi.fn(),
  nextScheduledStart: vi.fn(),
  publish: vi.fn(), withdraw: vi.fn(), confirm: vi.fn(), cleanup: vi.fn(),
}));

vi.mock("../../src/infrastructure/database/prisma", () => ({
  prisma: {
    announcementSlot: mocks.slot, announcementRunLog: { create: mocks.log },
    generatedAudio: { updateMany: mocks.used }, $transaction: vi.fn(),
  },
}));
vi.mock("../../src/config", () => ({ config: { locutor: { timezone: "America/Bogota", bridgeDir: "/test" } } }));
vi.mock("../../src/modules/locutor/announcementPlan.service", () => ({
  replanAnnouncements: vi.fn(), ANNOUNCEMENT_WINDOW_MS: 300000,
}));
vi.mock("node:timers/promises", () => ({
  setTimeout: (ms: number) => new Promise<void>((resolve) => globalThis.setTimeout(resolve, ms)),
}));
vi.mock("../../src/modules/locutor/liveState.service", () => ({ evaluateLiveState: mocks.verdict }));
vi.mock("../../src/modules/locutor/freeWindows.service", () => ({ nextScheduledStart: mocks.nextScheduledStart }));
vi.mock("../../src/modules/locutor/audioGeneration.service", () => ({ generateOrReuseAudio: mocks.generate }));
vi.mock("../../src/modules/locutor/tts/elevenLabs.provider", () => ({ TALIA_VOICE: "elevenlabs:talia" }));
vi.mock("../../src/modules/locutor/tts.service", () => ({}));
vi.mock("../../src/modules/settings/settings.cache", () => ({
  getBooleanSetting: () => true, getTextSetting: () => "America/Bogota",
}));
vi.mock("../../src/modules/locutor/settings.service", () => ({
  getAnnouncementPolicy: () => ({ activeFromHour: 0, activeToHour: 24, perDay: 12 }),
  getSettings: () => ({ enabled: true, perHour: 2, minGapMinutes: 20 }),
}));
vi.mock("../../src/modules/locutor/liquidsoap.service", async (original) => ({
  ...await original<typeof import("../../src/modules/locutor/liquidsoap.service")>(),
  readBridgeState: mocks.track,
  prepareNotice: () => ({ id: "notice", durationMs: 7000, cleanup: mocks.cleanup }),
  publishNotice: mocks.publish, withdrawNotice: mocks.withdraw, confirmedAt: mocks.confirm,
}));

import { pollSlots } from "../../src/modules/locutor/playback.job";

describe("automatic clock delivery", () => {
  const now = Date.parse("2026-12-17T20:59:55Z");
  const music = {
    track: String(now), playlist: 7, remainingMs: 18000, measuredAt: now, bufferMs: 2000,
  };
  const bridge = { kind: "music", track: music };
  const offline = { kind: "unavailable", detail: "Falta state.json" };
  const live = { kind: "live", detail: "Hay un DJ al aire" };
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    mocks.slot.findFirst.mockResolvedValue({ id: "slot", planDate: "2026-12-17", plannedFor: new Date(now - 55000) });
    mocks.slot.updateMany.mockResolvedValue({ count: 1 });
    mocks.slot.findMany.mockResolvedValue([]);
    mocks.slot.count.mockResolvedValue(0);
    mocks.verdict.mockResolvedValue({ allowed: true });
    mocks.track.mockResolvedValue(bridge);
    mocks.nextScheduledStart.mockImplementation((_from, until) => Promise.resolve(until));
    mocks.generate.mockResolvedValue({ audioId: "audio", textRendered: "Son las cuatro en punto.", provider: "elevenlabs" });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("announces the next hour when the song ends after the hour and waits for acknowledgement", async () => {
    const actual = new Date(now + 20000);
    mocks.confirm.mockResolvedValue(actual);
    await pollSlots();
    expect(mocks.generate).toHaveBeenCalledWith({ hour: 16, minutes: 0, group: "afternoon", localOnly: true });
    expect(mocks.publish).toHaveBeenCalledWith(expect.anything(), music.track, {
      start: (now + 5000) / 1000, stop: (now + 53000) / 1000,
    });
    expect(mocks.slot.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "played", playedAt: actual }),
    }));
    expect(mocks.cleanup).toHaveBeenCalledOnce();
    expect(mocks.used).toHaveBeenCalledOnce();
  });

  it("does not offer a notice if synthesis finished after its minute", async () => {
    mocks.generate.mockImplementation(() => {
      vi.setSystemTime(now + 301000);
      return { audioId: "late" };
    });
    await pollSlots();
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.cleanup).toHaveBeenCalledOnce();
    expect(mocks.used).not.toHaveBeenCalled();
  });

  it("cancels when a program starts during synthesis", async () => {
    mocks.verdict.mockResolvedValueOnce({ allowed: true }).mockResolvedValueOnce({ allowed: false, detail: "Programa" });
    const run = pollSlots();
    await vi.advanceTimersByTimeAsync(300_000);
    await run;
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.cleanup).toHaveBeenCalledOnce();
  });

  it("waits for fresh Liquidsoap state and for a DJ or a program to finish", async () => {
    mocks.track.mockResolvedValueOnce(offline).mockResolvedValueOnce(live);
    mocks.verdict.mockResolvedValueOnce({ allowed: false, detail: "Programa" });
    mocks.confirm.mockResolvedValue(new Date(now + 20000));
    const run = pollSlots();
    await vi.advanceTimersByTimeAsync(10_000);
    await run;
    expect(mocks.generate).toHaveBeenCalledOnce();
    expect(mocks.publish).toHaveBeenCalledOnce();
    expect(mocks.used).toHaveBeenCalledOnce();
  });

  it("holds the notice if a program starts before it would finish", async () => {
    mocks.nextScheduledStart.mockResolvedValue(now + 24_000);
    const run = pollSlots();
    await vi.advanceTimersByTimeAsync(300_000);
    await run;
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.log).toHaveBeenCalledWith({
      data: expect.objectContaining({ detail: "No hay espacio para el aviso antes del próximo programa" }),
    });
  });

  it("never counts an unconfirmed offer as played", async () => {
    mocks.confirm.mockResolvedValue(null);
    mocks.track.mockResolvedValueOnce(bridge).mockResolvedValueOnce(bridge).mockResolvedValueOnce(offline);
    const run = pollSlots();
    await vi.advanceTimersByTimeAsync(5000);
    await run;
    expect(mocks.publish).toHaveBeenCalledOnce();
    expect(mocks.used).not.toHaveBeenCalled();
    expect(mocks.log).toHaveBeenCalledWith({ data: expect.objectContaining({ outcome: "skipped" }) });
  });

  it.each([offline, live, { kind: "music", track: { ...music, remainingMs: 400_000 } }])(
    "avoids synthesis without an eligible music transition", async (state) => {
      mocks.track.mockResolvedValue(state);
      const run = pollSlots();
      await vi.advanceTimersByTimeAsync(300_000);
      await run;
      expect(mocks.generate).not.toHaveBeenCalled();
      expect(mocks.publish).not.toHaveBeenCalled();
    }
  );
});
