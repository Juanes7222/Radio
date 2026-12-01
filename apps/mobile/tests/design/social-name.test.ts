import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('social / estación name', () => {
  it('names the tab Estación and identifies the station in the screen header', () => {
    expect(read('app/(tabs)/_layout.tsx')).toMatch(/title: 'Estación'/);
    expect(read('app/(tabs)/social.tsx')).toMatch(/<StationMasthead\b/);
    const masthead = read('components/station/StationMasthead.tsx');
    expect(masthead).toMatch(/const STATION_NAME = 'La Voz de la Verdad'/);
    expect(masthead).toMatch(/<Text accessibilityRole="header"[^>]*>\s*\{STATION_NAME\}/);
  });

  it('leaves the masthead text in place and skips the artwork fade with reduced motion', () => {
    const masthead = read('components/station/StationMasthead.tsx');

    expect(masthead).toMatch(/const reduceMotion = useReducedMotion\(\)/);
    expect(masthead).toMatch(/entering=\{reduceMotion \? undefined : LOGO_ENTRANCE\}/);
    expect(masthead).not.toMatch(/numberOfLines|allowFontScaling=|maxFontSizeMultiplier=/);
  });

  it('features the microphone from the station’s logo', () => {
    const masthead = read('components/station/StationMasthead.tsx');

    expect(masthead).toContain('@assets/img/LOGO_UNICO_SINFONDO.png');
    expect(masthead).toMatch(/<Image source=\{stationMicrophone\}/);
  });
});
