import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sheet = readFileSync(new URL('../../components/AlarmModal.tsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../../components/alarm/ReminderEditor.tsx', import.meta.url), 'utf8');
const wheel = readFileSync(new URL('../../components/alarm/TimeWheelPicker.tsx', import.meta.url), 'utf8');

describe('reminder sheet layout', () => {
  it('opens both views at their only snap point so the sheet cannot clip its footer', () => {
    expect(sheet).toMatch(/snapPoints=\{showEditor \? \['\d+%'\] : \['\d+%'\]\}/);
  });

  it('lets the list fill the available space while the add button stays outside the scroll view', () => {
    expect(sheet).toMatch(/<BottomSheetScrollView style=\{styles\.listScroll\}/);
    expect(sheet).toMatch(/listScroll:\s*\{\s*flex: 1,\s*\}/);
    expect(sheet).toMatch(/<\/BottomSheetScrollView>\s*<TouchableOpacity\s+style=\{styles\.addButton\}/);
  });

  it('keeps the save action outside the scroll view and lets day controls wrap', () => {
    expect(editor).toMatch(/<\/BottomSheetScrollView>\s*<View style=\{styles\.footer\}/);
    expect(editor).toMatch(/choiceRow: \{[^}]*flexWrap: 'wrap'/);
    expect(editor).toMatch(/choice: \{[^}]*minHeight: 48, minWidth: 48/);
    expect(editor).toMatch(/accessibilityRole="checkbox"\s*accessibilityLabel=\{label\}/);
  });

  it('provides assistive adjustment without using the wheel gesture', () => {
    expect(wheel).toMatch(/accessibilityRole="adjustable"/);
    expect(wheel).toMatch(/WHEEL_ACTIONS = \[\{ name: 'increment' \}, \{ name: 'decrement' \}\]/);
    expect(wheel).toMatch(/onAccessibilityAction=/);
  });
});
