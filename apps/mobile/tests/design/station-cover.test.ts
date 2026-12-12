import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('station cover', () => {
  it('wires the same show-artwork preference to both players and the listening options', () => {
    const player = read('hooks/useStationPlayer.tsx');
    expect(player).toMatch(/const artworkUri = showArtwork \? song\?\.art \|\| null : null/);
    expect(player).toMatch(/const presenterArtwork = showArtwork \? stationData\?\.live\?\.art \|\| null : null/);
    expect(read('components/player/MiniPlayer.tsx')).toMatch(/source=\{artworkUri \|\| stationArtwork\}/);

    const screen = read('app/(tabs)/index.tsx');
    expect(screen).toMatch(/<DialVivo\s+artworkUri=\{artworkUri\}/);
    expect(screen).toMatch(/<ListeningOptionsSheet[\s\S]*?showArtwork=\{showArtwork\}\s+onChangeShowArtwork=\{setShowArtwork\}/);

    const sheet = read('components/player/ListeningOptionsSheet.tsx');
    expect(sheet).toMatch(/<Switch[^>]*accessibilityLabel=\{ARTWORK_LABEL\}[^>]*value=\{showArtwork === true\}[^>]*disabled=\{showArtwork === null\}[^>]*onValueChange=\{onChangeShowArtwork\}/);
    expect(sheet).toMatch(/artworkSwitch: \{\s*minWidth: 48,\s*minHeight: 48,/);
    expect(sheet).toMatch(/trackColor=\{\{ false: Colors.border, true: Colors.signalFill \}\}/);
    expect(sheet).toMatch(/thumbColor=\{showArtwork \? Colors.text : Colors.textMuted\}/);
  });

  it('prefers presenter artwork for confirmed live audio and falls back to track artwork', () => {
    expect(read('app/(tabs)/index.tsx')).toMatch(/isLiveBroadcast \? data.live.art : null/);
    const source = read('components/player/StationCover.tsx');
    expect(source).toMatch(/\[presenterArtworkUri, artworkUri\].find/);
    expect(source).toMatch(/source=\{\{ uri: source \}\}/);
  });

  it('keeps the audio waveform visible on missing or failed artwork', () => {
    const source = read('components/player/StationCover.tsx');
    expect(source).toMatch(/<AudioVisualizer size=\{size\} state=\{source \? 'inactive' : visualizerState\} \/>[\s\S]*\{source && \(/);
    expect(source).toMatch(/!failedArtwork.includes\(uri\)/);
    expect(source).toMatch(/onError=\{\(\) => setFailedArtwork/);
  });

  it('fits the artwork inside the vinyl label and removes its fade under reduced motion', () => {
    const source = read('components/player/StationCover.tsx');
    expect(source).toMatch(/width: size, height: size/);
    expect(source).toMatch(/borderRadius: size \/ 2/);
    expect(source).toMatch(/transition=\{reduceMotion \? 0 : \d+\}/);
    expect(source).not.toMatch(/useAnimatedStyle|withRepeat|strokeDasharray/);
    expect(read('components/player/DialVivo.tsx')).toMatch(/<\/Animated.View>\s*<View[^>]*>\s*<StationCover/);
  });

  it('parks the waveform when the player screen loses focus or is covered', () => {
    const dial = read('components/player/DialVivo.tsx');

    expect(dial).toMatch(/const isVisible = isFocused && !isCovered/);
    expect(dial).toMatch(/<StationCover[\s\S]*?visualizerState=\{isVisible \? visualizerState : 'inactive'\}/);
  });
});
