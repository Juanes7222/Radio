import { describe, expect, it } from 'vitest';
import type { ScheduleItem } from '@radio/types';
import { agendaForToday, localMidnight, nextScheduledDay, scheduleForDay } from '../../src/lib/scheduleGuide';

const day = new Date(2026, 11, 31).getTime() / 1000;
const tomorrow = localMidnight(day, 1);

function slot(id: number, start: number, end: number): ScheduleItem {
  return {
    id, title: String(id), type: 'playlist', start_timestamp: start, end_timestamp: end,
    start: new Date(start * 1000).toISOString(), end: new Date(end * 1000).toISOString(), is_now: false,
  };
}

describe('agenda local', () => {
  it('salta días vacíos y respeta el filtro al buscar la siguiente fecha', () => {
    const later = localMidnight(day, 3);
    const schedule = [slot(1, tomorrow, tomorrow + 60), {
      ...slot(2, later, later + 60),
      category: { id: 'reading', name: 'Lectura', icon: 'book', color: '#aaaaaa', description: null },
    }];
    const days = [tomorrow, localMidnight(day, 2), later];
    expect(nextScheduledDay(schedule, days, null)).toBe(tomorrow);
    expect(nextScheduledDay(schedule, days, 'reading')).toBe(later);
    expect(nextScheduledDay(schedule, days, 'music')).toBeUndefined();
  });

  it('incluye una emisión que sigue después de medianoche sin repetirla ni mezclar semanas', () => {
    const overnight = slot(1, day - 60, day + 60);
    const followingWeek = localMidnight(day, 7);
    const items = [overnight, overnight, slot(2, day - 120, day), slot(3, tomorrow, tomorrow + 60),
      slot(4, followingWeek, followingWeek + 60)];
    expect(scheduleForDay(items, day, null).map(item => item.id)).toEqual([1]);
    expect(scheduleForDay(items, tomorrow, null).map(item => item.id)).toEqual([3]);
  });

  it('usa los intervalos de la guía y conserva los horarios simultáneos', () => {
    const previous = slot(1, day, day + 60);
    const current = slot(2, day + 60, day + 120);
    const overlap = slot(3, day + 30, day + 120);
    const next = slot(4, day + 120, day + 180);
    const items = scheduleForDay([next, overlap, previous, current], day, null);
    expect(agendaForToday(items, day + 60)).toEqual({
      earlier: [expect.objectContaining({ id: 1 })],
      current: [expect.objectContaining({ id: 3 }), expect.objectContaining({ id: 2 })],
      next: expect.objectContaining({ id: 4 }),
      later: [],
    });
  });
});
