import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('service status screens', () => {
  it('keeps long administrator copy scrollable and text scaling enabled', () => {
    const screen = read('components/MaintenanceScreen.tsx');
    expect(screen).toContain('<ScrollView');
    expect(screen).toContain('useSafeAreaInsets()');
    expect(screen).toContain('status.title');
    expect(screen).toContain('status.message');
    expect(screen).toContain('status.footerNote');
    expect(screen).not.toMatch(/numberOfLines|allowFontScaling|maxFontSizeMultiplier/);
  });

  it('uses a static dial in reduced motion and preserves 48dp touch targets', () => {
    const screen = read('components/MaintenanceScreen.tsx');
    expect(screen).toContain('reducedMotion ? undefined');
    expect(screen).toMatch(/link: \{ minWidth: 48, minHeight: 48/);
    expect(read('components/ServiceNotice.tsx')).toMatch(/action: \{ minHeight: 48, minWidth: 48/);
  });
});
