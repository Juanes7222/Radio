import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";

const lab = await mkdtemp(join(tmpdir(), "station-clock-"));
const image = "ghcr.io/azuracast/azuracast:stable";
const container = "clock-test-" + randomUUID();
const file = (name: string) => join(lab, name);

function tone(name: string, frequency: number, duration: number): void {
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i",
    `sine=frequency=${frequency}:duration=${duration}`, "-ac", "2", file(name)]);
}

async function readState() {
  try {
    return JSON.parse(await readFile(file("state.json"), "utf8")) as {
      now: number; track: string; remaining: number; playlist: string;
    };
  } catch {
    return null;
  }
}

async function offer(mode: "valid" | "expired" | "other", previous = "") {
  const limit = Date.now() + 50000;
  while (Date.now() < limit) {
    const state = await readState();
    if (state && state.playlist === "37" && state.track !== previous && state.remaining > 3) {
      const id = randomUUID().replaceAll("-", "");
      tone(id + ".mp3", 880, 2);
      await writeFile(file("offer.json"), JSON.stringify({
        id, track: mode === "other" ? "0" : state.track,
        start: Math.floor(state.now), stop: state.now + (mode === "expired" ? 1.5 : 17),
      }));
      return { id, track: state.track };
    }
    await wait(150);
  }
  throw new Error("Missing track for " + mode);
}

try {
  const script = await readFile(new URL("./locutor.liq", import.meta.url), "utf8");
  await writeFile(file("locutor.liq"), script.replace("/var/azuracast/stations/1/locutor", "/lab"));
  tone("song.mp3", 440, 10);
  await writeFile(file("test.liq"), String.raw`
settings.init.allow_root := true
%include "/var/azuracast/liquidsoap/azuracast.liq"
settings.azuracast.default_cross := 2.
settings.azuracast.default_fade := 0.5
radio = single("annotate:playlist_id=\"37\",title=\"Music\":/lab/song.mp3")
%include "/lab/locutor.liq"
radio = azuracast.apply_amplify(radio)
radio = azuracast.apply_crossfade(radio)
output.file(%wav, "/lab/result.wav", mksafe(radio))
`);
  const process = spawn("docker", [
    "run", "--rm", "--network", "none", "--name", container,
    "--mount", `type=bind,source=${lab},target=/lab`,
    "--entrypoint", "bash", image, "-c", "timeout 55 liquidsoap /lab/test.liq",
  ]);
  let logs = "";
  process.stdout.on("data", (chunk) => { logs += chunk; });
  process.stderr.on("data", (chunk) => { logs += chunk; });
  const done = new Promise(resolve => process.on("close", resolve));
  try {
    const first = await offer("valid");
    const second = await offer("expired", first.track);
    const third = await offer("other", second.track);
    const initialAck = JSON.parse(await readFile(file("played.json"), "utf8"));
    assert.equal(initialAck.id, first.id);
    const recovered = await offer("valid", third.track);
    await done;
    const ack = JSON.parse(await readFile(file("played.json"), "utf8"));
    assert.equal(ack.id, recovered.id);
    assert.equal(logs.match(/Switch to locutor/g)?.length, 2);
    const pcm = execFileSync("ffmpeg", ["-v", "error", "-i", file("result.wav"),
      "-ar", "8000", "-ac", "1", "-f", "s16le", "-"]);
    const notice: number[] = [];
    for (let offset = 0; offset + 1600 <= pcm.length; offset += 1600) {
      let crossings = 0;
      for (let i = offset + 2; i < offset + 1600; i += 2) {
        if (pcm.readInt16LE(i - 2) <= 0 && pcm.readInt16LE(i) > 0) crossings++;
      }
      if (crossings > 65) notice.push(offset / 16000);
    }
    console.log("Notice in captured PCM (seconds)", notice[0], notice.at(-1));
    assert.ok(notice[0] >= 9.9 && notice[0] <= 10.1);
    const initial = notice.filter(time => time <= 12.1);
    const afterRecovery = notice.filter(time => time > 35);
    assert.ok(initial.length >= 19 && initial.length <= 21);
    assert.ok(afterRecovery.length >= 19 && afterRecovery.length <= 21);
    assert.equal(initial.length + afterRecovery.length, notice.length);
  } catch (error) {
    console.error(logs.slice(-1200), logs.split("\n").filter(line => /Error|error|Switch to|failed|Analysis|Warning/.test(line)).slice(-20));
    if (process.exitCode === null) execFileSync("docker", ["stop", container]);
    throw error;
  }
} finally {
  await rm(lab, { recursive: true, force: true });
}
