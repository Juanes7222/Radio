import { createContext, useContext, useEffect } from 'react';

export const DraftContext = createContext<(key: string, active: boolean) => void>(() => {});

export function useUnsavedChanges(key: string, active: boolean) {
  const setDraft = useContext(DraftContext);
  useEffect(() => {
    if (!active) return;
    setDraft(key, true);
    return () => setDraft(key, false);
  }, [active, key, setDraft]);
}
