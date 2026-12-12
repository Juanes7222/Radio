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
  it('defaults to the agenda and exposes both views and selected days without horizontal scrolling', () => {
    expect(read('lib/schedulePreferences.ts')).toMatch(/DEFAULT_SCHEDULE_PREFERENCES[^=]*= \{ mode: 'agenda', categoryId: null \}/);
    expect(screen).toMatch(/role="tab"[\s\S]*?state=\{\{ selected \}\}/);
    expect(agenda).toMatch(/role="tab"[\s\S]*?state=\{\{ selected \}\}/);
    expect(agenda).toMatch(/flexWrap: 'wrap'/);
    expect(agenda).not.toMatch(/horizontal=|numberOfLines=/);
    expect(ui).toMatch(/minWidth: 48, minHeight: 48/);
  });

  it('restores the selected view and category while keeping notification navigation temporary', () => {
    expect(screen).toMatch(/useStoredPreferences\(\s*'schedule-view-preferences'/);
    expect(screen).toMatch(/showLinkedAgenda \? 'agenda' : preferences\.mode/);
    expect(screen).toMatch(/categories\.find\(\(\{ id \}\) => id === preferences\.categoryId\)/);
    expect(screen).toMatch(/setShowLinkedAgenda\(false\);\s*updateSchedulePreferences\(/);
    expect(screen).toMatch(/if \(found\) \{\s*setShowLinkedAgenda\(true\)/);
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

  it('groups separate calendar dates with their shared time ranges in the program detail', () => {
    expect(detail).toMatch(/groupSchedulePatterns\(program\.airings\)/);
    expect(detail).toMatch(/accessibilityLabel=\{pattern\.dates\.map\(\(day\) => guideDayLabel\(day, today\)\)\.join/);
    expect(detail).toMatch(/styles\.dayTile[^\n]*isToday && styles\.todayTile/);
    expect(detail).toMatch(/styles\.dayTile[\s\S]*?guideWeekday\(day\)[\s\S]*?guideDayNumber\(day\)[\s\S]*?styles\.ranges[\s\S]*?guideTimeRange\(item, 'relative'\)/);
    expect(detail).toMatch(/dayTiles: \{[^}]*flexWrap: 'wrap'/);
    expect(detail).toMatch(/const hasRangeColumns = patternWidth >= 250 \* fontScale/);
  });

  it('uses the same font family for headings and aligned schedule numerals', () => {
    for (const source of [screen, agenda, catalog, detail, ui]) {
      expect(source).not.toMatch(/(?:Fonts|Typography)\.(?:display|mono)/);
    }
    expect(ui).toMatch(/time: \{ fontFamily: Fonts\.bodyMedium,[^}]*fontVariant: \['tabular-nums'\]/);
  });
});
