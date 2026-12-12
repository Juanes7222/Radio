export type ScheduleView = 'agenda' | 'programs';

interface SchedulePreferences {
  mode: ScheduleView;
  categoryId: string | null;
}

export const DEFAULT_SCHEDULE_PREFERENCES: SchedulePreferences = { mode: 'agenda', categoryId: null };

export function decodeSchedulePreferences(value: unknown): SchedulePreferences {
  if (!value || typeof value !== 'object') return DEFAULT_SCHEDULE_PREFERENCES;
  const { mode, categoryId } = value as Partial<Record<keyof SchedulePreferences, unknown>>;

  return {
    mode: mode === 'programs' ? mode : DEFAULT_SCHEDULE_PREFERENCES.mode,
    categoryId: typeof categoryId === 'string' ? categoryId.trim() || null : null,
  };
}
