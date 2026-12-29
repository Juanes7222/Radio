import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("axios", () => ({ default: { create: () => api } }));
vi.mock("../../src/modules/azuracast/azuracast.client", () => ({
  azuracastApi: api,
  STATION_ID: 1,
}));
vi.mock("../../src/config", () => ({
  config: {
    azuracast: { url: "http://azuracast.invalid", apiKey: "test-key" },
    locutor: { stationName: "La Voz de la Verdad" },
    health: { nowPlayingSilenceSeconds: 900 },
  },
}));
vi.mock("../../src/shared/logger/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../../src/modules/azuracast/panel.service", () => ({ getPanelStatus: vi.fn() }));
vi.mock("../../src/modules/azuracast/upload-mp3.service", () => ({ uploadMp3ToAzuracast: vi.fn() }));
vi.mock("../../src/modules/workers/workerPool", () => ({ getAllWorkers: vi.fn() }));
vi.mock("../../src/infrastructure/database/prisma", () => ({ prisma: {} }));
vi.mock("../../src/modules/backups/backups.service", () => ({ getBackupStatus: vi.fn() }));
vi.mock("../../src/modules/locutor/settings.service", () => ({
  getSettings: async () => ({ streamerUser: "aviso-hora", streamerPassword: "test-password" }),
  getAnnouncementPolicy: () => ({ stuckLiveMinutes: 5 }),
}));

import { checkAutoDj } from "../../src/modules/health/health.checks";

describe("AutoDJ watchdog live source protection", () => {
  const broadcastStart = Date.parse("2026-12-27T15:58:00Z") / 1000;

  function reportLive(streamer: string | null, ageMinutes: number): void {
    vi.setSystemTime((broadcastStart + ageMinutes * 60) * 1000);
    api.get.mockImplementation(async (path: string) => {
      if (path === "/station/1/streamers") {
        return { data: [{ id: 1, streamer_username: "aviso-hora", display_name: "Aviso de hora" }] };
      }
      if (path !== "/nowplaying/1") throw new Error(`Unexpected request: ${path}`);

      return {
        data: {
          live: { is_live: true, streamer_name: streamer, broadcast_start: broadcastStart },
          now_playing: { playlist_source: "songs", played_at: Date.now() / 1000 - 30 },
        },
      };
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
  });

  afterEach(() => vi.useRealTimers());

  it.each(["En Vivo", null])(
    "keeps the live source %s connected as AutoDJ metadata advances",
    async (streamer) => {
      for (const minutes of [4, 6, 8]) {
        reportLive(streamer, minutes);
        expect(await checkAutoDj()).toMatchObject({ status: "ok", issues: [] });
      }

      expect(api.post).not.toHaveBeenCalled();
    }
  );

  it("releases only a confirmed announcement account after the timeout", async () => {
    reportLive("Aviso de hora", 4);
    expect(await checkAutoDj()).toMatchObject({ status: "ok", issues: [] });
    expect(api.post).not.toHaveBeenCalled();

    reportLive("Aviso de hora", 6);
    expect(await checkAutoDj()).toMatchObject({
      status: "degraded",
      issues: [{ code: "autodj_live_released" }],
    });
    expect(api.post).toHaveBeenCalledExactlyOnceWith("/station/1/backend/disconnect");
  });

  it("still reports a stopped AutoDJ when there is no live source", async () => {
    api.get.mockResolvedValue({ data: { live: { is_live: false }, is_online: false } });

    expect(await checkAutoDj()).toMatchObject({
      status: "critical",
      issues: [{ code: "autodj_not_playing" }],
    });
    expect(api.post).not.toHaveBeenCalled();
  });
});
