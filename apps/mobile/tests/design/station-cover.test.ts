import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('station cover', () => {
  it('uses presenter artwork for live preaching and track artwork for other material', () => {
    expect(read('app/(tabs)/index.tsx')).toMatch(/isPreaching && data\?\.live\?\.is_live \? data.live.art : null/);
    const source = read('components/player/StationCover.tsx');
    expect(source).toMatch(/\[presenterArtworkUri, artworkUri\].find/);
    expect(source).toMatch(/source=\{\{ uri: source \}\}/);
  });

  it('keeps the station image visible on missing or failed artwork', () => {
    const source = read('components/player/StationCover.tsx');
    expect(source).toMatch(/<Image source=\{stationMark\}/);
    expect(source).toMatch(/!failedArtwork.includes\(uri\)/);
    expect(source).toMatch(/onError=\{\(\) => setFailedArtwork/);
  });

  it('fits the artwork inside the vinyl label and removes its fade under reduced motion', () => {
    const source = read('components/player/StationCover.tsx');
    expect(source).toMatch(/width: size, height: size/);
    expect(source).toMatch(/borderRadius: size \/ 2/);
    expect(source).toMatch(/transition=\{reduceMotion \? 0 : \d+\}/);
    expect(source).not.toMatch(/withRepeat|rotate|strokeDasharray/);
  });
});
