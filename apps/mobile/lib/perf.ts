/**
 * Monotonic timings and counters shared by DevTools and the optional metrics reporter.
 */

export type StartupStage =
  | 'app_start'
  | 'fonts_loaded'
  | 'trackplayer_ready'
  | 'device_registration_finished'
  | 'maintenance_resolved'
  | 'splash_hidden'
  | 'now_playing_first'
  | 'player_controls_ready';

type StartupMetric = Exclude<StartupStage, 'app_start'>;
export type PlaybackTrigger = 'play' | 'alarm' | 'quality_change' | 'reconnect' | 'remote';
export type PerfOutcome = 'ready' | 'recovered' | 'cancelled' | 'failed' | 'expired';
type PerfMetricName = StartupMetric | 'native_to_player_ready' | 'playback' | 'bible_open' | 'js_long_task';

export interface PerfMetric {
  name: PerfMetricName;
  durationMs: number;
  outcome?: PerfOutcome;
  trigger?: PlaybackTrigger;
}

const MAX_SAMPLES_PER_METRIC = 20;
const MAX_ATTEMPT_MS = 120_000;
const logMeasurements = process.env.EXPO_PUBLIC_LOG_PERFORMANCE === '1';
const sampleCounts = new Map<PerfMetricName, number>();
let reporter: ((metric: PerfMetric) => void) | undefined;

export interface PerfSnapshot {
  marks: Record<StartupStage, number | null>;
  playerRenders: number;
  nowPlayingEvents: number;
}

const marks: Record<StartupStage, number | null> = {
  app_start: null,
  fonts_loaded: null,
  trackplayer_ready: null,
  device_registration_finished: null,
  maintenance_resolved: null,
  splash_hidden: null,
  now_playing_first: null,
  player_controls_ready: null,
};

let playerRenders = 0;
let nowPlayingEvents = 0;

/** Starts the JavaScript baseline when the root layout is evaluated. */
export function initPerf(): void {
  marks.app_start ??= performance.now();
}

/** Records when a startup stage completes. First write wins per stage. */
export function markStartupStage(stage: StartupMetric): void {
  if (marks[stage] !== null) return;
  const end = performance.now();
  marks[stage] = end;
  if (marks.app_start === null) return;
  recordTiming({ name: stage, durationMs: end - marks.app_start }, marks.app_start, end);
  if (stage === 'player_controls_ready') {
    const timing = (performance as Performance & {
      rnStartupTiming?: { startTime?: number | null };
    }).rnStartupTiming;
    const nativeStart = timing?.startTime;
    if (typeof nativeStart === 'number' && nativeStart >= 0 && nativeStart <= marks.app_start) {
      recordTiming({ name: 'native_to_player_ready', durationMs: end - nativeStart }, nativeStart, end);
    }
  }
}

function publishTiming(metric: PerfMetric): void {
  const count = sampleCounts.get(metric.name) ?? 0;
  if (count >= MAX_SAMPLES_PER_METRIC) return;
  sampleCounts.set(metric.name, count + 1);
  if (logMeasurements) console.info('[RadioPerf]', JSON.stringify(metric));
  reporter?.(metric);
}

function recordTiming(metric: PerfMetric, start: number, end: number): void {
  const name = `radio.${metric.name}`;
  performance.measure(name, { start, end });
  performance.clearMeasures(name);
  publishTiming(metric);
}

/** Returns an idempotent completion callback scoped to a single attempt. */
export function startPerfAttempt(
  name: 'playback' | 'bible_open',
  trigger?: PlaybackTrigger,
): (outcome: PerfOutcome) => void {
  const start = performance.now();
  let finished = false;
  return (outcome) => {
    if (finished) return;
    finished = true;
    const end = performance.now();
    const durationMs = end - start;
    recordTiming({
      name,
      durationMs,
      outcome: durationMs > MAX_ATTEMPT_MS ? 'expired' : outcome,
      ...(trigger && { trigger }),
    }, start, end);
  };
}

/** Registers a reporter and observes long tasks on platforms that support them. */
export function setPerfReporter(report: (metric: PerfMetric) => void): void {
  if (reporter) return;
  reporter = report;
  if (typeof PerformanceObserver === 'undefined' ||
    !PerformanceObserver.supportedEntryTypes.includes('longtask')) return;

  const observer = new PerformanceObserver((entries) => {
    for (const entry of entries.getEntries()) {
      publishTiming({ name: 'js_long_task', durationMs: entry.duration });
    }
    if ((sampleCounts.get('js_long_task') ?? 0) >= MAX_SAMPLES_PER_METRIC) observer.disconnect();
  });
  observer.observe({ type: 'longtask' });
}

/** Counts committed renders of the player screen. Cheap enough to call often. */
export function incrementPlayerRenders(): void {
  playerRenders += 1;
}

/**
 * Records a now-playing update. The first event also fills
 * the now_playing_first startup mark.
 */
export function markNowPlayingEvent(): void {
  nowPlayingEvents += 1;
  markStartupStage('now_playing_first');
}

/** Returns a copy of the current counters for DEV display or logging. */
export function getPerfSnapshot(): PerfSnapshot {
  return {
    marks: { ...marks },
    playerRenders,
    nowPlayingEvents,
  };
}

/** Milliseconds elapsed since app_start for a given stage, if measurable. */
export function timeSinceStart(stage: StartupStage): number | null {
  const start = marks.app_start;
  const value = marks[stage];
  if (start === null || value === null) {
    return null;
  }
  return value - start;
}

/** Logs a one-line summary to the console for manual baseline capture. */
export function logPerfSummary(): void {
  const snapshot = getPerfSnapshot();
  const elapsed = (stage: StartupStage): string => {
    const value = timeSinceStart(stage);
    return value === null ? '-' : `${value}ms`;
  };
  console.log(
    `[Perf] splash=${elapsed('splash_hidden')} ` +
      `nowPlaying=${elapsed('now_playing_first')} ` +
      `renders=${snapshot.playerRenders} ` +
      `npEvents=${snapshot.nowPlayingEvents}`,
  );
}
