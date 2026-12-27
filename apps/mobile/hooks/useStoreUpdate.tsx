import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MobileUpdatePolicy } from '@radio/types';
import { checkStoreUpdate } from '@/lib/checkStoreUpdate';
import { reminderKey, requiresUpdate, type StoreUpdate } from '@/lib/storeUpdate';

const REMINDER_KEY = '@radio/storeUpdateReminder';
const CHECK_INTERVAL = 6 * 60 * 60 * 1000;

interface UpdateState {
  update: StoreUpdate;
  prayer: boolean;
  feedback: boolean;
  showNotice: boolean;
  dismiss: (today: boolean) => void;
}

const UpdateContext = createContext<UpdateState | null>(null);

export function useStoreUpdate() {
  return useContext(UpdateContext);
}

interface ProviderProps {
  children: ReactNode;
  policy?: MobileUpdatePolicy;
  offline: boolean;
}

export function StoreUpdateProvider({ children, policy, offline }: ProviderProps) {
  const [update, setUpdate] = useState<StoreUpdate | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [today, setToday] = useState(() => new Date());
  const lastCheck = useRef<{ time: number; released: number } | null>(null);
  const released = policy?.androidReleased ?? 0;

  useEffect(() => {
    if (offline) return;
    let disposed = false;
    let checking = false;

    async function check() {
      const now = new Date();
      setToday(now);
      const last = lastCheck.current;
      if (checking || (last && last.released === released && now.getTime() >= last.time &&
          now.getTime() - last.time < CHECK_INTERVAL)) return;
      checking = true;
      const candidate = await checkStoreUpdate(released);
      const saved = candidate ? await AsyncStorage.getItem(REMINDER_KEY).catch(() => null) : null;
      checking = false;
      if (disposed) return;
      lastCheck.current = { time: now.getTime(), released };
      if (candidate && saved === reminderKey(candidate, now)) setHidden(saved);
      setUpdate(candidate);
    }

    if (AppState.currentState !== 'background') void check();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void check();
    });
    return () => {
      disposed = true;
      subscription.remove();
    };
  }, [offline, released]);

  function dismiss(forToday: boolean) {
    if (!update) return;
    const now = new Date();
    const key = reminderKey(update, now);
    setToday(now);
    setHidden(key);
    if (forToday) void AsyncStorage.setItem(REMINDER_KEY, key).catch(() => {
      // The notice stays hidden in this session if storage is unavailable.
    });
  }

  const value = update && {
    update,
    prayer: requiresUpdate(update, policy, 'prayer'),
    feedback: requiresUpdate(update, policy, 'feedback'),
    showNotice: !offline && hidden !== reminderKey(update, today),
    dismiss,
  };
  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}
