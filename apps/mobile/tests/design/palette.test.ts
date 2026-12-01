import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Colors, StationBrandColors } from '../../constants/theme';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

function channel(hex: string, index: number): number {
  const value = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('mobile palette', () => {
  it('keeps the night-blue family and earns the accent split', () => {
    expect(Colors.ink).toBe('#020817');
    expect(Colors.inkElevated).toBe('#101827');
    expect(Colors.backgroundElevated).toBe(Colors.inkElevated);
    expect(Colors.signal).toBe('#8D86F4');
    expect(Colors.signalFill).toBe('#7C74F0');
    expect(Colors.tally).toBe('#E44456');
  });

  it('keeps AA contrast for the text that sits on each surface', () => {
    expect(contrast(Colors.textOnSignal, Colors.signalFill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.text, Colors.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.textMuted, Colors.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.textFaint, Colors.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.textAltFaint, Colors.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.dangerText, Colors.inkElevated)).toBeGreaterThanOrEqual(4.5);

    for (const color of [Colors.text, Colors.textMuted, Colors.signalLight]) {
      expect(contrast(color, Colors.inkElevated)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the secondary text blue-grey instead of slate', () => {
    expect(Colors.text).toBe('#F1F4FA');
    expect(Colors.textMuted).toBe('#97A6C0');
    expect(Colors.textFaint).toBe('#7C8AA6');
    expect(Colors.textAltFaint).toBe('#6E7C96');

    for (const token of [Colors.textMuted, Colors.textFaint, Colors.textAltFaint]) {
      expect(channel(token, 2)).toBeGreaterThan(channel(token, 0));
    }
  });

  it('keeps the player metadata and live badge at AA contrast', () => {
    expect(contrast(Colors.text, Colors.artworkHighlight)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.textMuted, Colors.artworkHighlight)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.signalLight, Colors.inkSoft)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps schedule text, timecodes and focus legible on both elevated surfaces', () => {
    for (const surface of [Colors.inkElevated, Colors.inkSoft]) {
      for (const color of [Colors.text, Colors.textSoft, Colors.textMuted, Colors.signalLight]) {
        expect(contrast(color, surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('keeps station text and social icons legible on their actual surfaces', () => {
    expect(contrast(Colors.textSoft, Colors.inkSoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.textOnSignal, Colors.signalLight)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.textMuted, Colors.artworkHighlight)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.dangerText, Colors.artworkHighlight)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(StationBrandColors.facebook, Colors.artworkHighlight)).toBeGreaterThanOrEqual(3);
    expect(contrast(StationBrandColors.youtube, Colors.inkElevated)).toBeGreaterThanOrEqual(3);
    expect(contrast(StationBrandColors.spotify, Colors.inkElevated)).toBeGreaterThanOrEqual(3);
    expect(contrast(StationBrandColors.instagram, Colors.ink)).toBeGreaterThanOrEqual(3);
  });

  it('keeps the waveform accents legible on the brightest vinyl label surface', () => {
    expect(contrast(Colors.signal, Colors.artworkHighlight)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(Colors.signalLight, Colors.artworkHighlight)).toBeGreaterThanOrEqual(6);
  });

  it('has no leftover literals from the previous palette', () => {
    const files = [
      'app/(tabs)/_layout.tsx',
      'app/(tabs)/index.tsx',
      'components/bible/BiblePanel.tsx',
    ];
    for (const file of files) {
      expect(read(file)).not.toMatch(/rgba\(8,\s*10,\s*30/);
    }
  });

  it('keeps the alarm wheel mask and glow on the sheet surface', () => {
    expect(Colors.inkElevatedFade).toBe('rgba(16,24,39,0)');
    expect(read('components/alarm/TimeWheelPicker.tsx')).not.toMatch(/#12121f/i);
    expect(read('components/AlarmModal.tsx')).not.toMatch(/rgba\(245,\s*158,\s*11/);
  });

  it('reserves the on-air red for the on-air state', () => {
    const controls = read('components/PlayerControls.tsx');

    expect(controls).not.toMatch(/isFavorite \? Colors\.tally/);
    expect(controls).toMatch(/isFavorite \? Colors\.success/);
  });
});
