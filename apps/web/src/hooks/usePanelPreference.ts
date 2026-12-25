import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { useAdminAuth } from './useAdminAuth';

export function usePanelPreference<T>(
  name: string, initial: T, valid: (value: unknown) => value is T,
  storage: 'localStorage' | 'sessionStorage' = 'localStorage',
): [T, Dispatch<SetStateAction<T>>] {
  const { user } = useAdminAuth();
  const key = `radio.panel.${user?.stationId}.${user?.email}.${name}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const saved: unknown = JSON.parse(window[storage].getItem(key) ?? 'null');
      return valid(saved) ? saved : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      window[storage].setItem(key, JSON.stringify(value));
    } catch {
      // Preferences remain available in memory when storage is disabled.
    }
  }, [key, storage, value]);
  return [value, setValue];
}

export function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

export function isFlag(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function usePanelSearch(name: string) {
  return usePanelPreference(name, '', (value): value is string => typeof value === 'string', 'sessionStorage');
}
