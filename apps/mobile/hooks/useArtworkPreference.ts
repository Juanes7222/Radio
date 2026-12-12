import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'radio-show-artwork';

interface ArtworkPreference {
  showArtwork: boolean | null;
  setShowArtwork: (enabled: boolean) => void;
}

export function useArtworkPreference(): ArtworkPreference {
  const [showArtwork, setPreference] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(STORAGE_KEY).catch(() => null).then((stored) => {
      if (active) setPreference(stored !== 'false');
    });
    return () => { active = false; };
  }, []);

  const setShowArtwork = useCallback((enabled: boolean): void => {
    setPreference(enabled);
    void AsyncStorage.setItem(STORAGE_KEY, String(enabled)).catch(() => {});
  }, []);

  return { showArtwork, setShowArtwork };
}
