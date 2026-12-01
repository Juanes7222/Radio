import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('prayer composer', () => {
  const source = read('app/prayer/compose.tsx');

  it('lets the listener send without a name and keeps the required API field valid', () => {
    expect(source).toMatch(/accessibilityLabel="Tu nombre, opcional"/);
    expect(source).toMatch(/name: name\.trim\(\) \|\| PRAYER_NAME_FALLBACK/);
    expect(source).not.toMatch(/errors?\.name|Ingresa tu nombre/);
  });

  it('validates after submission, focuses incomplete text and announces the error', () => {
    expect(source).toMatch(/!attempted \|\| trimmedRequest\.length >= 10/);
    expect(source).toMatch(/if \(invalidRequest\) requestRef\.current\?\.focus\(\)/);
    expect(source).toMatch(/AccessibilityInfo\.announceForAccessibility/);
    expect(source).toMatch(/'aria-invalid': Boolean\(requestError\)/);
    expect(source).toMatch(/keyboardShouldPersistTaps="handled"/);
  });

  it('requires unchecked consent and guards unsent text and in-flight submissions', () => {
    expect(source).toMatch(/\[consent, setConsent\] = useState\(false\)/);
    expect(source).toMatch(/if \(invalidRequest \|\| !consent\)/);
    expect(source).toMatch(/accessibilityRole="checkbox"/);
    expect(source).toMatch(/legalUrl\('data-treatment'\)/);
    expect(source).toMatch(/usePreventRemove\(!ready \|\| sending \|\| hasDraft/);
    expect(source).toMatch(/if \(!ready \|\| pending\.current\) return/);
    expect(read('lib/prayerDraft.ts')).not.toMatch(/AsyncStorage\.setItem/);
  });
});
