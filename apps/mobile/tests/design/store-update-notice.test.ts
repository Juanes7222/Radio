import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const notice = readFileSync(new URL('../../components/StoreUpdateNotice.tsx', import.meta.url), 'utf8');

describe('store update notice', () => {
  it('offers separate session and day dismissals without interrupting playback', () => {
    expect(notice).not.toMatch(/<Modal|accessibilityRole="checkbox"|TrackPlayer/);
    expect(notice).toMatch(/accessibilityLabel="Cerrar aviso por esta sesión"\s+onPress=\{\(\) => onDismiss\(false\)\}/);
    expect(notice).toMatch(/accessibilityLabel="Ocultar por hoy"[^]*?onPress=\{\(\) => onDismiss\(true\)\}/);
  });

  it('keeps accessible actions and text scaling in the compact layout', () => {
    for (const action of ['target', 'close', 'snooze']) {
      const style = notice.match(new RegExp(action + ': \\{([^}]+)'))?.[1];
      expect(style).toContain('minHeight: 48');
      expect(style).toContain('minWidth: 48');
    }
    expect(notice).toContain('reducedMotion ? undefined');
    expect(notice).toContain("flexWrap: 'wrap'");
    expect(notice).not.toMatch(/numberOfLines|maxFontSizeMultiplier|allowFontScaling/);
    expect(notice).toContain('accessibilityRole="alert"');
  });
});
