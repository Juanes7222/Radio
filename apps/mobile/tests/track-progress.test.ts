import { describe, expect, it } from 'vitest';
import { getTrackProgress } from '../lib/trackProgress';

const startedAt = 1_795_900_000;

describe('station track progress', () => {
  it('updates from the broadcast start time as time passes', () => {
    expect(getTrackProgress(startedAt, 240, startedAt)).toBe(0);
    expect(getTrackProgress(startedAt, 240, startedAt + 60)).toBe(0.25);
    expect(getTrackProgress(startedAt, 240, startedAt + 61)).toBeGreaterThan(0.25);
  });

  it('ignores future, expired, or unusable track timing', () => {
    expect(getTrackProgress(startedAt, 240, startedAt - 1)).toBeNull();
    expect(getTrackProgress(startedAt, 240, startedAt + 240)).toBeNull();
    expect(getTrackProgress(0, 240, startedAt + 60)).toBeNull();
    expect(getTrackProgress(startedAt, 0, startedAt + 60)).toBeNull();
    expect(getTrackProgress(startedAt, Infinity, startedAt + 60)).toBeNull();
  });
});
