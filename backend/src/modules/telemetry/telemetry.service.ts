import type { AppError as AppErrorRow, Prisma } from "@prisma/client";
import type { TelemetryRecentError, TelemetrySnapshot } from "@radio/types";
import { prisma } from "../../infrastructure/database/prisma";
import { AppError } from "../../shared/errors/app-error";
import { getStationTime } from "../../shared/utils/date";
import {
  buildDailyActive,
  computeRetention,
  dayIndex,
  dayKeyFromIndex,
  type ActivityEntry,
} from "./telemetry.analytics";
import { fingerprintError, type ErrorFilters } from "./telemetry.utils";

export type RecentError = TelemetryRecentError;
export type { TelemetrySnapshot };

export interface ActivityInput {
  readonly deviceId: string;
  readonly appVersion: string | null;
  readonly platform: string | null;
}

export interface ErrorInput {
  readonly deviceId: string | null;
  readonly message: string;
  readonly stack: string | null;
  readonly appVersion: string | null;
  readonly platform: string | null;
}

const RECENT_ERRORS_LIMIT = 20;

function toRecentError(row: AppErrorRow): TelemetryRecentError {
  return {
    id: row.id,
    message: row.message,
    stack: row.stack,
    appVersion: row.appVersion,
    platform: row.platform,
    deviceId: row.deviceId,
    occurrences: row.occurrences,
    firstSeenAt: row.firstSeenAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}

function buildErrorWhere(filters: ErrorFilters): Prisma.AppErrorWhereInput {
  const where: Prisma.AppErrorWhereInput = {};

  if (filters.platform !== undefined) where.platform = filters.platform;
  if (filters.appVersion !== undefined) where.appVersion = filters.appVersion;
  if (filters.status === "open") where.resolvedAt = null;
  if (filters.status === "resolved") where.resolvedAt = { not: null };

  return where;
}

/**
 * Records that the device opened the app today. The station day, not the
 * device clock, decides the bucket, and the unique (device, day) key makes the
 * call idempotent so a cold start per session never inflates the count.
 */
export async function recordActivity(input: ActivityInput): Promise<string> {
  const day = getStationTime().dayKey;

  await prisma.deviceActivity.upsert({
    where: { deviceId_day: { deviceId: input.deviceId, day } },
    create: {
      deviceId: input.deviceId,
      day,
      appVersion: input.appVersion,
      platform: input.platform,
    },
    update: {
      appVersion: input.appVersion,
      platform: input.platform,
    },
  });

  return day;
}

/**
 * Groups a JavaScript failure by fingerprint. The message and the stack of the
 * first occurrence are kept: later occurrences are the same failure with a
 * different call site, and overwriting them would make triage harder.
 */
export async function recordError(input: ErrorInput): Promise<void> {
  const fingerprint = fingerprintError(input.message, input.stack);

  await prisma.appError.upsert({
    where: { fingerprint },
    create: {
      fingerprint,
      message: input.message,
      stack: input.stack,
      appVersion: input.appVersion,
      platform: input.platform,
      deviceId: input.deviceId,
    },
    update: {
      occurrences: { increment: 1 },
      lastSeenAt: new Date(),
      appVersion: input.appVersion,
      platform: input.platform,
      deviceId: input.deviceId,
    },
  });
}

/**
 * Usage and failure summary for the admin panel. Retention is computed over
 * devices whose first activity falls inside the requested window, which is why
 * the cohort query looks at the whole table: a device that started before the
 * window is not a new cohort and must not be counted as one. The failure
 * filters scope the counters and the list, not the activity series.
 */
export async function readSnapshot(
  windowDays: number,
  errorFilters: ErrorFilters
): Promise<TelemetrySnapshot> {
  const stationDay = getStationTime().dayKey;
  const lastIndex = dayIndex(stationDay);
  if (lastIndex === null) {
    throw new Error(`Invalid station day: ${stationDay}`);
  }

  const firstDay = dayKeyFromIndex(lastIndex - (windowDays - 1));
  const errorWhere = buildErrorWhere(errorFilters);

  const [
    cohortRows,
    windowEntries,
    uniqueErrors,
    occurrenceTotals,
    recentErrors,
    platformRows,
    versionRows,
  ] = await Promise.all([
    prisma.deviceActivity.groupBy({ by: ["deviceId"], _min: { day: true } }),
    prisma.deviceActivity.findMany({
      where: { day: { gte: firstDay } },
      select: { deviceId: true, day: true },
    }),
    prisma.appError.count({ where: errorWhere }),
    prisma.appError.aggregate({ where: errorWhere, _sum: { occurrences: true } }),
    prisma.appError.findMany({
      where: errorWhere,
      orderBy: { lastSeenAt: "desc" },
      take: RECENT_ERRORS_LIMIT,
    }),
    prisma.appError.findMany({ distinct: ["platform"], select: { platform: true } }),
    prisma.appError.findMany({ distinct: ["appVersion"], select: { appVersion: true } }),
  ]);

  const cohortDevices = new Set(
    cohortRows
      .filter((row) => row._min.day !== null && row._min.day >= firstDay)
      .map((row) => row.deviceId)
  );

  const entries: ActivityEntry[] = windowEntries.map((row) => ({
    deviceId: row.deviceId,
    day: row.day,
  }));
  const cohortEntries = entries.filter((entry) => cohortDevices.has(entry.deviceId));

  const dailyActive = buildDailyActive(entries, windowDays, stationDay);
  const lastPoint = dailyActive[dailyActive.length - 1];

  const platforms = platformRows
    .map((row) => row.platform)
    .filter((value): value is string => value !== null)
    .sort();

  const versions = versionRows
    .map((row) => row.appVersion)
    .filter((value): value is string => value !== null)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

  return {
    stationDay,
    windowDays,
    activeToday: lastPoint?.devices ?? 0,
    dailyActive,
    retention: computeRetention(cohortEntries, stationDay),
    errors: {
      unique: uniqueErrors,
      occurrences: occurrenceTotals._sum.occurrences ?? 0,
      recent: recentErrors.map(toRecentError),
      platforms,
      versions,
    },
  };
}

/** Marks a grouped failure as handled, or opens it again. */
export async function setErrorResolved(
  id: string,
  resolved: boolean
): Promise<TelemetryRecentError> {
  const existing = await prisma.appError.findUnique({ where: { id }, select: { id: true } });
  if (existing === null) {
    throw new AppError(404, "No se encontró el fallo.");
  }

  const row = await prisma.appError.update({
    where: { id },
    data: { resolvedAt: resolved ? new Date() : null },
  });

  return toRecentError(row);
}
