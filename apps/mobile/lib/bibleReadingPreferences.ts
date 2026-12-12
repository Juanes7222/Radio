export type ReadingTheme = 'night' | 'sepia' | 'high-contrast';

export const FONT_SIZE_MIN = 14;
export const FONT_SIZE_MAX = 26;
export const FONT_SIZE_STEP = 2;

export interface SavedBibleVerse {
  translation: string;
  book: string;
  chapter: number;
  verse: number;
  text: string;
}

interface BibleReadingPreferences {
  book: string;
  chapter: number;
  fontSize: number;
  theme: ReadingTheme;
  highlights: Record<string, number[]>;
  savedVerses: SavedBibleVerse[];
}

export const DEFAULT_BIBLE_READING_PREFERENCES: BibleReadingPreferences = {
  book: 'Génesis',
  chapter: 1,
  fontSize: 18,
  theme: 'night',
  highlights: {},
  savedVerses: [],
};

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isSavedBibleVerse(value: unknown): value is SavedBibleVerse {
  if (!value || typeof value !== 'object') return false;
  const { translation, book, chapter, verse, text } = value as Partial<Record<keyof SavedBibleVerse, unknown>>;
  return typeof translation === 'string' && translation.trim().length > 0
    && typeof book === 'string' && book.trim().length > 0
    && isPositiveInteger(chapter) && isPositiveInteger(verse)
    && typeof text === 'string' && text.trim().length > 0;
}

export function decodeBibleReadingPreferences(value: unknown): BibleReadingPreferences {
  const defaults = DEFAULT_BIBLE_READING_PREFERENCES;
  if (!value || typeof value !== 'object') return defaults;

  const { book, chapter, fontSize, theme, highlights, savedVerses } = value as Partial<Record<keyof BibleReadingPreferences, unknown>>;
  const savedHighlights = highlights && typeof highlights === 'object' && !Array.isArray(highlights)
    ? Object.entries(highlights as Record<string, unknown>)
    : [];
  const uniqueVerses = new Map<string, SavedBibleVerse>();
  if (Array.isArray(savedVerses)) {
    for (const verse of savedVerses.filter(isSavedBibleVerse)) {
      const key = bibleVerseKey(verse);
      if (!uniqueVerses.has(key)) uniqueVerses.set(key, verse);
    }
  }

  return {
    book: typeof book === 'string' && book.trim() ? book.trim() : defaults.book,
    chapter: isPositiveInteger(chapter) ? chapter : defaults.chapter,
    fontSize: typeof fontSize === 'number' && fontSize >= FONT_SIZE_MIN && fontSize <= FONT_SIZE_MAX
      && (fontSize - FONT_SIZE_MIN) % FONT_SIZE_STEP === 0 ? fontSize : defaults.fontSize,
    theme: theme === 'night' || theme === 'sepia' || theme === 'high-contrast' ? theme : defaults.theme,
    highlights: Object.fromEntries(savedHighlights.flatMap(([key, verses]) => {
      if (!Array.isArray(verses)) return [];
      const numbers = [...new Set(verses.filter(isPositiveInteger))];
      return numbers.length > 0 ? [[key, numbers] as const] : [];
    })),
    savedVerses: [...uniqueVerses.values()],
  };
}

export function bibleHighlightKey(translation: string, book: string, chapter: number): string {
  return JSON.stringify([translation, book, chapter]);
}

export function bibleVerseKey({ translation, book, chapter, verse }: SavedBibleVerse): string {
  return JSON.stringify([translation, book, chapter, verse]);
}

export function bibleVerseReference({ book, chapter, verse }: SavedBibleVerse): string {
  return `${book} ${chapter}:${verse}`;
}

export function setBibleVerseSaved(
  preferences: BibleReadingPreferences,
  verse: SavedBibleVerse,
  isSaved: boolean,
): BibleReadingPreferences {
  const key = bibleVerseKey(verse);
  const existingIndex = preferences.savedVerses.findIndex((saved) => bibleVerseKey(saved) === key);
  if (isSaved === (existingIndex !== -1)) return preferences;
  const savedVerses = isSaved
    ? [verse, ...preferences.savedVerses]
    : preferences.savedVerses.filter((_, index) => index !== existingIndex);
  return { ...preferences, savedVerses };
}

export function toggleBibleHighlight(
  preferences: BibleReadingPreferences,
  chapterKey: string,
  verse: number,
): BibleReadingPreferences {
  const verses = preferences.highlights[chapterKey] ?? [];
  const selection = verses.includes(verse) ? verses.filter((number) => number !== verse) : [...verses, verse];
  const highlights = { ...preferences.highlights };
  if (selection.length > 0) highlights[chapterKey] = selection;
  else delete highlights[chapterKey];

  return { ...preferences, highlights };
}
