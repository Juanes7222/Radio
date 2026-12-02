import { afterEach, describe, expect, it, vi } from 'vitest';

const originalZone = process.env.TZ;

afterEach(() => {
  if (originalZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalZone;
  vi.resetModules();
});

describe('device timezone', () => {
  it('shows a station instant in the device timezone instead of the station zone', async () => {
    process.env.TZ = 'UTC';
    vi.resetModules();
    const { guideTime } = await import('../lib/scheduleGuide');
    const { formatScheduleTime } = await import('../lib/time');

    const instant = Date.parse('2026-12-29T05:00:00Z') / 1000;

    // Midnight in Bogotá, 05:00 in the device's UTC zone.
    expect(guideTime(instant)).toBe('05:00');
    expect(formatScheduleTime(instant)).toContain('05:00');
  });
});
