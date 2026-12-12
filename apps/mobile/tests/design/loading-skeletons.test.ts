import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('loading states', () => {
  it('exposes the initial emission load as indeterminate progress', () => {
    const player = read('app/(tabs)/index.tsx');
    const dial = player.match(/<View\s+accessible=\{isLoadingEmission\}[\s\S]*?<\/View>/)?.[0] ?? '';

    expect(player).toMatch(/isLoadingEmission = isLoading && !data && !offline/);
    expect(dial).toMatch(/accessibilityRole=\{isLoadingEmission \? 'progressbar' : undefined\}/);
    expect(dial).toMatch(/accessibilityLabel=\{isLoadingEmission \? EMISSION_LOADING_LABEL : undefined\}/);
    expect(dial).toMatch(/accessibilityState=\{isLoadingEmission \? \{ busy: true \} : undefined\}/);
    expect(dial).not.toMatch(/accessibilityValue=|<Text\b|ShimmerBox/);
  });
  it('paints a skeleton while the catalogue loads', () => {
    const request = read('app/(tabs)/request.tsx');
    const initialLoad = request.match(/ListEmptyComponent=\{\s*isInitialLoading \? \([\s\S]*?\) : !normalizedQuery/)?.[0] ?? '';

    expect(initialLoad).toMatch(/ShimmerBox/);
  });

  it('paints skeletons for the rows of the schedule', () => {
    expect(read('app/(tabs)/schedule.tsx')).toMatch(/ShimmerBox/);
  });
});
