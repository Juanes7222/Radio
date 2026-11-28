export type LoadPath = "edge" | "origin";

export interface RunSettings {
  profile: string;
  path: LoadPath;
  vus?: number;
  duration?: string;
  vusMax?: 800 | 1600;
  instances?: number;
}

export interface SettingsResponse {
  settings: RunSettings;
  profiles: string[];
  command: string;
}

export type RunStatus = "starting" | "running" | "stopping" | "finished" | "failed" | "truncated";

export interface RunInstance {
  id: number;
  report: string;
  status: "starting" | "running" | "finished" | "failed" | "truncated";
  exitCode: number | null;
}

export interface ManagedRun {
  id: string;
  settings: RunSettings;
  status: RunStatus;
  marker: string | null;
  startedAt: number;
  finishedAt: number | null;
  instances: RunInstance[];
  error: string | null;
}

export interface ReportFile {
  name: string;
  profile: string;
  path: LoadPath;
  instance: number;
  startedAt: number;
}

export interface ReportIndex {
  reports: ReportFile[];
  collectors: string[];
}

export interface SeriesBucket {
  time: number;
  requests: number;
  rps: number;
  p50: number | null;
  p95: number | null;
  p99: number | null;
  failureRate: number | null;
  throttleRate: number | null;
  vus: number | null;
  stage: string | null;
}

export interface VpsSample {
  time: number;
  cpu: number;
  memory: number;
  rx: number;
  tx: number;
  restarts: number;
}

export interface ReportSnapshot {
  buckets: SeriesBucket[];
  vps: VpsSample[];
  indexing: boolean;
  updatedAt: number;
}
