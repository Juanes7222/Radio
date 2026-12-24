import { mergeConsecutiveScheduleItems } from '@radio/api';
import type { ScheduleItem } from '@radio/types';

/** Local calendar boundaries in Unix seconds, including days with a clock change. */
export function localMidnight(timestamp: number, offset = 0): number {
  const date = new Date(timestamp * 1000);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime() / 1000;
}

export function airingKey(item: ScheduleItem): string {
  return `${item.type}-${item.id}-${item.start_timestamp}`;
}

export function scheduleForDay(schedule: ScheduleItem[], day: number, categoryId: string | null) {
  const end = localMidnight(day, 1);
  const entries = new Map<string, ScheduleItem>();
  for (const item of schedule) {
    if (item.start_timestamp < end && item.end_timestamp > day && item.end_timestamp > item.start_timestamp
      && (categoryId === null || item.category?.id === categoryId)) {
      entries.set(airingKey(item), item);
    }
  }
  return mergeConsecutiveScheduleItems([...entries.values()]);
}

export function agendaForToday(items: ScheduleItem[], now: number) {
  const earlier = items.filter(item => item.end_timestamp <= now);
  const current = items.filter(item => item.start_timestamp <= now && item.end_timestamp > now);
  const [next, ...later] = items.filter(item => item.start_timestamp > now);
  return { earlier, current, next, later };
}

export function nextScheduledDay(schedule: ScheduleItem[], days: number[], categoryId: string | null) {
  return days.find(day => scheduleForDay(schedule, day, categoryId).length > 0);
}
