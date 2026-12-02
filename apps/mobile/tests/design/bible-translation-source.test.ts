import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('bible translation source', () => {
  it('lets the server pick the translation instead of an alphabetical first row', () => {
    const hook = read('hooks/useBible.ts');

    expect(hook).not.toMatch(/RVR1960|RVG2004/);
    expect(hook).toMatch(/\/translations/);
    expect(hook).toMatch(/data\.find\(\(item\) => item\.isDefault === true\);/);
    expect(hook).toMatch(/TRANSLATIONS_CACHE_TTL_MS/);
  });

  it('shows the translation the server actually served for the chapter', () => {
    const panel = read('components/bible/BiblePanel.tsx');

    expect(panel).toMatch(/chapterData\?\.translation\?\.abbreviation/);
    expect(panel).not.toMatch(/\{currentTranslation\}/);
  });

  it('refreshes the station version when the reader opens and falls back to the saved list after a request failure', () => {
    const hook = read('hooks/useBible.ts');
    const panel = read('components/bible/BiblePanel.tsx');

    expect(panel).toContain('useBible(isOpen)');
    expect(hook).toMatch(/fetch\([^\n]*\/translations[\s\S]*?headers: \{ 'Cache-Control': 'no-cache' \}/);
    expect(hook).toMatch(/catch \{\s*if \(controller.signal.aborted\) return;\s*const cached = await getCachedData<BibleTranslation\[\]>\('translations'/);
    expect(hook).toMatch(/loadTranslations\(\);[\s\S]*?\}, \[isOpen\]\);/);
  });

  it('does not hardcode a translation in the daily verse', () => {
    const hook = read('hooks/useDailyVerse.ts');
    expect(hook).not.toMatch(/translation=/);
    expect(hook).toContain("headers: { 'Cache-Control': 'no-cache' }");
  });
});
