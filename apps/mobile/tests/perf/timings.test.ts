import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  performance.clearMeasures();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('mobile performance timings', () => {
  it('reports each startup stage once on the monotonic clock', async () => {
    const time = vi.spyOn(performance, 'now').mockReturnValue(100);
    const perf = await import('../../lib/perf');
    const report = vi.fn();
    perf.setPerfReporter(report);
    perf.initPerf();
    time.mockReturnValue(140);
    perf.initPerf();
    perf.markStartupStage('maintenance_resolved');
    time.mockReturnValue(160);
    perf.markStartupStage('maintenance_resolved');

    expect(perf.timeSinceStart('maintenance_resolved')).toBe(40);
    expect(report).toHaveBeenCalledExactlyOnceWith({
      name: 'maintenance_resolved',
      durationMs: 40,
    });
    expect(performance.getEntriesByName('radio.maintenance_resolved')).toHaveLength(0);
  });

  it('keeps overlapping attempts independent and publishes only their first outcome', async () => {
    const time = vi.spyOn(performance, 'now').mockReturnValue(100);
    const { setPerfReporter, startPerfAttempt } = await import('../../lib/perf');
    const report = vi.fn();
    setPerfReporter(report);
    const first = startPerfAttempt('playback', 'play');
    time.mockReturnValue(140);
    const second = startPerfAttempt('playback', 'quality_change');
    first('cancelled');
    time.mockReturnValue(210);
    first('ready');
    second('recovered');

    expect(report.mock.calls).toEqual([
      [{ name: 'playback', durationMs: 40, outcome: 'cancelled', trigger: 'play' }],
      [{ name: 'playback', durationMs: 70, outcome: 'recovered', trigger: 'quality_change' }],
    ]);
  });

  it('flags expired attempts and caps reporting in long sessions', async () => {
    const time = vi.spyOn(performance, 'now').mockReturnValue(0);
    const { setPerfReporter, startPerfAttempt } = await import('../../lib/perf');
    const report = vi.fn();
    setPerfReporter(report);
    const finish = startPerfAttempt('bible_open');
    time.mockReturnValue(121_000);
    finish('ready');
    for (let count = 0; count < 25; count++) startPerfAttempt('bible_open')('cancelled');

    expect(report).toHaveBeenNthCalledWith(1, {
      name: 'bible_open',
      durationMs: 121_000,
      outcome: 'expired',
    });
    expect(report).toHaveBeenCalledTimes(20);
  });
});
