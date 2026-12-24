import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('station links', () => {
  it('stacks the media links on narrow screens and when system text grows', () => {
    const screen = read('app/(tabs)/social.tsx');
    const channels = read('components/station/StationChannels.tsx');

    expect(screen).toMatch(/width - insets.left - insets.right < 360 \|\| fontScale > 1.2/);
    expect(screen).toMatch(/twoColumns=\{!compact\}/);
    expect(channels).toMatch(/twoColumns && styles.mediaGrid/);
    expect(channels).not.toMatch(/numberOfLines|allowFontScaling=|maxFontSizeMultiplier=/);
    expect(channels).toMatch(/minHeight: 64/);
    expect(channels).toMatch(/label: 'Spotify'/);
  });

  it('uses the same Facebook link for the profile and an active broadcast', () => {
    const src = read('components/station/StationChannels.tsx');

    expect(src).toMatch(/onOpenLink\(liveUrl \?\? FACEBOOK_URL\)/);
    expect(src).toMatch(/accessibilityLabel=\{liveUrl \? 'Facebook, ver transmisión en vivo'/);
    expect(src.match(/onOpenLink\(liveUrl/g)).toHaveLength(1);
  });

  it('keeps the scroll viewport below the status bar', () => {
    const screen = read('app/(tabs)/social.tsx');

    expect(screen).toMatch(/<View style=\{\[styles.container, \{ paddingTop: insets.top,[^\n]*>\s*<ScrollView/);
  });

  it('gives keyboard focus its own cue without moving the controls', () => {
    const action = read('components/station/StationAction.tsx');

    expect(action).toMatch(/onFocus=\{\(\) => setFocused\(true\)\}/);
    expect(action).toMatch(/onBlur=\{\(\) => setFocused\(false\)\}/);
    expect(action).toMatch(/focused && styles.focused/);
    expect(action).toMatch(/outlineWidth: 2/);
    expect(action).toMatch(/focusedOnLight: \{ outlineColor: Colors.ink/);
  });

  it('keeps the official site, share sheet, feedback and legal documents reachable', () => {
    const screen = read('app/(tabs)/social.tsx');
    const masthead = read('components/station/StationMasthead.tsx');

    expect(screen).toMatch(/onOpenWebsite=\{\(\) => openLink\(WEB_URL\)\}/);
    expect(screen).toMatch(/onShare=\{shareStation\}/);
    expect(screen).toMatch(/Share\.share\(\{ message: `Escucha \$\{STATION_NAME\}:\\n\$\{WEB_URL\}` \}\)/);
    expect(masthead).toMatch(/accessibilityLabel="Compartir la emisora"/);
    expect(masthead).toMatch(/share: \{\s*minHeight: 48,\s*minWidth: 48/);
    expect(screen).toMatch(/router\.push\('\/feedback'\)/);
    expect(screen).toMatch(/Object\.values\(LEGAL_DOCUMENTS\)\.map/);
    expect(screen).toMatch(/openLink\(legalUrl\(document.id\)\)/);
    expect(screen).toMatch(/document.requiredInApp[\s\S]*\$\{document.label\}/);
    expect(screen).toMatch(/router\.push\('\/privacy'\)/);
  });
});
