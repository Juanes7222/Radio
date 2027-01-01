import { isDiagnosticError, type DiagnosticError } from './privacy';

export const MAX_DIAGNOSTIC_FRAMES = 5;

export interface DiagnosticFrame {
  readonly line: number;
  readonly column: number;
}

export interface DiagnosticReport {
  readonly id: string;
  readonly category: DiagnosticError;
  readonly platform: 'android' | 'ios';
  readonly appVersion: string;
  readonly buildVersion: string | null;
  readonly updateId: string | null;
  readonly frames: readonly DiagnosticFrame[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBundlePosition(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999_999_999;
}

export function parseDiagnosticReport(value: unknown): DiagnosticReport | null {
  if (!isRecord(value)) return null;
  const { id, category, platform, appVersion, buildVersion, updateId, frames } = value;
  if (
    typeof id !== 'string' || !/^[a-z0-9]{24,40}$/.test(id) ||
    !isDiagnosticError(category) ||
    (platform !== 'android' && platform !== 'ios') ||
    typeof appVersion !== 'string' || !/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(appVersion) ||
    (buildVersion !== null && (typeof buildVersion !== 'string' || !/^\d{1,8}(?:\.\d{1,8}){0,2}$/.test(buildVersion))) ||
    (updateId !== null && (typeof updateId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(updateId))) ||
    !Array.isArray(frames) || frames.length > MAX_DIAGNOSTIC_FRAMES
  ) {
    return null;
  }

  const positions: DiagnosticFrame[] = [];
  for (const frame of frames as unknown[]) {
    if (!isRecord(frame) || !isBundlePosition(frame.line) || !isBundlePosition(frame.column)) return null;
    positions.push({ line: frame.line, column: frame.column });
  }

  return { id, category, platform, appVersion, buildVersion, updateId, frames: positions };
}
