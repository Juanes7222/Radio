import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('schedule on-air row', () => {
  it('opens today in chronological order and keeps previous slots below the running schedule', () => {
    const src = read('app/(tabs)/schedule.tsx');
    expect(src).toMatch(/useState<ViewMode>\('chronological'\)/);
    expect(src).toMatch(/useState<number \| null>\(null\)/);
    expect(src).toMatch(/upcomingPrograms\.map\(renderProgram\)[\s\S]*?showEarlier && earlierPrograms\.map\(renderProgram\)/);
  });

  it('highlights the current slot in its row and announces that it is on air', () => {
    const src = read('app/(tabs)/schedule.tsx');
    expect(src).toMatch(/Colors\.inkElevated/);
    expect(src).toMatch(/isScheduledNow\(program, now\)/);
    expect(src).toMatch(/isNow && styles\.programRowNow/);
    expect(src).toMatch(/isNow \? 'Al aire' : null/);
    expect(src).not.toMatch(/OnAirCard|ProgramHighlights/);
  });
});
