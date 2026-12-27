import { describe, expect, it } from 'vitest';
import { scheduleLanes } from '../../src/lib/studioSchedule';

const slot = (start: number, end: number) => ({ start_timestamp: start, end_timestamp: end });

describe('schedule lanes', () => {
  it('shares width within a group and restores it when the next slot starts', () => {
    const items = [slot(10, 30), slot(0, 20), slot(20, 25), slot(30, 40)];
    expect(scheduleLanes(items).map(({ lane, lanes }) => [lane, lanes])).toEqual([
      [0, 2], [1, 2], [0, 2], [0, 1],
    ]);
    expect(items[0].start_timestamp).toBe(10);
  });

  it('keeps concurrent starts separate, including a block spanning midnight', () => {
    const result = scheduleLanes([slot(-30, 30), slot(0, 20), slot(0, 5)]);
    expect(result.map(({ lane, lanes }) => [lane, lanes])).toEqual([[0, 3], [1, 3], [2, 3]]);
    expect(scheduleLanes([])).toEqual([]);
  });
});
