import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

type Update<T> = (current: T) => T;

export function useStoredPreferences<T extends object>(
  key: string,
  defaults: T,
  decode: (stored: unknown) => T,
) {
  const [stored, setStored] = useState<T | null>(null);
  const current = useRef<T | null>(null);
  const earlyUpdates = useRef<Update<T>[]>([]);

  useEffect(() => {
    let active = true;

    async function restore() {
      let saved = defaults;
      try {
        const raw = await AsyncStorage.getItem(key);
        if (raw !== null) saved = decode(JSON.parse(raw));
      } catch {
        // Unavailable or invalid storage falls back to the defaults.
      }
      if (!active) return;

      const restored = earlyUpdates.current.reduce((value, apply) => apply(value), saved);
      earlyUpdates.current = [];
      current.current = restored;
      setStored(restored);
      if (restored !== saved) {
        void AsyncStorage.setItem(key, JSON.stringify(restored)).catch(() => {});
      }
    }

    void restore();
    return () => { active = false; };
  }, [key, defaults, decode]);

  const update = useCallback((apply: Update<T>): void => {
    if (current.current === null) {
      earlyUpdates.current.push(apply);
      return;
    }

    const next = apply(current.current);
    if (next === current.current) return;
    current.current = next;
    setStored(next);
    void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
  }, [key]);

  return { preferences: stored ?? defaults, ready: stored !== null, update };
}
