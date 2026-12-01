import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('program subscriptions context', () => {
  it('mounts the bottom sheet portal host inside the subscriptions provider', () => {
    const layout = read('app/_layout.tsx');

    const subscriptionsProvider = layout.indexOf('<ProgramSubscriptionsProvider>');
    const sheetProvider = layout.indexOf('<BottomSheetModalProvider>');

    expect(subscriptionsProvider).toBeGreaterThan(-1);
    // Modal children render in the portal host, so the host must be nested in
    // every provider the sheets read. NotificationsOptions reads subscriptions.
    expect(sheetProvider).toBeGreaterThan(subscriptionsProvider);
  });
});
