import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/config", () => ({ config: { locutor: { bridgeDir: "/unused" } } }));
vi.mock("../../src/modules/locutor/tts.service", () => ({}));

import { parseBridgeState, selectionWindow } from "../../src/modules/locutor/liquidsoap.service";

describe("Liquidsoap clock", () => {
  const start = Date.parse("2026-12-17T19:00:00Z");
  const state = { track: String(start), playlist: "7", now: start / 1000, remaining: 20, buffer: 2, live: false };

  it("rejects missing, stale, unidentified and invalid track information", () => {
    for (const invalid of [null, {}, { ...state, track: "" }, { ...state, playlist: "0" },
      { ...state, live: null }, { ...state, remaining: -1 }, { ...state, buffer: Infinity },
      { ...state, now: state.now - 4 }, { ...state, now: state.now + 4 }]) {
      expect(parseBridgeState(invalid, start).kind).toBe("unavailable");
    }
    expect(parseBridgeState(state, start + 300)).toMatchObject({
      kind: "music",
      track: { remainingMs: 20000, bufferMs: 2000, playlist: 7, measuredAt: start },
    });
  });

  it("recognizes a live DJ even when the music source has no current track", () => {
    expect(parseBridgeState({ now: state.now, live: true, track: "", playlist: "", remaining: -1 }, start))
      .toMatchObject({ kind: "live" });
  });

  it("uses the minute of the transition across an hour boundary and reserves the whole file", () => {
    const window = selectionWindow(start + 8000, 6500, 2500, start + 300_000);
    expect(window).toEqual({ start: start / 1000, stop: start / 1000 + 48 });
    expect(selectionWindow(start, 60000, 0, start + 300000)).toBeNull();
    expect(selectionWindow(start, 0, 0, start + 300000)).toBeNull();
    expect(selectionWindow(start, 9000, 2000, start + 12000)).toBeNull();
  });
});
