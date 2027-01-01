import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const screen = readFileSync(new URL('../../components/AppFailureScreen.tsx', import.meta.url), 'utf8');
const layout = readFileSync(new URL('../../app/_layout.tsx', import.meta.url), 'utf8');

describe('app failure recovery', () => {
  it('is wired to the root route so it also covers errors in startup providers', () => {
    expect(layout).toContain('export { AppFailureScreen as ErrorBoundary }');
  });

  it('gives both recovery actions a visible role and a 48dp touch target', () => {
    expect(screen).toMatch(/primary:\s*\{\s*minHeight: 48, minWidth: 48/);
    expect(screen).toMatch(/secondary:\s*\{\s*minHeight: 48, minWidth: 48/);
    expect(screen.match(/accessibilityRole="button"/g)).toHaveLength(2);
    expect(screen).toContain('accessibilityLiveRegion="polite"');
  });
});
