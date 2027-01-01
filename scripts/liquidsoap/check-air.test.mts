import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./check-air.mts", import.meta.url));

test("recarga al final de una pista de rotación y protege al DJ y a los programas", () => {
  const dir = mkdtempSync(join(tmpdir(), "station-clock-gate-"));
  const paths = ["plan.json", "now.json", "schedule.json"].map((file) => join(dir, file));
  const now = Math.floor(Date.now() / 1000);
  const playing = {
    is_online: true,
    live: { is_live: false },
    now_playing: { playlist: "MÚSICA", played_at: now - 50, duration: 59 },
    playing_next: { playlist: "Música" },
  };
  function check(state: unknown, schedule: unknown[]) {
    const values = [{ music: ["Música"], crossfade: 6 }, state, schedule];
    values.forEach((value, index) => writeFileSync(paths[index], JSON.stringify(value)));
    return spawnSync(process.execPath, ["--experimental-strip-types", script, ...paths], { encoding: "utf8" });
  }
  try {
    const safe = check(playing, []);
    assert.equal(safe.status, 0, safe.stderr);
    assert.match(safe.stdout, /^[0-3]$/);
    const blocked = [
      { state: { ...playing, live: { is_live: true } }, schedule: [] },
      { state: { ...playing, playing_next: { playlist: "Programa" } }, schedule: [] },
      { state: { ...playing, now_playing: { ...playing.now_playing, played_at: now - 500 } }, schedule: [] },
      { state: playing, schedule: [{ start_timestamp: now + 30, end_timestamp: now + 90 }] },
      { state: playing, schedule: [{ start_timestamp: now - 30, end_timestamp: now + 20 }] },
      { state: playing, schedule: [{}] },
    ];
    for (const { state, schedule } of blocked) {
      const result = check(state, schedule);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, "");
    }
  } finally {
    for (const path of paths) rmSync(path, { force: true });
    rmdirSync(dir);
  }
});
