import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sheet = readFileSync(new URL('../../components/AlarmModal.tsx', import.meta.url), 'utf8');

describe('reminder sheet layout', () => {
  it('opens both views at their only snap point so the sheet cannot clip its footer', () => {
    expect(sheet).toMatch(/snapPoints=\{showEditor \? \['\d+%'\] : \['\d+%'\]\}/);
  });

  it('lets the list fill the available space while the add button stays outside the scroll view', () => {
    expect(sheet).toMatch(/<BottomSheetScrollView style=\{styles\.listScroll\}/);
    expect(sheet).toMatch(/listScroll:\s*\{\s*flex: 1,\s*\}/);
    expect(sheet).toMatch(/<\/BottomSheetScrollView>\s*<TouchableOpacity\s+style=\{styles\.addButton\}/);
  });
});
