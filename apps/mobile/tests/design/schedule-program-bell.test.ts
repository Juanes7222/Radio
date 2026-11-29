import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

describe('schedule program bell', () => {
  it('muestra una campana de suscripción por programa', () => {
    const src = read('app/(tabs)/schedule.tsx');
    expect(src).toMatch(/bellButton/);
    expect(src).toMatch(/notifications-outline|notifications/);
    expect(src).toMatch(/toggleSubscription/);
    expect(src).toMatch(/isSubscribed/);
  });

  it('only offers the bell for future eligible programs and shares the row between views', () => {
    const src = read('app/(tabs)/schedule.tsx');
    expect(src).toMatch(/canRemind=\{program\.start_timestamp > now && availableReminders\.has\(programKey\)\}/);
    expect(src).toMatch(/section\.items\.map\(renderProgram\)/);
    expect(src).toMatch(/upcomingPrograms\.map\(renderProgram\)/);
    expect(src).toMatch(/minWidth: 48,\s*minHeight: 48/);
    expect(src).toMatch(/Recordatorio activado' : 'Recordarme'/);
  });
});
