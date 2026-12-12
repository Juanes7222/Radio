import { describe, expect, it } from 'vitest';
import {
  bibleHighlightKey,
  decodeBibleReadingPreferences,
  DEFAULT_BIBLE_READING_PREFERENCES,
  setBibleVerseSaved,
  toggleBibleHighlight,
} from '../lib/bibleReadingPreferences';
import { decodeSchedulePreferences, DEFAULT_SCHEDULE_PREFERENCES } from '../lib/schedulePreferences';

describe('Bible reading preferences', () => {
  it('restores the last position saved by an older version of the app', () => {
    expect(decodeBibleReadingPreferences({ book: 'Juan', chapter: 3 })).toEqual({
      ...DEFAULT_BIBLE_READING_PREFERENCES,
      book: 'Juan',
      chapter: 3,
    });
  });

  it('recovers valid settings when other fields are damaged', () => {
    const chapter = bibleHighlightKey('RVR1960', 'Salmos', 23);
    expect(decodeBibleReadingPreferences({
      book: '', chapter: 0, fontSize: 25, theme: 'sepia', highlights: { [chapter]: [1, 1, 2, 0, '3'], invalid: null },
    })).toEqual({
      ...DEFAULT_BIBLE_READING_PREFERENCES,
      theme: 'sepia',
      highlights: { [chapter]: [1, 2] },
    });
    expect(decodeBibleReadingPreferences(null)).toEqual(DEFAULT_BIBLE_READING_PREFERENCES);
  });

  it('restores formatting and keeps verse selections separate by chapter and translation', () => {
    const first = bibleHighlightKey('RVR1960', 'Juan', 3);
    const nextChapter = bibleHighlightKey('RVR1960', 'Juan', 4);
    const nextBook = bibleHighlightKey('RVR1960', 'Marcos', 3);
    const nextTranslation = bibleHighlightKey('RVG2004', 'Juan', 3);
    const saved = { ...DEFAULT_BIBLE_READING_PREFERENCES, fontSize: 24, theme: 'high-contrast' } as const;
    const marked = toggleBibleHighlight(saved, first, 1);
    const combined = toggleBibleHighlight(marked, nextChapter, 1);
    const restored = decodeBibleReadingPreferences(JSON.parse(JSON.stringify(combined)));

    expect(restored.fontSize).toBe(24);
    expect(restored.theme).toBe('high-contrast');
    expect(restored.highlights).toEqual({ [first]: [1], [nextChapter]: [1] });
    expect(restored.highlights[nextBook]).toBeUndefined();
    expect(restored.highlights[nextTranslation]).toBeUndefined();
    expect(toggleBibleHighlight(restored, first, 1).highlights).toEqual({ [nextChapter]: [1] });
    expect(restored.highlights[first]).toEqual([1]);
  });

  it('restores saved verse text, preserves translation identity and removes only the requested entry', () => {
    const verse = { book: 'Juan', chapter: 3, verse: 16, translation: 'RVR1960', text: 'Porque de tal manera amó Dios al mundo' };
    const otherTranslation = { ...verse, translation: 'RVG2004', text: 'Porque de tal manera amó Dios al mundo,' };
    const saved = setBibleVerseSaved(DEFAULT_BIBLE_READING_PREFERENCES, verse, true);
    expect(setBibleVerseSaved(saved, verse, true)).toBe(saved);

    const combined = setBibleVerseSaved(saved, otherTranslation, true);
    const restored = decodeBibleReadingPreferences(JSON.parse(JSON.stringify({
      ...combined,
      savedVerses: [...combined.savedVerses, verse, { ...verse, chapter: 0 }, { ...verse, text: '' }],
    })));
    expect(restored.savedVerses).toEqual([otherTranslation, verse]);
    expect(setBibleVerseSaved(restored, verse, false).savedVerses).toEqual([otherTranslation]);
    expect(restored.highlights).toEqual({});
  });
});

describe('schedule preferences', () => {
  it('restores the catalog view and category or an explicitly cleared category', () => {
    expect(decodeSchedulePreferences({ mode: 'programs', categoryId: 'music' }))
      .toEqual({ mode: 'programs', categoryId: 'music' });
    expect(decodeSchedulePreferences({ mode: 'programs', categoryId: null }))
      .toEqual({ mode: 'programs', categoryId: null });
  });

  it('falls back to the agenda without a filter when stored selections are invalid', () => {
    expect(decodeSchedulePreferences({ mode: 'unavailable', categoryId: ' ' })).toEqual(DEFAULT_SCHEDULE_PREFERENCES);
    expect(decodeSchedulePreferences(null)).toEqual(DEFAULT_SCHEDULE_PREFERENCES);
  });
});
