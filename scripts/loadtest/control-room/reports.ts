import { createReadStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { PROFILES } from "../lib/cli.js";
import { parseMetricsCsv } from "../monitor/correlate.mjs";
import type { ReportFile, ReportIndex, ReportSnapshot, SeriesBucket, VpsSample } from "./model.ts";

export const BUCKET_MS = 5_000;
const WINDOW_MS = 30 * 60_000;
const READ_BYTES = 16 * 1024 * 1024;
const LATENCY_STEP = Math.log1p(0.02);
const csvName = /^[\w.-]+\.csv$/i;

export function reportFile(name: string): ReportFile | null {
  const match = /^([a-z-]+)-(edge|origin)-i([1-9]\d*)-(\d{8})T(\d{6})(\d{3})Z\.json$/.exec(name);
  if (!match) return null;
  const [, profile, path, instance, day, time, ms] = match;
  if (!PROFILES.includes(profile) || (path !== "edge" && path !== "origin")) return null;
  const startedAt = Date.parse(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4)}.${ms}Z`);
  return Number.isFinite(startedAt) ? { name, profile, path, instance: Number(instance), startedAt } : null;
}

export async function reportIndex(directory: string): Promise<ReportIndex> {
  const files = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const reports: ReportFile[] = [];
  const collectors: string[] = [];
  for (const file of files) {
    if (!file.isFile()) continue;
    const report = reportFile(file.name);
    if (report) reports.push(report);
    if (csvName.test(file.name)) collectors.push(file.name);
  }
  return { reports: reports.sort((a, b) => b.startedAt - a.startedAt || a.instance - b.instance), collectors: collectors.sort() };
}

interface Point {
  metric: string;
  time: number;
  value: number;
  path?: string;
  stage?: string;
}

export function parsePointLine(line: string): Point | null {
  try {
    const point = JSON.parse(line);
    if (point?.type !== "Point" || typeof point.metric !== "string") return null;
    const rawTime: unknown = point.data?.time;
    const time = typeof rawTime === "string" ? Date.parse(rawTime) : rawTime;
    const value: unknown = point.data?.value;
    if (typeof time !== "number" || !Number.isFinite(time) || Math.abs(time) > 8.64e15) return null;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
    const { path, stage } = point.data.tags ?? {};
    return { metric: point.metric, time, value, path: typeof path === "string" ? path : undefined, stage: typeof stage === "string" ? stage : undefined };
  } catch {
    return null;
  }
}

interface Counts {
  requests: number;
  durations: number;
  histogram: Map<number, number>;
  failureSamples: number;
  failures: number;
  throttled: number;
  vus: number | null;
  stage: string | null;
  stageTime: number;
  vusTime: number;
}

function summarizeBucket(time: number, counts: Counts): SeriesBucket {
  const { requests, durations, histogram, failureSamples, failures, throttled, vus, stage } = counts;
  const percentiles: Array<number | null> = [null, null, null];
  const ranks = [0.50, 0.95, 0.99].map((rate) => Math.ceil(durations * rate));
  let cumulative = 0;
  let index = 0;
  for (const [bin, count] of [...histogram].sort(([a], [b]) => a - b)) {
    cumulative += count;
    while (index < ranks.length && cumulative >= ranks[index]) {
      percentiles[index++] = Math.round(Math.expm1(bin * LATENCY_STEP));
    }
  }
  return {
    time, requests, rps: requests / (BUCKET_MS / 1000),
    p50: percentiles[0], p95: percentiles[1], p99: percentiles[2],
    failureRate: failureSamples ? failures / failureSamples * 100 : null,
    throttleRate: requests ? throttled / requests * 100 : null,
    vus, stage,
  };
}

class ReportReader {
  offset = 0;
  decoder = new StringDecoder("utf8");
  tail = "";
  buckets = new Map<number, Counts>();
  latest = Number.NEGATIVE_INFINITY;

  add(point: Point): void {
    const time = Math.floor(point.time / BUCKET_MS) * BUCKET_MS;
    this.latest = Math.max(this.latest, time);
    if (time <= this.latest - WINDOW_MS) return;
    let counts = this.buckets.get(time);
    if (!counts) {
      counts = { requests: 0, durations: 0, histogram: new Map(), failureSamples: 0, failures: 0, throttled: 0, vus: null, stage: null, stageTime: -Infinity, vusTime: -Infinity };
      this.buckets.set(time, counts);
      for (const oldest of this.buckets.keys()) {
        if (oldest <= this.latest - WINDOW_MS) this.buckets.delete(oldest);
      }
    }
    if (point.stage !== undefined && point.time >= counts.stageTime) {
      counts.stage = point.stage;
      counts.stageTime = point.time;
    }
    switch (point.metric) {
      case "http_reqs": counts.requests += point.value; break;
      case "http_req_duration": {
        counts.durations++;
        const bin = Math.ceil(Math.log1p(point.value) / LATENCY_STEP);
        counts.histogram.set(bin, (counts.histogram.get(bin) ?? 0) + 1);
        break;
      }
      case "http_req_failed": counts.failureSamples++; counts.failures += point.value; break;
      case "throttled_requests": counts.throttled += point.value; break;
      case "vus":
        if (point.time >= counts.vusTime) {
          counts.vus = point.value;
          counts.vusTime = point.time;
        }
        break;
    }
  }

  async read(file: string, report: ReportFile, size: number): Promise<SeriesBucket[]> {
    if (this.offset < size) {
      const stream = createReadStream(file, { start: this.offset, end: Math.min(size, this.offset + READ_BYTES) - 1 });
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        const lines = (this.tail + this.decoder.write(chunk)).split("\n");
        this.tail = lines.pop() ?? "";
        for (const line of lines) {
          const point = parsePointLine(line);
          if (point && (!point.path || point.path === report.path)) this.add(point);
        }
        this.offset += chunk.length;
      }
    }
    return [...this.buckets].sort(([a], [b]) => a - b).map(([time, counts]) => summarizeBucket(time, counts));
  }
}

export function parseVps(text: string, from: number, to: number): VpsSample[] {
  return parseMetricsCsv(text.slice(0, text.lastIndexOf("\n") + 1)).flatMap((row) => {
    const time = row.ts * 1000;
    const values = [row.cpu_pct, row.mem_available_kb, row.mem_total_kb, row.net_rx_bytes, row.net_tx_bytes, row.restarts];
    if (!(time >= from && time < to) || row.mem_total_kb <= 0 || !values.every((value) => Number.isFinite(value) && value >= 0)) return [];
    return [{ time, cpu: row.cpu_pct, memory: row.mem_available_kb / row.mem_total_kb * 100, rx: row.net_rx_bytes, tx: row.net_tx_bytes, restarts: row.restarts }];
  }).sort((a, b) => a.time - b.time);
}

export function createReportReader(directory: string) {
  const readers = new Map<string, { reader: ReportReader; identity: string; size: number; updated: number; pending?: Promise<SeriesBucket[]>; buckets?: SeriesBucket[] }>();
  return async (report: ReportFile, collector?: string): Promise<ReportSnapshot> => {
    const file = join(directory, report.name);
    const info = await stat(file);
    const identity = `${info.dev}:${info.ino}:${info.birthtimeMs}`;
    let entry = readers.get(report.name);
    if (!entry || entry.identity !== identity || info.size < entry.size || (info.size === entry.size && info.mtimeMs !== entry.updated)) {
      entry = { reader: new ReportReader(), identity, size: info.size, updated: info.mtimeMs };
    }
    entry.size = info.size;
    entry.updated = info.mtimeMs;
    readers.delete(report.name);
    readers.set(report.name, entry);
    if (readers.size > 3) {
      const oldest = readers.keys().next().value;
      if (oldest) readers.delete(oldest);
    }
    const current = entry;
    if (!current.pending && (!current.buckets || current.reader.offset < info.size)) {
      current.pending = current.reader.read(file, report, info.size).then((buckets) => {
        current.buckets = buckets;
        return buckets;
      }).finally(() => { current.pending = undefined; });
    }
    const buckets = (await current.pending) ?? current.buckets ?? [];
    let vps: VpsSample[] = [];
    if (collector && buckets.length) {
      const csv = join(directory, collector);
      if ((await stat(csv)).size > 8 * 1024 * 1024) throw new Error("CSV demasiado grande");
      vps = parseVps(await readFile(csv, "utf8"), buckets[0].time, buckets[buckets.length - 1].time + BUCKET_MS);
    }
    return { buckets, vps, indexing: current.reader.offset < info.size, updatedAt: info.mtimeMs };
  };
}
