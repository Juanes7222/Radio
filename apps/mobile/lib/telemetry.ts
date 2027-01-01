/**
 * Pure helpers for the app telemetry. They stay free of React Native imports so
 * the rules that decide when something is reported can be tested in Node.
 */
import { STATION_UTC_OFFSET_HOURS } from '../constants/api';
import { MAX_DIAGNOSTIC_FRAMES, type DiagnosticFrame } from '@radio/types';

const MS_PER_HOUR = 3_600_000;
const BUNDLE_FRAME = /^\s*at\s+.*(?:index\.android\.bundle|main\.jsbundle|index\.bundle(?:\?[^\s)]*)?):(\d{1,9}):(\d{1,9})\)?\s*$/;

/** Station calendar day of an instant, as YYYY-MM-DD. */
export function stationDay(now: Date): string {
  return new Date(now.getTime() + STATION_UTC_OFFSET_HOURS * MS_PER_HOUR)
    .toISOString()
    .slice(0, 10);
}

/**
 * A daily open is enough to measure retention, so a second cold start on the
 * same station day must not double-count the device.
 */
export function shouldReportOpen(lastReportedDay: string | null, today: string): boolean {
  return lastReportedDay !== today;
}

/** Extracts positions without retaining messages, filenames, URLs, or function names. */
export function readBundleFrames(stack: unknown): DiagnosticFrame[] {
  if (typeof stack !== 'string') return [];
  const frames: DiagnosticFrame[] = [];
  for (const line of stack.slice(0, 12_000).split('\n').slice(1)) {
    const match = BUNDLE_FRAME.exec(line);
    if (!match) continue;
    frames.push({ line: Number(match[1]), column: Number(match[2]) });
    if (frames.length === MAX_DIAGNOSTIC_FRAMES) break;
  }
  return frames;
}
