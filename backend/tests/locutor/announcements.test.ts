import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  settings: {
    timezone: "America/Bogota",
    enabled: true,
    perHour: 1,
    minGapMinutes: 20,
  },
  table: {
    findMany: vi.fn(),
    count: vi.fn(),
    updateMany: vi.fn(),
    createMany: vi.fn(),
  },
}));

vi.mock("../../src/config", () => ({
  config: {
    locutor: { timezone: "America/Bogota", stationName: "La Voz de la Verdad" },
    azuracast: { url: "http://azuracast.invalid", apiKey: "test-key" },
  },
}));
vi.mock("../../src/shared/logger/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../../src/modules/azuracast/azuracast.client", () => ({
  azuracastApi: { get: mocks.get },
  STATION_ID: 1,
}));
vi.mock("../../src/modules/locutor/settings.service", () => ({
  getSettings: () => mocks.settings,
  getAnnouncementPolicy: () => ({
    perDay: 2,
    activeFromHour: 0,
    activeToHour: 24,
    programRetries: 1,
    stuckLiveMinutes: 5,
  }),
}));
vi.mock("../../src/infrastructure/database/prisma", () => ({
  prisma: {
    announcementSlot: mocks.table,
    $transaction: (
      callback: (transaction: { announcementSlot: typeof mocks.table }) => unknown
    ) => callback({ announcementSlot: mocks.table }),
  },
}));
vi.mock("../../src/modules/locutor/freeWindows.service", () => ({
  MINUTES_PER_DAY: 1440,
  analyzeDay: vi.fn(),
}));

import { buildPlan, replanAnnouncements } from "../../src/modules/locutor/announcementPlan.service";
import { analyzeDay } from "../../src/modules/locutor/freeWindows.service";
import { evaluateLiveState } from "../../src/modules/locutor/liveState.service";
import { renderTemplate } from "../../src/modules/locutor/template.service";

const analyzeDayMock = vi.mocked(analyzeDay);

function dayAnalysis(degraded = false) {
  return {
    dayKey: "2026-11-19",
    currentProgram: null,
    busyIntervals: [],
    freeWindows: [{ startMinute: 0, endMinute: 1440 }],
    freeMinutes: 1440,
    degraded,
  };
}

describe("time announcements", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-19T18:00:00Z"));

    mocks.table.findMany.mockResolvedValue([]);
    mocks.table.updateMany.mockResolvedValue({ count: 0 });
    mocks.table.createMany.mockResolvedValue({ count: 0 });
    mocks.get.mockResolvedValue({ data: [] });
    analyzeDayMock.mockResolvedValue(dayAnalysis());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("plans the daily budget with the configured gap", async () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0.1).mockReturnValue(0.9);

    const plan = await buildPlan();
    const minutes = plan.slots.map((slot) => slot.minuteOfDay);

    expect(plan.budget).toBe(2);
    expect(plan.newSlots).toHaveLength(2);
    expect(minutes).toHaveLength(2);
    expect(minutes[1] - minutes[0]).toBeGreaterThanOrEqual(mocks.settings.minGapMinutes);
    expect(plan.slots.every((slot) => slot.plannedFor instanceof Date)).toBe(true);
  });

  it("keeps an upcoming pending slot and creates only the missing ones", async () => {
    mocks.table.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "keep",
          minuteOfDay: 14 * 60 + 5,
          plannedFor: new Date("2026-11-19T19:05:00Z"),
        },
      ]);
    vi.spyOn(Math, "random").mockReturnValueOnce(0.2).mockReturnValue(0.8);

    const persisted = await replanAnnouncements();

    expect(persisted).toBe(2);
    expect(mocks.table.updateMany).not.toHaveBeenCalled();
    expect(mocks.table.createMany).toHaveBeenCalledTimes(1);
    expect(mocks.table.createMany.mock.calls[0][0].data).not.toContainEqual(
      expect.objectContaining({ minuteOfDay: 14 * 60 + 5 })
    );
  });

  it("keeps the pending plan when the schedule is unavailable", async () => {
    analyzeDayMock.mockResolvedValue(dayAnalysis(true));
    mocks.table.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "keep",
          minuteOfDay: 15 * 60,
          plannedFor: new Date("2026-11-19T20:00:00Z"),
        },
      ]);
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    const plan = await buildPlan();

    expect(plan.analysis.degraded).toBe(true);
    expect(plan.slots).toHaveLength(2);
    expect(plan.slots).toContainEqual(
      expect.objectContaining({ minuteOfDay: 15 * 60 })
    );
  });

  it("blocks a protected playlist and an identified human streamer", async () => {
    const options = { respectScheduledPrograms: true, respectLiveStreamer: true };

    mocks.get.mockResolvedValueOnce({
      data: { live: { is_live: false }, now_playing: { playlist: "Lectura biblica" } },
    });
    mocks.get.mockResolvedValueOnce({
      data: [{ name: "Lectura bíblica", schedule_items: [{}] }],
    });
    await expect(evaluateLiveState(options)).resolves.toMatchObject({
      allowed: false,
      reason: "scheduled_program",
    });

    mocks.get.mockResolvedValueOnce({
      data: { live: { is_live: true, streamer_name: "DJ Juan" } },
    });
    mocks.get.mockResolvedValueOnce({ data: [] });
    await expect(evaluateLiveState(options)).resolves.toMatchObject({
      allowed: false,
      reason: "live_streamer",
    });
  });

  it("renders a template with the real minutes and singular agreement", () => {
    expect(
      renderTemplate("{{time_sentence}}. Seguimos en {{station_name}}.", {
        hour24: 13,
        minutes: 42,
      })
    ).toBe("Es la una y cuarenta y dos de la tarde. Seguimos en La Voz de la Verdad.");
  });

  it("normalizes old templates without doubling the verb", () => {
    expect(renderTemplate("Son las {{time_text}}.", { hour24: 1, minutes: 15 }))
      .toBe("Es la una y cuarto de la madrugada.");
    expect(renderTemplate("Radio, la hora en este momento es {{time_text}}.", { hour24: 0, minutes: 0 }))
      .toBe("Radio. Es medianoche.");
    expect(renderTemplate("Ahora, son las {{time_text}}.", { hour24: 16, minutes: 13 }))
      .toBe("Ahora, son las cuatro y trece de la tarde.");
  });

  it("requires the exact AutoDJ playlist and blocks live even without a display name", async () => {
    const options = { respectLiveStreamer: true, respectScheduledPrograms: true, playlistId: 7 };
    const music = { live: { is_live: false }, now_playing: { playlist: "Música" } };
    const playlists = [{ id: 7, name: "Música", schedule_items: [] }, { id: 8, name: "Culto", schedule_items: [{}] }];
    for (const [state, allowed] of [
      [music, true],
      [{ ...music, playing_next: { playlist: "Culto" } }, false],
      [{ ...music, live: { is_live: true, streamer_name: "" } }, false],
      [{ ...music, now_playing: { playlist: "Otra" } }, false],
    ] as const) {
      mocks.get.mockResolvedValueOnce({ data: state }).mockResolvedValueOnce({ data: playlists });
      expect((await evaluateLiveState(options)).allowed).toBe(allowed);
    }
  });
});
