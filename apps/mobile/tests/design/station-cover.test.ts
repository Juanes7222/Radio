import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('station cover', () => {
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

  it('parks the waveform when the player screen loses focus', () => {
    expect(read('components/player/DialVivo.tsx')).toMatch(/<StationCover[\s\S]*?visualizerState=\{isFocused \? visualizerState : 'inactive'\}/);
  });
});
