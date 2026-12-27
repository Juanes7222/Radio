import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('reduced motion', () => {
  it('lets reanimated honour the system setting for every animation', () => {
    const layout = read('app/_layout.tsx');

    expect(layout).toMatch(/ReducedMotionConfig/);
    expect(layout).toMatch(/ReduceMotion\.System/);
  });

  it('keeps one source for the preference', () => {
    for (const file of [
      'components/player/DialVivo.tsx',
      'components/player/StationCover.tsx',
      'components/player/AudioVisualizer.tsx',
      'components/PlayerControls.tsx',
      'app/(tabs)/_layout.tsx',
    ]) {
      expect(read(file)).toMatch(/useReducedMotion/);
      expect(read(file)).not.toMatch(/isReduceMotionEnabled/);
    }
  });

  it('stops the vinyl and live backlight pulse when paused, off screen or using reduced motion', () => {
    const dial = read('components/player/DialVivo.tsx');
    expect(dial).toMatch(/useFocusEffect\(useCallback\(\(\) => \{\s*if \(!isSignalActive \|\| reduceMotion \|\| isCovered\) return/);
    expect(dial).toMatch(/return \(\) => \{\s*cancelAnimation\(cycle\)/);
  });

  it('suspends the dial underneath a player sheet', () => {
    const live = read('app/(tabs)/index.tsx');
    const dial = read('components/player/DialVivo.tsx');

    expect(live).toMatch(/isDialCovered = showBible \|\| showAlarmMenu \|\| showOptions \|\| showSleepMenu/);
    expect(live).toMatch(/<DialVivo[^>]*isCovered=\{isDialCovered\}/);
    expect(dial).toMatch(/if \(isCovered \|\| !playedAt/);
  });

  it('pauses the tuning sweep when the app is backgrounded or the dial unmounts', () => {
    const sweep = read('components/player/TuningSweep.tsx');
    expect(sweep).toMatch(/if \(!animate\) return/);
    expect(sweep).toMatch(/if \(state !== 'active'\) \{\s*cancelAnimation\(turn\)/);
    expect(sweep).toMatch(/return \(\) => \{\s*cancelAnimation\(turn\)\s*;\s*subscription\.remove/);
  });

  it('wakes the live moment up instead of showing a static circle', () => {
    expect(read('components/FacebookLivePlayer.tsx')).toMatch(/withRepeat/);
  });

  it('only drifts during foreground playback and gives each reduced-motion state a fixed waveform', () => {
    const visualizer = read('components/player/AudioVisualizer.tsx');
    expect(visualizer).toMatch(/canAnimate = appState === 'active' && !reduceMotion/);
    expect(visualizer).toMatch(/if \(canAnimate && isPlaying\) \{[\s\S]*?withRepeat[\s\S]*?else \{\s*cancelAnimation\(phase\)/);
    expect(visualizer).toMatch(/waveAmplitude = reduceMotion \? targetAmplitude : amplitude\.value/);
    expect(visualizer).toMatch(/waveformPath\(waveAmplitude, reduceMotion \? 0 : phase\.value\)/);
  });

  it('keeps the track announcement outside the animated content', () => {
    const source = read('components/player/NowPlayingInfo.tsx');

    expect(source).toMatch(/accessibilityLiveRegion="polite"\s*>\s*<Animated\.View/);
    expect(source).toContain('key={JSON.stringify([title, artist])}');
    expect(source).toContain('entering={reduceMotion ? undefined : trackEntrance}');
  });
});
