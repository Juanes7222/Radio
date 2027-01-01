import { describe, expect, it } from 'vitest';
import {
  readBundleFrames,
  shouldReportOpen,
  stationDay,
} from '../../lib/telemetry';

describe('stationDay', () => {
  it('uses the station calendar, not UTC', () => {
    expect(stationDay(new Date('2026-11-20T04:59:00Z'))).toBe('2026-11-19');
    expect(stationDay(new Date('2026-11-20T05:00:00Z'))).toBe('2026-11-20');
  });

  it('keeps the same day through the afternoon', () => {
    expect(stationDay(new Date('2026-11-20T23:30:00Z'))).toBe('2026-11-20');
  });
});

describe('shouldReportOpen', () => {
  it('reports the first open of a device', () => {
    expect(shouldReportOpen(null, '2026-11-19')).toBe(true);
  });

  it('skips a second open on the same day', () => {
    expect(shouldReportOpen('2026-11-19', '2026-11-19')).toBe(false);
  });

  it('reports again when the station day changes', () => {
    expect(shouldReportOpen('2026-11-19', '2026-11-20')).toBe(true);
  });
});

describe('readBundleFrames', () => {
  it('keeps only numerical positions in app bundle frames', () => {
    const stack = [
      'TypeError: private prayer contents',
      '    at report@example.com (address at index.android.bundle:1:158234)',
      '    at main (/private/path/main.jsbundle:31:2034)',
      '    at submit (https://example.test/prayer?token=secret)',
      '    at unknown (/private/path/screen.tsx:54:99)',
    ].join('\n');
    expect(readBundleFrames(stack)).toEqual([
      { line: 1, column: 158234 },
      { line: 31, column: 2034 },
    ]);
  });

  it('returns up to five positions and tolerates missing traces', () => {
    const stack = ['Error', ...Array(12).fill('    at play (address at index.android.bundle:1:123)')].join('\n');
    expect(readBundleFrames(stack)).toHaveLength(5);
    expect(readBundleFrames(undefined)).toEqual([]);
  });
});
