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

  it('reserves the live indicator for confirmed broadcasts independently of device playback', () => {
    const live = read('app/(tabs)/index.tsx');
    expect(live).toMatch(/const isLiveBroadcast = !error && data\?\.live\?\.is_live === true/);
    expect(live).toMatch(/<LiveBadge isLive=\{isLiveBroadcast\} isPreaching=\{isPreaching\}/);
    expect(read('components/LiveBadge.tsx')).toMatch(/\{isLive && \([\s\S]*?>En vivo<\/Text>/);
  });

  it('keeps playback and station availability feedback independent of the broadcast indicator', () => {
    const live = read('app/(tabs)/index.tsx');
    expect(live).toMatch(/isBuffering \? 'Conectando…'/);
    expect(live).toMatch(/<PlayerControls[\s\S]*?!liveUrl && !hasPlaybackAlert && playbackLabel/);
    expect(live).toMatch(/Cargando la emisión…/);
  });

  it('shows the same tuning indicator for initial load, buffering and reconnection', () => {
    const live = read('app/(tabs)/index.tsx');
    expect(live).toMatch(/isConnecting = isBuffering \|\| reconnectAttempt > 0/);
    expect(live).toMatch(/visualizerState = isConnecting \? 'connecting'/);
    expect(live).toMatch(/visualizerState=\{isLoadingEmission \? 'connecting' : visualizerState\}/);
    expect(live).toMatch(/hasPlaybackAlert \? 'inactive'\s*: isPlaying \? 'playing'\s*: streamUrl \? 'paused' : 'inactive'/);
    expect(live).toMatch(/showBufferingArc=\{!showDial\}/);
    expect(read('components/PlayerControls.tsx')).toMatch(/isBuffering && showBufferingArc && <BufferingArc/);
    const dial = read('components/player/DialVivo.tsx');
    expect(dial).toMatch(/isTuning = visualizerState === 'connecting'/);
    expect(dial).toMatch(/const isVisible = isFocused && !isCovered/);
    expect(dial).toMatch(/isTuning && <TuningSweep size=\{size\} animate=\{isVisible && !reduceMotion\}/);
  });

  it('lets the track details and playback controls scroll together', () => {
    const live = read('app/(tabs)/index.tsx');

    expect(live).toMatch(/<ScrollView\s+style=\{styles\.scrollContainer\}[\s\S]*<NowPlayingInfo[\s\S]*<PlayerControls[\s\S]*<\/ScrollView>/);
  });

  it('keeps one dial at the same size and position while loading and after the emission is ready', () => {
    const live = read('app/(tabs)/index.tsx');

    expect(live.match(/<DialVivo\b/g)).toHaveLength(1);
    expect(live).toMatch(/<DialVivo[^>]*size=\{vinylSize\}/);
    expect(live).toMatch(/const dialTopMargin = [^;]*availableHeight - reservedHeight - vinylSize/);
    expect(live).toMatch(/paddingTop: sectionPadding \+ \(facebookLiveUrl \? 0 : dialTopMargin\)/);
    expect(live.match(/centerSection: \{[^}]*\}/)?.[0]).not.toContain('justifyContent');
  });

  it('shrinks the vinyl using the available height and the system text scale', () => {
    const live = read('app/(tabs)/index.tsx');
    expect(live).toMatch(/height - insets.top - tabBarHeight/);
    expect(live).toMatch(/const reservedHeight = [^;]*\* fontScale/);
    expect(live).toMatch(/usableWidth \* 0\.75/);
    expect(live).toMatch(/Math.max\(1\d{2}, availableHeight - reservedHeight\)/);
    expect(read('components/player/NowPlayingInfo.tsx')).toMatch(/textAlign: 'center'/);
  });

  it('exposes one accessible progress indicator when song timing is known', () => {
    const dial = read('components/player/DialVivo.tsx');
    expect(dial).toMatch(/accessibilityRole=\{progress === null \? undefined : 'progressbar'\}/);
    expect(dial).toMatch(/accessibilityValue=\{progress === null \? undefined : \{ min: 0, max: 100, now:/);
    expect(dial).toMatch(/strokeDasharray=\{\[progress \* circumference, circumference\]\}/);
  });

  it('uses the backlight for live broadcasts without side arcs and keeps it visible when paused', () => {
    const dial = read('components/player/DialVivo.tsx');
    expect(dial).toMatch(/\{!isLive && !isTuning && \(\s*<VinylProgress/);
    expect(dial).toMatch(/<Animated\.View[^>]*broadcastStyle[^>]*>\s*<DialLighting\b[^>]*\/>\s*<\/Animated\.View>/);
    expect(dial).not.toMatch(/BROADCAST_WAVES|<Path\b/);
    expect(dial).toMatch(/opacity: isLive && isSignalActive && !reduceMotion \? [^:]+ : 1/);
  });

  it('keeps the side actions at 48dp without filled circles', () => {
    const controls = read('components/PlayerControls.tsx');
    expect(controls).toMatch(/sideSize: clamp\(scale\(48\), 48, \d+\)/);
    const sideButton = controls.match(/sideButton: \{([\s\S]*?)\}/)?.[1];
    expect(sideButton).toMatch(/width: metrics.sideSize/);
    expect(sideButton).not.toMatch(/backgroundColor|borderWidth/);
  });
});
