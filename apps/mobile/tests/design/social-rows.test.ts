import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('station links', () => {
  it('stacks full-width rows and lets the name expand between the icons', () => {
    const src = read('app/(tabs)/social.tsx');
    expect(src).toMatch(/<View style=\{styles.linkList\}>\s*\{socialLinks.map[\s\S]*?style=\{styles.linkCard\}/);
    expect(src).not.toMatch(/width: '50%'|numberOfLines/);
    expect(src).toMatch(/linkCard: \{[\s\S]*?flexDirection: 'row'[\s\S]*?minHeight: 56/);
    expect(src).toMatch(/linkTextGroup: \{ flex: 1/);
    expect(src).toMatch(/label: 'Spotify'/);
  });
});
