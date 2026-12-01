import type { ScheduleCategorySummary, ScheduleItem } from '@radio/types';
import { formatScheduleTitle, normalizeTitle } from './formatMedia';
import { getBogotaDayStart, getScheduleForDay, isScheduledNow, SECONDS_PER_DAY } from './time';

export const GUIDE_DAYS = 7;
const STATION_FORMAT = { timeZone: 'America/Bogota' } as const;
const weekday = new Intl.DateTimeFormat('es-CO', { ...STATION_FORMAT, weekday: 'short' });
const dayNumber = new Intl.DateTimeFormat('es-CO', { ...STATION_FORMAT, day: 'numeric' });
const fullDate = new Intl.DateTimeFormat('es-CO', { ...STATION_FORMAT, weekday: 'long', day: 'numeric', month: 'long' });

export function guideTime(timestamp: number): string {
  const minutes = Math.floor((timestamp - getBogotaDayStart(timestamp)) / 60);
  const hour = String(Math.floor(minutes / 60)).padStart(2, '0');
  const minute = String(minutes % 60).padStart(2, '0');
  return hour + ':' + minute;
}
export const guideDate = (timestamp: number) => fullDate.format(timestamp * 1000);
export const guideWeekday = (timestamp: number) => weekday.format(timestamp * 1000).replace('.', '');
export const guideDayNumber = (timestamp: number) => dayNumber.format(timestamp * 1000);

export function guideDayLabel(timestamp: number, today: number): string {
  const date = guideDate(timestamp);
  return timestamp === today ? `Hoy, ${date}` : date.charAt(0).toUpperCase() + date.slice(1);
}

export function guideTimeRange(item: ScheduleItem, dateStyle: 'dated' | 'relative' = 'dated'): string {
  const { start_timestamp: start, end_timestamp: end } = item;
  const days = (getBogotaDayStart(end) - getBogotaDayStart(start)) / SECONDS_PER_DAY;
  const range = `${guideTime(start)} – ${guideTime(end)}`;
  if (days === 0) return range;
  if (dateStyle === 'relative') return range + (days === 1 ? ' del día siguiente' : ' · ' + days + ' días después');
  return range + ' del ' + guideDate(end);
}

export interface GuideProgram {
  key: string;
  sourceTitle: string;
  title: string;
  type: ScheduleItem['type'];
  category: ScheduleCategorySummary | null;
  searchText: string;
  airings: ScheduleItem[];
}

export function programKey(item: ScheduleItem): string {
  // AzuraCast exposes a schedule-rule ID. Its exact source name, type and category
  // are the public fields that can link rules without merging similar titles.
  return JSON.stringify([item.type, item.title.trim() || item.id, item.category?.id ?? null]);
}

export function airingKey(item: ScheduleItem): string {
  return JSON.stringify([item.type, item.id, item.start_timestamp]);
}

export function buildScheduleGuide(items: ScheduleItem[], firstDay: number) {
  const end = firstDay + GUIDE_DAYS * SECONDS_PER_DAY;
  const airings = [...new Map(items.filter((item) =>
    item && Number.isFinite(item.id) && typeof item.title === 'string'
    && (item.type === 'playlist' || item.type === 'streamer')
    && Number.isFinite(item.start_timestamp) && Number.isFinite(item.end_timestamp)
    && item.start_timestamp < end && item.end_timestamp > firstDay
    && item.end_timestamp > item.start_timestamp,
  ).map((item) => [airingKey(item), item])).values()]
    .sort((a, b) => a.start_timestamp - b.start_timestamp || a.end_timestamp - b.end_timestamp);
  const byProgram = new Map<string, GuideProgram>();
  for (const item of airings) {
    const key = programKey(item);
    const program = byProgram.get(key);
    if (program) {
      program.airings.push(item);
    } else {
      const title = formatScheduleTitle(item.title) || 'Espacio sin nombre';
      byProgram.set(key, {
        key,
        sourceTitle: item.title,
        title,
        category: item.category ?? null,
        type: item.type,
        searchText: normalizeTitle(`${title} ${item.title} ${item.category?.name ?? ''}`),
        airings: [item],
      });
    }
  }
  return {
    airings,
    byProgram,
    byAiring: new Map(airings.map((item) => [airingKey(item), item])),
    programs: [...byProgram.values()].sort((a, b) => a.title.localeCompare(b.title, 'es')),
    days: Array.from({ length: GUIDE_DAYS }, (_, index) => {
      const date = firstDay + index * SECONDS_PER_DAY;
      return { date, airings: getScheduleForDay(airings, date) };
    }),
  };
}

export function nextAiring(airings: ScheduleItem[], now: number): ScheduleItem | undefined {
  return airings.find((item) => item.start_timestamp > now);
}

const PERIODS = ['Madrugada', 'Mañana', 'Tarde', 'Noche'] as const;

export function airingPeriod(item: ScheduleItem, day: number): string {
  if (item.start_timestamp < day) return 'Desde el día anterior';
  return PERIODS[Math.floor((item.start_timestamp - day) / (6 * 3600))];
}

export function agendaHighlights(airings: ScheduleItem[], now: number, today: number) {
  const current = airings.filter((item) => isScheduledNow(item, now));
  const next = nextAiring(airings, now);
  return { current, next, nextIsToday: !!next && getBogotaDayStart(next.start_timestamp) === today };
}

interface SchedulePattern {
  key: string;
  dates: number[];
  airings: ScheduleItem[];
}

export function groupSchedulePatterns(airings: ScheduleItem[]): SchedulePattern[] {
  const byDay = new Map<number, ScheduleItem[]>();
  for (const item of airings) {
    const date = getBogotaDayStart(item.start_timestamp);
    const day = byDay.get(date);
    if (day) day.push(item);
    else byDay.set(date, [item]);
  }

  const patterns = new Map<string, SchedulePattern>();
  for (const [date, dailyAirings] of byDay) {
    const key = JSON.stringify(dailyAirings.map((item) => [item.start_timestamp - date, item.end_timestamp - date]));
    const pattern = patterns.get(key);
    if (pattern) pattern.dates.push(date);
    else patterns.set(key, { key, dates: [date], airings: dailyAirings });
  }
  return [...patterns.values()];
}
