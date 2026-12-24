import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import jwt from "jsonwebtoken";
import WebSocket from "ws";

const { SUBMISSION_CONSENT } = createRequire(import.meta.url)("@radio/types");

const jwtSecret = process.env.JWT_SECRET;
assert.equal(jwtSecret, "staging-radio-jwt-key-fixtures-only");
assert.equal(process.env.DATABASE_URL, "file:/staging/prisma/dev.db");
assert.notEqual(process.getuid?.(), 0);
assert.equal(process.env.AZURACAST_URL, "http://azuracast");
const prisma = new PrismaClient();
const gateway = "http://gateway";
const station = "azuratest_radio";
const run = promisify(execFile);

async function request(path: string, status: number, options?: RequestInit): Promise<Response> {
  const response = await fetch(gateway + path, { signal: AbortSignal.timeout(15_000), ...options });
  if (response.status !== status) {
    const problem = (await response.text()).slice(0, 300);
    throw new Error((options?.method ?? "GET") + " " + path.split("?")[0] + " returned " + response.status + ": " + problem);
  }
  return response;
}

function json(body: object, headers?: Record<string, string>): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) };
}

function adminToken(id: string, version: number): Record<string, string> {
  return { Authorization: "Bearer " + jwt.sign({ sub: id, tv: version }, jwtSecret!, { expiresIn: "15m" }) };
}

async function backupFromPanel(supervisor: Record<string, string>, dj: Record<string, string>): Promise<void> {
  const endpoint = "/admin-api/backups";
  await prisma.$executeRaw`CREATE TABLE staging_backup_probe (value TEXT NOT NULL)`;
  await prisma.$executeRaw`INSERT INTO staging_backup_probe (value) VALUES ('before-backup')`;
  assert.equal(process.env.CREDENTIALS_DIRECTORY, undefined);
  await assert.rejects(readFile("/run/staging-credentials/radio-backup-r2.env"), { code: "ENOENT" });
  await assert.rejects(readFile("/run/staging-credentials/radio-backup-infisical.env"), { code: "ENOENT" });
  await request(endpoint + "/run", 401, { method: "POST" });
  await request(endpoint + "/run", 403, { method: "POST", headers: dj });
  await request(endpoint + "/run", 202, { method: "POST", headers: supervisor });
  for (let attempt = 0; attempt < 90; attempt++) {
    const panel = await (await request(endpoint, 200, { headers: supervisor })).json() as {
      run: { running: boolean; lastError: string | null };
      status: { status: string; archive: string } | null;
      stagingRestore?: true;
      backups: Array<{ scope: string; name: string; hasSha256: boolean }>;
    };
    if (panel.run.running) {
      await sleep(500);
      continue;
    }
    assert.equal(panel.run.lastError, null);
    assert.equal(panel.status?.status, "OK");
    const bundle = panel.backups.find(({ name, scope }) => `${scope}/${name}` === panel.status?.archive && scope === "daily");
    assert(bundle?.hasSha256, `No checksum for ${panel.status.archive}`);
    await assert.rejects(readFile(path.join("/staging/backups/daily", bundle.name)), { code: "EACCES" });
    const log = await (await request(endpoint + "/log", 200, { headers: supervisor })).json() as { lines: string[] };
    assert(log.lines.some((line) => line.includes("Backup complete")));
    assert(log.lines.some((line) => line.includes("R2 upload verified: s3://") && line.endsWith("/" + panel.status.archive)));
    assert.equal(panel.stagingRestore, true);
    await prisma.$executeRaw`UPDATE staging_backup_probe SET value = 'after-backup'`;
    await request(endpoint + "/restore", 401, json({ archive: bundle.name }));
    await request(endpoint + "/restore", 403, json({ archive: bundle.name }, dj));
    await request(endpoint + "/restore", 400, json({ archive: "../dev.db" }, supervisor));
    const restored = await request(endpoint + "/restore", 200, json({ archive: bundle.name }, supervisor));
    assert.deepEqual(await restored.json(), { status: "restored", archive: bundle.name });
    assert.deepEqual(await prisma.$queryRaw`SELECT value FROM staging_backup_probe`, [{ value: "after-backup" }]);
    console.log("OK Backup / subida y SHA-256 remoto, restauración desde el panel y SQLite activo intacto");
    return;
  }
  throw new Error("The backup triggered from the panel did not finish.");
}

async function connect(path: string): Promise<WebSocket> {
  const socket = new WebSocket("ws://gateway" + path, { handshakeTimeout: 5000 });
  await once(socket, "open", { signal: AbortSignal.timeout(6000) });
  return socket;
}

async function exchange(socket: WebSocket, type: string, payload: object): Promise<Record<string, unknown>> {
  const message = once(socket, "message", { signal: AbortSignal.timeout(10_000) });
  socket.send(JSON.stringify(payload));
  const [raw] = await message;
  const response = JSON.parse(raw.toString()) as Record<string, unknown>;
  assert.equal(response.type, type, JSON.stringify(response));
  return response;
}

async function prayer(admin: Record<string, string>): Promise<void> {
  const installation = await (await request("/api/devices/installation", 201, { method: "POST" })).json() as {
    token: string; deviceId: string;
  };
  const headers = { "x-installation-token": installation.token };
  const ticket = await (await request("/api/prayer/events/ticket", 200, { method: "POST", headers: admin })).json() as {
    ticket: string;
  };
  const stream = await request("/api/prayer/stream?ticket=" + encodeURIComponent(ticket.ticket), 200);
  assert(stream.body);
  const reader = stream.body.getReader();
  try {
    const item = await (await request("/api/prayer", 201, json({
      name: "Cuenta de prueba", request: "Petición ficticia para preproducción", deviceId: installation.deviceId,
      ...SUBMISSION_CONSENT, sensitiveConsent: false,
    }, headers))).json() as { id: string; deletionCode: string };
    const history = await request("/api/prayer/my/" + installation.deviceId, 200, { headers });
    assert((await history.text()).includes(item.id), "The new prayer must appear in its installation history");
    await request("/api/prayer/" + item.id + "?deviceId=" + installation.deviceId, 200, {
      headers: { ...headers, "x-device-id": installation.deviceId },
    });
    await request("/api/privacy/delete-submission", 204, json({ deletionCode: item.deletionCode }));
    const afterDeletion = await request("/api/prayer/my/" + installation.deviceId, 200, { headers });
    assert(!(await afterDeletion.text()).includes(item.id), "The deletion code must remove the prayer from its installation history");
    let events = "";
    const decoder = new TextDecoder();
    while (!events.includes(item.id)) {
      const { value, done } = await reader.read();
      assert(!done, "The admin stream closed before delivering the event");
      events += decoder.decode(value, { stream: true });
    }
    assert.match(events, /event: prayer_created/);
    console.log("OK Prisma y SSE / instalación, envío, historial y evento de oración");
  } finally {
    await reader.cancel();
  }
}

async function azuracast(headers: Record<string, string>): Promise<void> {
  const playlist = await (await request("/admin-api/station/playlists", 200, { headers })).json() as unknown[];
  assert(playlist.length > 0, "AzuraCast must contain the fixture playlist");
  const response = await fetch("http://azuracast/api/station/" + station + "/requests", { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  const songs = await response.json() as Array<{ request_id: string; song: { art: string } }>;
  const song = songs[0];
  assert(song, "The fixture track must be requestable");
  const artwork = await request(new URL(song.song.art).pathname, 200);
  assert.match(artwork.headers.get("Content-Type") ?? "", /^image\//);
  assert((await artwork.arrayBuffer()).byteLength > 0);
  const submission = await request("/api/requests/" + encodeURIComponent(song.request_id), 200, { method: "POST" });
  const result = await submission.json() as { success?: boolean };
  assert.equal(result.success, true);
  console.log("OK AzuraCast / playlist, portada y petición pública aceptada");
}

async function video(headers: Record<string, string>): Promise<void> {
  const clip = execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=navy:s=64x48:r=12",
    "-t", "1", "-c:v", "libvpx", "-f", "webm", "pipe:1",
  ], { timeout: 8000 });
  const upload = (contents: Uint8Array, name: string) => {
    const data = new FormData();
    data.append("video", new Blob([new Uint8Array(contents)], { type: "video/webm" }), name);
    return { method: "POST", headers, body: data };
  };
  const response = await request("/admin-api/notices/videos", 201, upload(clip, "fixture.webm"));
  const item = await response.json() as { url: string; mimeType: string };
  assert.equal(item.mimeType, "video/mp4");
  const videoFile = path.basename(new URL(item.url, gateway).pathname);
  assert((await stat(path.join("/staging/storage/notice-videos", videoFile))).size > 0);
  const media = await request(item.url, 200);
  assert.match(media.headers.get("Content-Type") ?? "", /^video\/mp4/);
  assert((await media.arrayBuffer()).byteLength > 0);
  await request("/admin-api/notices/videos", 422, upload(Buffer.from("fictitious plain text"), "fixture.webm"));
  console.log("OK FFmpeg / video publicado como MP4 y archivo sin video rechazado");
}

async function worker(admin: Record<string, string>): Promise<void> {
  const workerId = "fixture-worker";
  const secret = "staging-worker-identity-fixture-distinct-key";
  const socket = await connect("/admin-api/workers");
  try {
    await exchange(socket, "acknowledge", {
      type: "register", workerId, name: "Worker ficticio", maxConcurrentJobs: 1, secret, version: "staging",
    });
    const next = once(socket, "message", { signal: AbortSignal.timeout(10_000) });
    const videoId = "STAGING0001";
    await prisma.youTubeVideo.create({ data: { videoId, channelId: "not-a-real-channel", title: "Radio worker fixture" } });
    const job = await prisma.processingJob.create({ data: { videoId } });
    const [raw] = await next;
    const assignment = JSON.parse(raw.toString()) as { type: string; jobId: string };
    assert.equal(assignment.type, "assign_job");
    assert.equal(assignment.jobId, job.id);
    socket.send(JSON.stringify({ type: "job_ack", workerId, jobId: job.id }));
    const mp3 = execFileSync("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=520",
      "-t", "2", "-c:a", "libmp3lame", "-f", "mp3", "pipe:1",
    ], { timeout: 8000 });
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }), "worker-fixture.mp3");
    form.append("title", "Radio worker fixture");
    await request("/admin-api/workers/upload", 202, {
      method: "POST", body: form,
      headers: { "x-job-id": job.id, "x-worker-id": workerId, "x-worker-secret": secret },
    });

    const deadline = Date.now() + 20_000;
    let result = await prisma.youTubeVideo.findUniqueOrThrow({ where: { videoId } });
    while (!result.azuracastFileId && Date.now() < deadline) {
      if (result.lastError) throw new Error("Fixture audio upload failed: " + result.lastError);
      await sleep(250);
      result = await prisma.youTubeVideo.findUniqueOrThrow({ where: { videoId } });
    }
    assert(result.azuracastFileId && result.azuracastPath, "AzuraCast did not return the uploaded audio");
    await request("/admin-api/station/file/" + encodeURIComponent(result.azuracastFileId), 200, { headers: admin });
    socket.send(JSON.stringify({
      type: "job_done", workerId, jobId: job.id, duration: 2,
      azuracastFileId: result.azuracastFileId, azuracastPath: result.azuracastPath,
    }));
    const closeDeadline = Date.now() + 6000;
    while ((await prisma.processingJob.findUniqueOrThrow({ where: { id: job.id } })).status !== "DONE") {
      assert(Date.now() < closeDeadline, "The assigned worker did not complete the job");
      await sleep(150);
    }
    console.log("OK Worker / asignación, carga del MP3 real en AzuraCast y trabajo completado");
  } finally {
    socket.terminate();
  }
}

async function relay(ownerId: string, owner: Record<string, string>, supervisor: Record<string, string>): Promise<void> {
  const socket = await connect("/live-relay");
  try {
    await exchange(socket, "authed", { type: "auth", token: owner.Authorization.slice(7) });
    await exchange(socket, "live", { type: "start", streamerUsername: "fixture-dj", override: true });
    const source = spawn("ffmpeg", [
      "-nostdin", "-hide_banner", "-loglevel", "error", "-re", "-f", "lavfi", "-i", "sine=frequency=660",
      "-t", "45", "-c:a", "libopus", "-cluster_time_limit", "500", "-flush_packets", "1", "-f", "webm", "pipe:1",
    ], { stdio: ["ignore", "pipe", "ignore"] });
    try {
      source.stdout.on("data", (chunk: Buffer) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(chunk);
      });
      await sleep(5000);
      const received = await (await request("/admin-api/djs/relay/status", 200, { headers: supervisor })).json() as {
        relay: { bytesReceived: number };
      };
      assert(received.relay.bytesReceived > 1000, "The relay did not receive the fixture audio");

      // Icecast can send a burst of audio queued before the live source takes over.
      const { stdout } = await run("ffmpeg", [
        "-nostdin", "-hide_banner", "-loglevel", "error", "-i", gateway + "/listen/" + station + "/radio.mp3",
        "-t", "23", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1",
      ], { timeout: 31_000, encoding: "buffer" });
      let live = false;
      for (let offset = 0; offset + 16_000 <= stdout.length && !live; offset += 16_000) {
        live = containsTone(stdout.subarray(offset, offset + 16_000), 660);
      }
      assert(live, "The decoded Icecast output did not contain the live test tone");

      const closed = once(socket, "close", { signal: AbortSignal.timeout(10_000) });
      await request("/admin-api/users/" + ownerId + "/revoke", 200, { method: "POST", headers: supervisor });
      const [code] = await closed;
      assert.equal(code, 1008);
      const result = await (await request("/admin-api/djs/relay/status", 200, { headers: supervisor })).json() as {
        relay: { active: boolean };
      };
      assert.equal(result.relay.active, false);
      console.log("OK Relay / tono recibido y decodificado desde Icecast, con cierre al revocar la sesión");
    } finally {
      source.kill();
    }
  } finally {
    socket.terminate();
  }
}

function containsTone(pcm: Buffer, frequency: number): boolean {
  const samples = Math.floor(pcm.length / 2);
  let sine = 0;
  let cosine = 0;
  let energy = 0;
  for (let index = 0; index < samples; index++) {
    const sample = pcm.readInt16LE(index * 2);
    const phase = (2 * Math.PI * frequency * index) / 8000;
    sine += sample * Math.sin(phase);
    cosine += sample * Math.cos(phase);
    energy += sample * sample;
  }
  return energy > 0 && (sine * sine + cosine * cosine) / (samples * energy) > 0.08;
}

try {
  const supervisor = await prisma.adminUser.create({ data: { email: "supervisor@staging.invalid", role: "SUPERADMIN" } });
  const dj = await prisma.adminUser.create({ data: { email: "dj@staging.invalid", role: "ADMIN" } });
  const headers = adminToken(supervisor.id, supervisor.tokenVersion);
  await request("/health", 200);
  await prayer(headers);
  await azuracast(headers);
  await video(headers);
  await backupFromPanel(headers, adminToken(dj.id, dj.tokenVersion));
  await worker(headers);
  await relay(dj.id, adminToken(dj.id, dj.tokenVersion), headers);
} finally {
  await prisma.$disconnect();
}
