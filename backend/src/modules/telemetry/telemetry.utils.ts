import { createHash } from "node:crypto";
import { parseDiagnosticReport, type DiagnosticReport, type TelemetryErrorStatus, type TelemetryPlatform } from "@radio/types";
import { AppError } from "../../shared/errors/app-error";

const DEVICE_ID_PATTERN = /^[A-Za-z0-9._:-]{6,128}$/;
const ERROR_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_MESSAGE_LENGTH = 500;
const MAX_STACK_LENGTH = 4000;
const MAX_APP_VERSION_LENGTH = 32;
const DEFAULT_WINDOW_DAYS = 30;
const MAX_WINDOW_DAYS = 180;
const DEFAULT_ERROR_STATUS: TelemetryErrorStatus = "open";
const FINGERPRINT_FRAMES = 3;

export function parseConsentedErrorReport(body: unknown): DiagnosticReport | null {
  if (typeof body !== "object" || body === null ||
      !("consent" in body) || body.consent !== true || !("adult" in body) || body.adult !== true ||
      !("report" in body)) return null;
  return parseDiagnosticReport(body.report);
}

export function describeErrorReport(report: DiagnosticReport): { fingerprint: string; stack: string } {
  const { category, platform, appVersion, buildVersion, updateId, frames } = report;
  const group = [category, platform, appVersion, buildVersion, updateId, frames.slice(0, FINGERPRINT_FRAMES)];
  const stack = [
    buildVersion ? `Compilación ${buildVersion}` : null,
    updateId ? `Actualización ${updateId}` : null,
    ...frames.map(({ line, column }) => `Paquete JavaScript · línea ${line}, columna ${column}`),
  ].filter(Boolean).join("\n") || "Sin posiciones disponibles en el paquete JavaScript.";
  return { fingerprint: fingerprintError(JSON.stringify(group), null), stack };
}

export function isValidDeviceId(value: unknown): value is string {
  return typeof value === "string" && DEVICE_ID_PATTERN.test(value.trim());
}

/** Trims the message and rejects an empty one: a blank group is not triageable. */
export function normalizeMessage(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new AppError(400, '"message" es obligatorio.');
  }

  return value.trim().slice(0, MAX_MESSAGE_LENGTH);
}

export function normalizeStack(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  return value.trim().slice(0, MAX_STACK_LENGTH);
}

export function normalizeAppVersion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const version = value.trim();
  return version.length <= MAX_APP_VERSION_LENGTH && /^\d+\.\d+\.\d+$/.test(version) ? version : null;
}

export function normalizePlatform(value: unknown): TelemetryPlatform | null {
  if (typeof value !== "string") return null;

  const platform = value.trim().toLowerCase();
  return platform === "android" || platform === "ios" ? platform : null;
}

/** Filters of the failure section, already validated and normalized. */
export interface ErrorFilters {
  readonly platform?: TelemetryPlatform;
  readonly appVersion?: string;
  readonly status: TelemetryErrorStatus;
}

export function parseErrorFilters(query: {
  platform?: unknown;
  appVersion?: unknown;
  status?: unknown;
}): ErrorFilters {
  return {
    platform: parsePlatformFilter(query.platform),
    appVersion: parseVersionFilter(query.appVersion),
    status: parseErrorStatus(query.status),
  };
}

export function parsePlatformFilter(raw: unknown): TelemetryPlatform | undefined {
  if (raw === undefined) return undefined;

  const platform = normalizePlatform(raw);
  if (platform === null) {
    throw new AppError(400, '"platform" debe ser android o ios.');
  }

  return platform;
}

export function parseVersionFilter(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string") {
    throw new AppError(400, '"appVersion" debe ser texto.');
  }

  const version = raw.trim();
  if (version.length === 0 || version.length > MAX_APP_VERSION_LENGTH) {
    throw new AppError(
      400,
      `"appVersion" debe tener entre 1 y ${MAX_APP_VERSION_LENGTH} caracteres.`
    );
  }

  return version;
}

export function parseErrorStatus(raw: unknown): TelemetryErrorStatus {
  if (raw === undefined) return DEFAULT_ERROR_STATUS;
  if (raw === "open" || raw === "resolved" || raw === "all") return raw;

  throw new AppError(400, '"status" debe ser open, resolved o all.');
}

export function parseErrorId(raw: unknown): string {
  if (typeof raw !== "string" || !ERROR_ID_PATTERN.test(raw)) {
    throw new AppError(400, "Identificador de fallo inválido.");
  }

  return raw;
}

/** Reads the resolution flag from the body and rejects a missing or non-boolean value. */
export function parseResolvedFlag(body: unknown): boolean {
  if (typeof body !== "object" || body === null || !("resolved" in body)) {
    throw new AppError(400, '"resolved" es obligatorio.');
  }

  const resolved = (body as { resolved: unknown }).resolved;
  if (typeof resolved !== "boolean") {
    throw new AppError(400, '"resolved" debe ser un booleano.');
  }

  return resolved;
}

/**
 * Stack frames without their line and column: those numbers change on every
 * build and would split the same failure into a new row each release.
 */
function stableFrames(stack: string | null): string {
  if (!stack) return "";

  return stack
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at "))
    .slice(0, FINGERPRINT_FRAMES)
    .map((frame) => frame.replace(/:\d+(?::\d+)?\)?$/, "").replace(/\s+/g, " "))
    .join("\n");
}

/** Stable grouping key for an application failure. */
export function fingerprintError(message: string, stack: string | null): string {
  return createHash("sha256").update(`${message}\n${stableFrames(stack)}`).digest("hex");
}

/**
 * `?days` for the admin snapshot. It follows the same contract as the rest of
 * the panel: absent means the default, a value above the cap is clamped, and
 * anything that is not a plain positive integer is rejected instead of
 * reaching Prisma as NaN.
 */
export function parseWindowDays(raw: unknown): number {
  if (raw === undefined) return DEFAULT_WINDOW_DAYS;
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) {
    throw new AppError(400, '"days" debe ser un número entero positivo.');
  }

  const days = Number(raw);
  if (days < 1) {
    throw new AppError(400, '"days" debe ser un número entero positivo.');
  }

  return Math.min(days, MAX_WINDOW_DAYS);
}
