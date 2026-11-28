import { once } from "node:events";
import { appendFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import type { ManagedRun } from "../../../scripts/loadtest/control-room/model.ts";
import { startControlRoom } from "../../../scripts/loadtest/control-room/server.ts";
import { settingsResponse } from "../../../scripts/loadtest/control-room/settings.ts";

const time = "2026-11-27T13:00:00Z";
const point = (metric: string, value: number, path = "origin") => JSON.stringify({
  type: "Point", metric, data: { time, value, tags: { path, stage: "2" } },
});

it("starts one configured run, exposes instance progress, and retains a stopped report", async () => {
  const directory = await mkdtemp(join(tmpdir(), "radio-managed-run-"));
  const fixture = join(directory, "runner.mjs");
  const name = "smoke-edge-i1-20261127T130000000Z.json";
  await writeFile(join(directory, "index.html"), '<meta name="load-room-token" content="__LOAD_ROOM_SESSION_TOKEN__">');
  await writeFile(fixture, `
    import { writeFileSync } from 'node:fs';
    const id = 1;
    const report = ${JSON.stringify(`reports/${name}`)};
    writeFileSync(${JSON.stringify(join(directory, name))}, ${JSON.stringify(`${point("http_reqs", 2, "edge")}\n`)});
    process.send({ type: 'started', marker: '1795784400000' });
    process.send({ type: 'instance', id, report, status: 'running' });
    process.on('message', (message) => {
      if (message.type !== 'stop') return;
      process.send({ type: 'stopping' });
      process.send({ type: 'instance', id, report, status: 'truncated' }, () => process.disconnect());
    });
  `);
  const { url, server } = await startControlRoom({
    dist: directory, reports: directory, settings: join(directory, "settings.json"),
    runner: { file: fixture, env: { ...process.env, K6_BASE_URL: "http://127.0.0.1", K6_ORIGIN_URL: "", K6_ADMIN_TOKEN: "" } },
  });
  try {
    const html = await (await fetch(url)).text();
    const token = html.match(/content="([a-f0-9]{64})"/)?.[1] ?? "";
    const headers = { "x-load-room-token": token, "Content-Type": "application/json" };
    const post = (route: string, body: object) => fetch(`${url}/api/${route}`, { method: "POST", headers, body: JSON.stringify(body) });
    const status = async (): Promise<ManagedRun | null> => (await fetch(`${url}/api/run`, { headers })).json();
    const settings = { profile: "smoke", path: "edge", vus: 1 };

    expect(await status()).toBeNull();
    expect((await post("run", { ...settings, url: "https://example.com" })).status).toBe(400);
    expect((await post("run", { ...settings, path: "origin" })).status).toBe(400);
    expect((await post("run", { ...settings, profile: "admin-reads" })).status).toBe(400);
    const started = await post("run", settings);
    expect(started.status).toBe(202);
    const { id } = await started.json() as ManagedRun;
    expect((await post("run", settings)).status).toBe(409);
    expect((await post("stop", { id: "older-run" })).status).toBe(409);
    await vi.waitFor(async () => expect(await status()).toMatchObject({
      status: "running", marker: "1795784400000", instances: [{ id: 1, report: name, status: "running" }],
    }));
    expect((await post("stop", { id })).status).toBe(202);
    await vi.waitFor(async () => expect(await status()).toMatchObject({ status: "truncated", instances: [{ status: "truncated" }] }));
    expect((await fetch(`${url}/api/report?name=${name}`, { headers })).status).toBe(200);
  } finally {
    const closed = once(server, "close");
    server.close();
    await closed;
    await rm(directory, { recursive: true, force: true });
  }
});

it("builds scenario-specific flags from validated and non-secret fields", () => {
  expect(settingsResponse({ profile: "capacity", path: "origin", vus: 10, duration: "5m", vusMax: 1600, instances: 2 }).command)
    .toBe("node scripts/loadtest/run.mjs capacity --path origin --vus-max 1600 --instances 2");
  expect(settingsResponse({ profile: "search-isolated", path: "edge", vus: 100, duration: "2m" }).command)
    .toBe("node scripts/loadtest/run.mjs search-isolated --path edge --duration 2m");
  expect(() => settingsResponse({ profile: "smoke", path: "edge", duration: "0s" })).toThrow(/duración/);
  expect(() => settingsResponse({ profile: "smoke", path: "edge", K6_ADMIN_TOKEN: "sensitive" })).toThrow(/no permitidos/);
});

it("protects local API access and reads appended reports without double counting or mixing paths", async () => {
  const directory = await mkdtemp(join(tmpdir(), "radio-load-room-"));
  const name = "capacity-origin-i1-20261127T130000000Z.json";
  const report = join(directory, name);
  const settings = join(directory, "settings.json");
  const nextPoint = point("http_reqs", 1);
  await writeFile(join(directory, "index.html"), '<meta name="load-room-token" content="__LOAD_ROOM_SESSION_TOKEN__">');
  await writeFile(report, [null, point("http_reqs", 2), point("http_reqs", 20, "edge"), point("http_req_duration", 200), point("http_req_failed", 0), point("throttled_requests", 1), nextPoint.slice(0, 40)].join("\n"));
  await writeFile(join(directory, "vps.csv"), "ts,cpu_pct,rss_kb,mem_available_kb,mem_total_kb,net_rx_bytes,net_tx_bytes,restarts\n1795784400,40,100,600,1000,2048,4096,4\n1795784401,50,100,600,1000,2048,4096,4");
  const { url, server } = await startControlRoom({ dist: directory, reports: directory, settings });
  try {
    expect((await fetch(`${url}/api/reports`)).status).toBe(401);
    const html = await (await fetch(url)).text();
    const token = html.match(/content="([a-f0-9]{64})"/)?.[1] ?? "";
    const headers = { "x-load-room-token": token, "Content-Type": "application/json" };
    expect((await fetch(`${url}/api/reports`, { headers: { ...headers, Origin: "https://example.com" } })).status).toBe(403);
    const listing = await (await fetch(`${url}/api/reports`, { headers })).json();
    expect(listing).toMatchObject({ reports: [{ name, instance: 1, path: "origin" }], collectors: ["vps.csv"] });
    const endpoint = `${url}/api/report?name=${name}&collector=vps.csv`;
    const first = await (await fetch(endpoint, { headers })).json();
    expect(first.buckets).toMatchObject([{ requests: 2, failureRate: 0, throttleRate: 50, stage: "2" }]);
    expect(first.buckets[0].p95).toBeGreaterThanOrEqual(200);
    expect(first.buckets[0].p95).toBeLessThan(205);
    expect(first.vps).toMatchObject([{ cpu: 40, memory: 60 }]);
    await appendFile(report, `${nextPoint.slice(40)}\n`);
    const second = await (await fetch(endpoint, { headers })).json();
    expect(second.buckets).toMatchObject([{ requests: 3, rps: 0.6 }]);
    const unchanged = await (await fetch(endpoint, { headers })).json();
    expect(unchanged.buckets).toEqual(second.buckets);
    expect((await fetch(`${url}/api/report?name=../settings.json`, { headers })).status).toBe(404);

    const post = (body: object) => fetch(`${url}/api/settings`, { method: "POST", headers, body: JSON.stringify(body) });
    expect((await post({ profile: "smoke", path: "edge", vus: 2 })).status).toBe(200);
    expect((await post({ profile: "smoke", path: "edge", JWT_SECRET: "sensitive" })).status).toBe(400);
    expect(JSON.parse(await readFile(settings, "utf8"))).toEqual({ profile: "smoke", path: "edge", vus: 2 });
  } finally {
    const closed = once(server, "close");
    server.close();
    await closed;
    await rm(directory, { recursive: true, force: true });
  }
});
