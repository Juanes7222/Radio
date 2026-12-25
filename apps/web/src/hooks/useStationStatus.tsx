import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { NowPlayingData } from '@radio/types';
import { useAdminAuth } from './useAdminAuth';
import { useAdminApi } from './useAdminApi';

const POLL_INTERVAL_MS = 20_000;

interface Snapshot {
  nowPlaying: NowPlayingData | null;
  receivedAt: number | null;
  failed: boolean;
}

interface StationStatusValue extends Snapshot {
  isOnline: boolean | null;
  loading: boolean;
  refresh: () => Promise<void>;
}

const StationStatusContext = createContext<StationStatusValue | null>(null);

export function StationStatusProvider({ children }: { children: ReactNode }) {
  const { getNowPlaying, getStatus } = useAdminApi();
  const { hasPermission } = useAdminAuth();
  const canCheckStatus = hasPermission('dashboard');
  const [isOnline, setIsOnline] = useState<boolean | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot>({ nowPlaying: null, receivedAt: null, failed: false });
  const [loading, setLoading] = useState(true);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    setLoading(true);
    try {
      const [playback, status] = await Promise.allSettled([
        getNowPlaying(),
        canCheckStatus ? getStatus() : null,
      ]);
      if (id !== sequence.current) return;
      const result = playback.status === 'fulfilled' ? playback.value : null;
      const source = canCheckStatus && status.status === 'fulfilled' ? status.value : result;
      setIsOnline(source && typeof source === 'object' && 'is_online' in source &&
        typeof source.is_online === 'boolean' ? source.is_online : null);
      if (!result || typeof result !== 'object' || !('now_playing' in result || 'live' in result || 'is_online' in result)) {
        throw new Error('Invalid station snapshot');
      }
      if (id === sequence.current) {
        setSnapshot({ nowPlaying: result as NowPlayingData, receivedAt: Date.now(), failed: false });
      }
    } catch {
      if (id === sequence.current) setSnapshot(previous => ({ ...previous, failed: true }));
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, [getNowPlaying, getStatus, canCheckStatus]);

  useEffect(() => {
    const update = () => {
      if (!document.hidden) void refresh();
    };
    update();
    const interval = setInterval(update, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, [refresh]);

  return (
    <StationStatusContext.Provider value={{ ...snapshot, isOnline, loading, refresh }}>
      {children}
    </StationStatusContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStationStatus(): StationStatusValue {
  const ctx = useContext(StationStatusContext);
  if (!ctx) throw new Error('Missing StationStatusProvider');
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTrackTime() {
  const { nowPlaying, receivedAt, failed } = useStationStatus();
  const [clock, setClock] = useState(Date.now);
  const current = nowPlaying?.now_playing;
  const duration = current?.duration ?? 0;
  const running = !failed && duration > 0 && !nowPlaying?.live?.is_live;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  const seconds = receivedAt ? Math.max(0, Math.floor((clock - receivedAt) / 1000)) : 0;
  const elapsed = Math.min(duration, (current?.elapsed ?? 0) + seconds);
  return { elapsed, duration, progress: duration > 0 ? elapsed / duration : 0 };
}
