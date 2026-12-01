import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { StationBrandColors } from '../../constants/theme';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('social icon tone', () => {
  it('keeps platform-specific colors on the brand icons over app surfaces', () => {
    const src = read('components/station/StationChannels.tsx');
    const brands = Object.keys(StationBrandColors);

    expect(new Set(Object.values(StationBrandColors)).size).toBe(brands.length);
    for (const brand of brands) {
      expect(src).toContain(`color={StationBrandColors.${brand}}`);
    }
    expect(src).not.toMatch(/backgroundColor: StationBrandColors/);
  });
});
