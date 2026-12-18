import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  slot: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  log: vi.fn(), used: vi.fn(), track: vi.fn(), verdict: vi.fn(), generate: vi.fn(),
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
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn() }));
vi.mock("../../src/modules/locutor/liveState.service", () => ({ evaluateLiveState: mocks.verdict }));
vi.mock("../../src/modules/locutor/audioGeneration.service", () => ({ generateOrReuseAudio: mocks.generate }));
vi.mock("../../src/modules/locutor/tts/elevenLabs.provider", () => ({ SARAH_VOICE: "elevenlabs:sarah" }));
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
  currentTrack: mocks.track,
  prepareNotice: () => ({ id: "notice", durationMs: 7000, cleanup: mocks.cleanup }),
  publishNotice: mocks.publish, withdrawNotice: mocks.withdraw, confirmedAt: mocks.confirm,
}));

import { pollSlots } from "../../src/modules/locutor/playback.job";

describe("automatic clock delivery", () => {
  const now = Date.parse("2026-12-17T20:59:55Z");
  const music = {
    track: String(now), playlist: 7, remainingMs: 18000, measuredAt: now, bufferMs: 2000, live: false,
  };
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    mocks.slot.findFirst.mockResolvedValue({ id: "slot", planDate: "2026-12-17", plannedFor: new Date(now - 55000) });
    mocks.slot.updateMany.mockResolvedValue({ count: 1 });
    mocks.slot.findMany.mockResolvedValue([]);
    mocks.slot.count.mockResolvedValue(0);
    mocks.verdict.mockResolvedValue({ allowed: true });
    mocks.track.mockResolvedValue(music);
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
    await pollSlots();
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.cleanup).toHaveBeenCalledOnce();
  });

  it("never counts an unconfirmed offer as played", async () => {
    mocks.confirm.mockImplementation(() => { vi.setSystemTime(now + 90000); return null; });
    mocks.track.mockResolvedValueOnce(music).mockResolvedValueOnce(music).mockResolvedValueOnce(null);
    const run = pollSlots();
    await vi.advanceTimersByTimeAsync(5000);
    await run;
    expect(mocks.publish).toHaveBeenCalledOnce();
    expect(mocks.used).not.toHaveBeenCalled();
    expect(mocks.log).toHaveBeenCalledWith({ data: expect.objectContaining({ outcome: "skipped" }) });
  });

  it.each([null, { ...music, live: true }, { ...music, remainingMs: 400_000 }])(
    "avoids synthesis without an eligible music transition", async (state) => {
      mocks.track.mockResolvedValue(state);
      await pollSlots();
      expect(mocks.generate).not.toHaveBeenCalled();
      expect(mocks.publish).not.toHaveBeenCalled();
    }
  );
});
