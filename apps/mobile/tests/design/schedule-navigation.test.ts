import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file: string) => readFileSync(join(appRoot, file), 'utf8');

const screen = read('app/(tabs)/schedule.tsx');
const agenda = read('components/schedule/ScheduleAgenda.tsx');
const catalog = read('components/schedule/ScheduleCatalog.tsx');
const detail = read('components/schedule/ScheduleDetails.tsx');
const ui = read('components/schedule/GuideUI.tsx');

describe('schedule navigation', () => {
  it('opens the agenda and exposes both views and selected days without horizontal scrolling', () => {
    expect(screen).toMatch(/useState<ViewMode>\('agenda'\)/);
    expect(screen).toMatch(/role="tab"[\s\S]*?state=\{\{ selected \}\}/);
    expect(agenda).toMatch(/role="tab"[\s\S]*?state=\{\{ selected \}\}/);
    expect(agenda).toMatch(/flexWrap: 'wrap'/);
    expect(agenda).not.toMatch(/horizontal=|numberOfLines=/);
    expect(ui).toMatch(/minWidth: 48, minHeight: 48/);
  });

  it('keeps earlier airings accessible and never claims the timetable confirms a live broadcast', () => {
    expect(agenda).toMatch(/onPress=\{onEarlier\} state=\{\{ expanded: showEarlier \}\}/);
    expect(agenda).toMatch(/Previsto ahora/);
    expect(agenda).toMatch(/isToday && !stale/);
    expect(agenda).not.toMatch(/is_now|Al aire/);
  });

  it('filters unique programs in a virtualized catalog and offers a reset', () => {
    expect(catalog).toMatch(/<FlatList[\s\S]*?keyExtractor=\{\(program\) => program\.key\}/);
    expect(catalog).toMatch(/program\.category\?\.id === category\.id/);
    expect(catalog).toMatch(/onAction=\{onReset\}/);
    expect(detail).toMatch(/state=\{\{ selected: active \}\}/);
  });

  it('shows bells only for saved preferences in lists and waits for persistence in details', () => {
    expect(agenda).toMatch(/!markedReminders\.has\(reminderKey\)/);
    expect(agenda).toMatch(/row\.showReminder && <GuideIcon name="notifications"/);
    expect(catalog).toMatch(/reminder \? 'notifications' : 'chevron-forward'/);
    expect(agenda + catalog).not.toMatch(/notifications-outline/);
    expect(screen).toMatch(/await requestProgramNotificationAccess\(\)/);
    expect(screen).toMatch(/await toggleSubscription\(title\)/);
    expect(detail).toMatch(/state=\{\{ busy: pending, disabled: pending \}\}/);
  });

  it('supports platform back and reduced motion on the same detail surface', () => {
    expect(detail).toMatch(/onRequestClose=\{onBack\}/);
    expect(detail).toMatch(/animationType=\{reduceMotion \? 'none' : 'fade'\}/);
    expect(detail).toMatch(/accessibilityViewIsModal/);
  });

  it('uses the same font family for headings and aligned schedule numerals', () => {
    for (const source of [screen, agenda, catalog, detail, ui]) {
      expect(source).not.toMatch(/(?:Fonts|Typography)\.(?:display|mono)/);
    }
    expect(ui).toMatch(/time: \{ fontFamily: Fonts\.bodyMedium,[^}]*fontVariant: \['tabular-nums'\]/);
  });
});
