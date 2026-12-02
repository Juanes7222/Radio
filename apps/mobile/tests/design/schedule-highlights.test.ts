import { describe, expect, it } from 'vitest';
import type { ScheduleItem } from '@radio/types';
import { getLocalDayStart, getScheduleForDay, getScheduleHighlights, isScheduledNow } from '../../lib/time';

function program(id: number, title: string, start: number, end: number): ScheduleItem {
  return {
    id,
    title,
    type: 'playlist',
    start: '',
    end: '',
    start_timestamp: start,
    end_timestamp: end,
    is_now: false,
  };
}

describe('schedule highlights', () => {
  it('skips consecutive slots of the program currently airing', () => {
    const morning = program(1, 'Programa de la mañana', 100, 200);
    const secondSlot = program(2, morning.title, 200, 300);
    const afternoon = program(3, 'Programa de la tarde', 300, 400);

    const { current, next } = getScheduleHighlights([afternoon, secondSlot, morning], 220);

    expect(current).toMatchObject({ id: morning.id, end_timestamp: 300, slots: 2 });
    expect(next?.id).toBe(afternoon.id);
  });

  it('uses timestamp boundaries even when the cached flag disagrees', () => {
    const expired = { ...program(1, 'Programa anterior', 100, 200), is_now: true };
    const upcoming = program(2, 'Próximo programa', 210, 300);

    expect(isScheduledNow(expired, 200)).toBe(false);
    expect(isScheduledNow(upcoming, 210)).toBe(true);
    expect(getScheduleHighlights([expired, upcoming], 200)).toMatchObject({ next: { id: upcoming.id } });
    expect(getScheduleHighlights([expired, upcoming], 200).current).toBeUndefined();
  });

  it('keeps a program crossing midnight in the device timezone and excludes touching boundaries', () => {
    const midnight = Date.parse('2026-11-28T05:00:00Z') / 1000;
    const previous = program(1, 'Anterior', midnight - 3600, midnight);
    const overnight = program(2, 'De madrugada', midnight - 1200, midnight + 1800);
    const tomorrow = program(3, 'Mañana', midnight + 86400, midnight + 90000);

    expect(getLocalDayStart(midnight + 1200)).toBe(midnight);
    expect(getLocalDayStart(midnight - 1)).toBe(midnight - 86400);
    expect(getScheduleForDay([previous, overnight, tomorrow], midnight)).toEqual([overnight]);
  });
});
