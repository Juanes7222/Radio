import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('daily verse presentation', () => {
  const source = read('app/(tabs)/prayer.tsx');

  it('keeps the writing and history actions above the verse', () => {
    expect(source).toMatch(/\/prayer\/compose[\s\S]*\/prayer-history[\s\S]*\{verse\.text\}/);
  });

  it('uses serif without clamping the verse and distinguishes its reference', () => {
    expect(source).toMatch(/verseText: \{ \.\.\.Typography\.message/);
    expect(source).toMatch(/<Text style=\{styles\.verseText\}>\{verse\.text\}<\/Text>/);
    expect(source).toMatch(/\{verse\.reference\} · \$\{version\}/);
  });

  it('shares the verse with its translation and opens the chapter already served', () => {
    expect(source).toMatch(/Share\.share\(\{ message \}\)/);
    expect(source).toMatch(/verse\?\.passage\.translation\.abbreviation/);
    expect(source).toMatch(/verse\.passage\.verses\.map/);
    expect(source).toMatch(/number === verse\.number && styles\.highlighted/);
  });
});
