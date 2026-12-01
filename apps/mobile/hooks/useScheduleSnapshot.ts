import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  readScheduleCache, refreshScheduleCache, SCHEDULE_CACHE_TTL_MS, type ScheduleCache,
} from '@/lib/scheduleCache';
import { getBogotaDayStart } from '@/lib/time';

export function useScheduleSnapshot(now: number, today: number) {
  const [snapshot, setSnapshot] = useState<ScheduleCache | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const refreshingRef = useRef(false);
  const stale = snapshot !== null && (
    now * 1000 - snapshot.timestamp >= SCHEDULE_CACHE_TTL_MS
    || getBogotaDayStart(snapshot.timestamp / 1000) !== today
  );

  const refresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    const fresh = await refreshScheduleCache();
    if (fresh) setSnapshot(fresh);
    setFailed(fresh === null);
    setLoading(false);
    setRefreshing(false);
    refreshingRef.current = false;
  }, []);

  useFocusEffect(useCallback(() => {
    let focused = true;
    if (loading) {
      void readScheduleCache().then((cached) => {
        if (!focused || refreshingRef.current) return;
        if (cached) {
          setSnapshot(cached);
          return setLoading(false);
        }
        void refresh();
      });
    } else if (stale) {
      void refresh();
    }
    return () => { focused = false; };
  }, [loading, stale, refresh]));

  return { snapshot, loading, refreshing, failed, stale, refresh };
}
