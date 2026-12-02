import { useState, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { BibleQueryResponse, BibleTranslation, BibleBook, BibleSearchResponse } from '@radio/types';
import { fetchBibleSearch } from '@radio/api';
import { BACKEND_URL } from '@/constants/api';

const API_BASE = `${BACKEND_URL}/api/bible`;
const READING_KEY = 'bible-reading-position';

// Bible content is static between imports, so caching it locally avoids
// re-downloading entire books on every visit.
const BIBLE_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7;
// The translation list carries an operator setting, so it must go stale quickly.
const TRANSLATIONS_CACHE_TTL_MS = 1000 * 60 * 5;
const CACHE_PREFIX = 'bible-cache-v2';

async function getCachedData<T>(key: string, ttlMs = BIBLE_CACHE_TTL_MS): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}:${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { timestamp: number; data: T };
    if (
      typeof parsed.timestamp !== 'number' ||
      Date.now() - parsed.timestamp > ttlMs
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

async function setCachedData<T>(key: string, data: T): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${CACHE_PREFIX}:${key}`,
      JSON.stringify({ timestamp: Date.now(), data }),
    );
  } catch {
    // Ignore storage failures
  }
}

interface SavedReadingPosition {
  book?: string;
  chapter?: number;
}

export function useBible(isOpen: boolean) {
  const [translations, setTranslations] = useState<BibleTranslation[]>([]);
  const [books, setBooks] = useState<BibleBook[]>([]);

  // Empty until the server says which translation the station uses.
  const [currentTranslation, setCurrentTranslation] = useState('');
  const [currentBook, setCurrentBook] = useState<string>('Génesis');
  const [currentChapter, setCurrentChapter] = useState<number>(1);

  const [chapterData, setChapterData] = useState<BibleQueryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const hydratedRef = useRef(false);

  // Restore the last reading position so the user keeps their place.
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(READING_KEY).then((raw) => {
      if (!mounted || !raw) {
        hydratedRef.current = true;
        return;
      }
      try {
        const saved = JSON.parse(raw) as SavedReadingPosition;
        if (typeof saved.book === 'string') setCurrentBook(saved.book);
        if (typeof saved.chapter === 'number') setCurrentChapter(saved.chapter);
      } catch {
        // Ignore corrupted storage
      }
      hydratedRef.current = true;
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist the position on every change (once hydration finished).
  useEffect(() => {
    if (!hydratedRef.current) return;
    AsyncStorage.setItem(
      READING_KEY,
      JSON.stringify({ book: currentBook, chapter: currentChapter } as SavedReadingPosition),
    ).catch(() => {});
  }, [currentBook, currentChapter]);

  const searchBible = async (query: string, signal?: AbortSignal): Promise<BibleSearchResponse> =>
    fetchBibleSearch(API_BASE, currentTranslation, query, signal);

  // Fetch books
  useEffect(() => {
    if (!isOpen || !currentTranslation) return;
    const controller = new AbortController();
    setBooks([]);
    async function loadBooks() {
      const cacheKey = `books:${currentTranslation}`;
      const cached = await getCachedData<BibleBook[]>(cacheKey);
      if (controller.signal.aborted) return;
      if (cached) {
        setBooks(cached);
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/books?translation=${currentTranslation}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (controller.signal.aborted) return;
          setBooks(data);
          await setCachedData(cacheKey, data);
        }
      } catch (err) {
        if (!controller.signal.aborted) console.error('Error fetching books:', err);
      }
    }
    loadBooks();
    return () => controller.abort();
  }, [isOpen, currentTranslation]);

  useEffect(() => {
    if (!isOpen || !currentTranslation) return;
    const controller = new AbortController();
    setIsLoading(true);
    setError(null);
    setChapterData(null);
    async function loadData() {
      const cacheKey = `chapter:${currentTranslation}:${currentBook}:${currentChapter}`;
      const cached = await getCachedData<BibleQueryResponse>(cacheKey);
      if (controller.signal.aborted) return;
      if (cached?.translation?.abbreviation === currentTranslation) {
        setChapterData(cached);
        setIsLoading(false);
        return;
      }
      try {
        const res = await fetch(
          `${API_BASE}/chapter?translation=${currentTranslation}&book=${encodeURIComponent(currentBook)}&chapter=${currentChapter}`,
          { signal: controller.signal },
        );
        if (res.ok) {
          const data = (await res.json()) as BibleQueryResponse;
          if (controller.signal.aborted) return;
          setChapterData(data);
          if (data.translation.abbreviation === currentTranslation) {
            await setCachedData(cacheKey, data);
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setError('No se pudo cargar el capítulo.');
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }
    
    loadData();
    return () => controller.abort();
  }, [isOpen, currentTranslation, currentBook, currentChapter]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    async function loadTranslations() {
      const applyTranslations = (data: BibleTranslation[]) => {
        setTranslations(data);
        const active = data.find((item) => item.isDefault === true);
        if (!active) {
          setCurrentTranslation('');
          setBooks([]);
          setChapterData(null);
          setError(data.length > 0
            ? 'No se pudo confirmar la versión de la Biblia.'
            : 'No hay traducciones disponibles.');
          setIsLoading(false);
          return;
        }
        setError(null);
        setCurrentTranslation(active.abbreviation);
      };

      try {
        const res = await fetch(`${API_BASE}/translations`, {
          // React Native's Android fetch uses OkHttp and ignores the Fetch cache mode.
          headers: { 'Cache-Control': 'no-cache' },
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('No se pudo cargar la traducción.');
        const data = (await res.json()) as BibleTranslation[];
        if (controller.signal.aborted) return;
        applyTranslations(data);
        await setCachedData('translations', data);
      } catch {
        if (controller.signal.aborted) return;
        const cached = await getCachedData<BibleTranslation[]>('translations', TRANSLATIONS_CACHE_TTL_MS);
        if (controller.signal.aborted) return;
        if (cached) applyTranslations(cached);
        else {
          setError('No se pudo cargar la traducción.');
          setIsLoading(false);
        }
      }
    }

    loadTranslations();
    return () => controller.abort();
  }, [isOpen]);

  return {
    translations,
    books,
    currentTranslation,
    currentBook,
    currentChapter,
    chapterData,
    isLoading,
    error,
    actions: {
      setTranslation: setCurrentTranslation,
      setBook: setCurrentBook,
      setChapter: setCurrentChapter,
      nextChapter: () => {
        const bookIndex = books.findIndex(b => b.name === currentBook);
        if (bookIndex === -1) return;
        const maxChapters = books[bookIndex]._count?.chapters || 1;
        if (currentChapter < maxChapters) {
          setCurrentChapter(currentChapter + 1);
        } else if (bookIndex < books.length - 1) {
          setCurrentBook(books[bookIndex + 1].name);
          setCurrentChapter(1);
        }
      },
      prevChapter: () => {
        if (currentChapter > 1) {
          setCurrentChapter(currentChapter - 1);
        } else {
          const bookIndex = books.findIndex(b => b.name === currentBook);
          if (bookIndex > 0) {
            const prevBook = books[bookIndex - 1];
            setCurrentBook(prevBook.name);
            setCurrentChapter(prevBook._count?.chapters || 1);
          }
        }
      },
      searchBible,
    }
  };
}
