import AsyncStorage from '@react-native-async-storage/async-storage';

export const NAME_MAX_LENGTH = 50;
export const REQUEST_MAX_LENGTH = 500;

const LEGACY_DRAFT_KEY = 'prayer_draft_v1';

export function clearLegacyPrayerDraft(): Promise<void> {
  return AsyncStorage.removeItem(LEGACY_DRAFT_KEY);
}

interface PrayerDraft {
  request: string;
  name: string;
}

/** Move a draft from the former persistent storage to the active composer. */
export async function restorePrayerDraft(): Promise<PrayerDraft> {
  const empty = { request: '', name: '' };
  const raw = await AsyncStorage.getItem(LEGACY_DRAFT_KEY).catch(() => null);
  if (!raw) return empty;

  await clearLegacyPrayerDraft().catch(() => {});
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return empty;
    const draft = parsed as Partial<Record<keyof PrayerDraft, unknown>>;
    return {
      request: typeof draft.request === 'string' ? draft.request.slice(0, REQUEST_MAX_LENGTH) : '',
      name: typeof draft.name === 'string' ? draft.name.slice(0, NAME_MAX_LENGTH) : '',
    };
  } catch {
    return empty;
  }
}
