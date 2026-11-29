import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('live player layout', () => {
  it('keeps the live screen focused on the current emission', () => {
    const live = read('app/(tabs)/index.tsx');
    expect(live).not.toMatch(/nextProgram|listenersCount|scheduleCache|trackElapsed|trackDuration|playing_next/);
  });

  it('communicates that the station is live independently of the device playback', () => {
    const live = read('app/(tabs)/index.tsx');
    expect(live).toMatch(/stationIsOnAir && <LiveBadge/);
    expect(live).toMatch(/isBuffering \? 'Conectando…'/);
    expect(live).toMatch(/<PlayerControls[\s\S]*?!liveUrl && !hasPlaybackAlert && playbackLabel/);
    expect(live).toMatch(/Cargando la emisión…/);
  });

  it('lets the track details and playback controls scroll together', () => {
    const live = read('app/(tabs)/index.tsx');

    expect(live).toMatch(/<ScrollView\s+style=\{styles\.scrollContainer\}[\s\S]*<NowPlayingInfo[\s\S]*<PlayerControls[\s\S]*<\/ScrollView>/);
  });

  it('shrinks the vinyl before the text and keeps the group centered', () => {
    const live = read('app/(tabs)/index.tsx');
    expect(live).toMatch(/height - insets.top - tabBarHeight/);
    expect(live).toMatch(/setViewportHeight\(Math.floor\(event.nativeEvent.layout.height\)\)/);
    expect(live).toMatch(/availableHeight - reservedHeight/);
    expect(live).toMatch(/setTrackDetailsHeight\(Math.ceil\(event.nativeEvent.layout.height\)\)/);
    expect(live).toMatch(/setControlsHeight\(Math.ceil\(event.nativeEvent.layout.height\)\)/);
    expect(read('components/player/NowPlayingInfo.tsx')).toMatch(/textAlign: 'center'/);
  });

  it('exposes one accessible progress indicator when song timing is known', () => {
    const dial = read('components/player/DialVivo.tsx');
    expect(dial).toMatch(/accessibilityRole=\{progress === null \? undefined : 'progressbar'\}/);
    expect(dial).toMatch(/accessibilityValue=\{progress === null \? undefined : \{ min: 0, max: 100, now:/);
    expect(dial).toMatch(/strokeDasharray=\{\[progress \* circumference, circumference\]\}/);
  });

  it('keeps the side actions at 48dp without filled circles', () => {
    const controls = read('components/PlayerControls.tsx');
    expect(controls).toMatch(/sideSize: clamp\(scale\(48\), 48, \d+\)/);
    const sideButton = controls.match(/sideButton: \{([\s\S]*?)\}/)?.[1];
    expect(sideButton).toMatch(/width: metrics.sideSize/);
    expect(sideButton).not.toMatch(/backgroundColor|borderWidth/);
  });
});
