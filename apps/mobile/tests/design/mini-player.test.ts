import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('mini player', () => {
  it('existe el componente MiniPlayer', () => {
    expect(read('components/player/MiniPlayer.tsx')).toMatch(/MiniPlayer/);
  });

  it('renderiza carátula, título, artista y botón pausa', () => {
    const src = read('components/player/MiniPlayer.tsx');
    expect(src).toMatch(/<Image[\s\S]*?source=\{artworkUri \|\| stationArtwork\}/);
    expect(src).toMatch(/\{song \? title : 'La Voz de la Verdad'\}/);
    expect(src).toMatch(/artist \|\| 'Escuchando en vivo'/);
    expect(src).toMatch(/name=\{isPlaying \? 'pause' : 'play'\}/);
    expect(src).toMatch(/void toggle\(\)/);
  });

  it('stays above the other tabs and gives up its space when the keyboard opens', () => {
    const layout = read('app/(tabs)/_layout.tsx');
    expect(layout).toMatch(/activeRoute !== 'index' && !keyboardVisible && \([\s\S]*?<MiniPlayer[\s\S]*?<BottomTabBar/);
    expect(read('components/player/MiniPlayer.tsx')).toMatch(/useStationPlayer\(\)/);
  });

  it('uses the shared press feedback without enabling an unavailable stream', () => {
    const source = read('components/player/MiniPlayer.tsx');
    expect(source).toMatch(/<PressScale\s+onPress=\{onOpen\}/);
    expect(source).toMatch(/<PressScale\s+style=\{\[styles\.action,[\s\S]*?disabled=\{!streamUrl\}/);
  });
});
