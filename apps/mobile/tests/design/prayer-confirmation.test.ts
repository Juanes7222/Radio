import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('prayer confirmation', () => {
  it('renders a dedicated receipt and signals success only after an accepted submission', () => {
    const form = read('app/prayer/compose.tsx');
    expect(form).toMatch(/if \(!response\.ok\) \{[\s\S]+?return;\s*\}[\s\S]+?setSent\(true\);\s*success\(\)/);
    expect(form).toMatch(/sent \? \(\s*<PrayerReceipt/);
  });

  it('offers prayer and history navigation and honors reduced motion', () => {
    const receipt = read('components/prayer/PrayerReceipt.tsx');
    expect(receipt).toMatch(/onPress=\{onHistory\}/);
    expect(receipt).toMatch(/onPress=\{onBack\}/);
    expect(receipt).toMatch(/reduceMotion \? undefined : FadeIn/);
    expect(receipt).not.toMatch(/estamos orando|estaremos orando|el equipo (ya )?leyó/i);
  });
});
