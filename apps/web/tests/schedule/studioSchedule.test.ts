import { describe, expect, it } from 'vitest';
import { categoryInk, stationMidnight, stationTime } from '../../src/lib/studioSchedule';

describe('station calendar', () => {
  it('groups both sides of midnight in Bogotá independently of the browser time zone', () => {
    const midnight = Date.parse('2026-12-25T05:00:00Z') / 1000;
    expect(stationMidnight(midnight - 1)).toBe(midnight - 86_400);
    expect(stationMidnight(midnight)).toBe(midnight);
    expect(stationTime(midnight - 1)).toBe('23:59');
    expect(stationTime(midnight)).toBe('00:00');
  });

  it('changes the label color at the contrast threshold', () => {
    expect(categoryInk('#757575')).toBe('white');
    expect(categoryInk('#767676')).toBe('black');
    expect(categoryInk('#FFCC00')).toBe('black');
    expect(categoryInk('invalid')).toBe('hsl(var(--primary-foreground))');
  });
});
