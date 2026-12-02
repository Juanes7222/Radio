import { useState, useEffect } from 'react';
import type { BibleQueryResponse, BibleTranslation, BibleBook, BibleSearchResponse } from '@radio/types';
import { fetchBibleSearch } from '@radio/api';
import { apiUrl } from '@/config';

const API_BASE = apiUrl('/api/bible');

export function useBible(isOpen: boolean) {
  const [translations, setTranslations] = useState<BibleTranslation[]>([]);
  const [books, setBooks] = useState<BibleBook[]>([]);
  
  const [currentTranslation, setCurrentTranslation] = useState('');
  const [currentBook, setCurrentBook] = useState<string>('Génesis');
  const [currentChapter, setCurrentChapter] = useState<number>(1);
  
  const [chapterData, setChapterData] = useState<BibleQueryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isEmpty, setIsEmpty] = useState(false);

  const searchBible = async (query: string, signal?: AbortSignal): Promise<BibleSearchResponse> =>
    fetchBibleSearch(API_BASE, currentTranslation, query, signal);

  // Fetch books
  useEffect(() => {
    if (!isOpen || !currentTranslation) return;
    const controller = new AbortController();
    setBooks([]);
    async function loadBooks() {
      try {
        const res = await fetch(`${API_BASE}/books?translation=${currentTranslation}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (!controller.signal.aborted) setBooks(data);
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
    setIsEmpty(false);
    async function loadData() {
      try {
        const res = await fetch(
          `${API_BASE}/chapter?translation=${currentTranslation}&book=${encodeURIComponent(currentBook)}&chapter=${currentChapter}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (res.ok) {
          const data = await res.json();
          if (!controller.signal.aborted) setChapterData(data);
        } else if (res.status === 404) {
          setIsEmpty(true);
        } else {
          setError('No se pudo cargar el capítulo.');
        }
      } catch {
        if (!controller.signal.aborted) setError('No se pudo cargar el capítulo.');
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
      try {
        const res = await fetch(`${API_BASE}/translations`, {
          cache: 'no-cache',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('No se pudo cargar la traducción.');
        const data = (await res.json()) as BibleTranslation[];
        if (controller.signal.aborted) return;
        setTranslations(data);
        const active = data.find((item) => item.isDefault) ?? data[0];
        if (active) {
          setError(null);
          setCurrentTranslation(active.abbreviation);
        } else {
          setCurrentTranslation('');
          setBooks([]);
          setChapterData(null);
          setError('No hay traducciones disponibles.');
          setIsLoading(false);
        }
      } catch {
        if (!controller.signal.aborted) {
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
    isEmpty,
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
