import { describe, expect, it } from 'vitest';
import type { ScheduleItem } from '@radio/types';
import {
  agendaHighlights, airingPeriod, buildScheduleGuide, groupSchedulePatterns,
  guideDayLabel, guideTime, guideTimeRange, nextAiring,
} from '../lib/scheduleGuide';
import { SECONDS_PER_DAY } from '../lib/time';

const day = Date.parse('2026-12-29T05:00:00Z') / 1000;
const slot = (id: number, start: number, end: number, fields: Partial<ScheduleItem> = {}): ScheduleItem => ({
  id, start_timestamp: day + start * 60, end_timestamp: day + end * 60,
  is_now: false, start: '', end: '', type: 'playlist', title: 'UN MENSAJE A LA CONCIENCIA',
  ...fields,
});

describe('schedule guide', () => {
  it('groups rules of the same source while preserving other types, categories and similar names', () => {
    const first = slot(6, 540, 545);
    const second = slot(16, 780, 785);
    const streamer = slot(6, 540, 545, { type: 'streamer' });
    const similar = slot(18, 845, 850, { title: 'UN MENSAJE A LA CONCIENCIA II' });
    const categorized = slot(20, 920, 925, {
      category: { id: 'different', name: 'Reflexiones', icon: 'book', color: '', description: null },
    });
    const guide = buildScheduleGuide([second, first, first, streamer, similar, categorized], day);

    expect(guide.programs).toHaveLength(4);
    expect(guide.airings).toHaveLength(5);
    expect(guide.programs.find((item) => item.airings.length === 2)?.airings).toEqual([first, second]);
  });

  it('keeps simultaneous and adjacent airings and chooses the next known start even during another block', () => {
    const first = slot(1, 60, 130);
    const overlap = slot(2, 90, 105);
    const upcoming = slot(3, 120, 125, { is_now: true });
    const adjacent = slot(4, 130, 140);
    const guide = buildScheduleGuide([adjacent, overlap, upcoming, first], day);
    const now = day + 100 * 60;

    expect(agendaHighlights(guide.airings, now, day)).toEqual({ current: [first, overlap], next: upcoming, nextIsToday: true });
    expect(nextAiring(guide.airings, upcoming.start_timestamp)).toBe(adjacent);
    expect(nextAiring(guide.airings, adjacent.end_timestamp)).toBeUndefined();
  });

  it('keeps an overnight airing in both applicable agendas and stops at the known rolling window', () => {
    const overnight = slot(1, -15, 10);
    const midnight = slot(4, 23 * 60, 1440 + 30);
    const last = slot(2, 6 * 1440 + 23 * 60, 7 * 1440);
    const outside = slot(3, 7 * 1440, 7 * 1440 + 1);
    const guide = buildScheduleGuide([outside, overnight, last, midnight], day);

    expect(guide.days).toHaveLength(7);
    expect(guide.days[0].airings).toEqual([overnight, midnight]);
    expect(guide.days[1].airings).toEqual([midnight]);
    expect(airingPeriod(overnight, day)).toBe('Desde el día anterior');
    expect(guide.days[6].airings).toEqual([last]);
    expect(guideDayLabel(guide.days[6].date, day)).toContain('enero');
    expect(guideTime(day)).toBe('00:00');
    expect(guideTime(day + 9 * 3600)).toBe('09:00');
    expect(guideTimeRange(overnight)).toContain('00:10 del');
    expect(guideTimeRange(midnight, 'relative')).toBe('23:00 – 00:30 del día siguiente');
  });

  it('groups only full matching daily ranges, including duration and multiplicity', () => {
    const monday = [slot(1, 720, 725), slot(2, 900, 906)];
    const tuesday = [slot(1, 2160, 2165), slot(2, 2340, 2346)];
    const wednesday = [slot(1, 3600, 3605), slot(2, 3780, 3789)];
    const thursday = [slot(1, 5040, 5045)];
    const guide = buildScheduleGuide([...monday, ...tuesday, ...wednesday, ...thursday], day);
    const patterns = groupSchedulePatterns(guide.programs[0].airings);

    expect(patterns.map((pattern) => pattern.dates)).toEqual([
      [day, day + SECONDS_PER_DAY],
      [day + 2 * SECONDS_PER_DAY],
      [day + 3 * SECONDS_PER_DAY],
    ]);
    expect(patterns.map((pattern) => pattern.airings.length)).toEqual([2, 2, 1]);
  });
});
