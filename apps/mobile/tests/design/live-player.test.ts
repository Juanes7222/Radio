import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('live player layout', () => {
  it('keeps program previews on the schedule screen', () => {
    const live = read('app/(tabs)/index.tsx');
    const schedule = read('app/(tabs)/schedule.tsx');

    expect(live).not.toMatch(/ProgramHighlights|NextUpCard|playing_next/);
    expect(schedule).toMatch(/<ProgramHighlights/);
  });

  it('lets the track details and playback controls scroll together', () => {
    const live = read('app/(tabs)/index.tsx');

    expect(live).toMatch(/<ScrollView style=\{styles\.scrollContainer\}[\s\S]*<NowPlayingInfo[\s\S]*<PlayerControls[\s\S]*<\/ScrollView>/);
  });

  it('reserves the full ring footprint above the track title', () => {
    const dial = read('components/player/DialVivo.tsx');

    expect(dial).toMatch(/return \(\s*<View style=\{\{ width: ringSize, height: ringSize/);
  });
});
