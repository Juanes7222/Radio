export interface ReminderTime {
  hour: number;
  minute: number;
}

export const REMINDER_WEEKDAYS = [
  { value: 1, label: 'lunes', short: 'Lun' },
  { value: 2, label: 'martes', short: 'Mar' },
  { value: 3, label: 'miércoles', short: 'Mié' },
  { value: 4, label: 'jueves', short: 'Jue' },
  { value: 5, label: 'viernes', short: 'Vie' },
  { value: 6, label: 'sábado', short: 'Sáb' },
  { value: 0, label: 'domingo', short: 'Dom' },
];

export const REMINDER_REPEATS = [
  { label: 'Una vez', days: [] },
  { label: 'Cada día', days: [0, 1, 2, 3, 4, 5, 6] },
  { label: 'Entre semana', days: [1, 2, 3, 4, 5] },
  { label: 'Fin de semana', days: [0, 6] },
];

const MINUTE_MS = 60_000;
const weekdayFormat = new Intl.DateTimeFormat('es-CO', { weekday: 'long' });

export function reminderAfter(now: Date, minutes: number, stepMinutes = 1): Date {
  const step = stepMinutes * MINUTE_MS;
  return new Date(Math.ceil((now.getTime() + minutes * MINUTE_MS) / step) * step);
}

export function reminderTime(date: Date): ReminderTime {
  return { hour: date.getHours(), minute: date.getMinutes() };
}

export function formatReminderTime({ hour, minute }: ReminderTime): string {
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function matchesReminderRepeat(days: number[], preset: number[]): boolean {
  return days.length === preset.length && preset.every((day) => days.includes(day));
}

export function describeReminderRepeat(days: number[]): string {
  const preset = REMINDER_REPEATS.find((option) => matchesReminderRepeat(days, option.days));
  return preset?.label ?? REMINDER_WEEKDAYS.filter((day) => days.includes(day.value))
    .map((day) => day.short)
    .join(' · ');
}

export function nextReminderDate(
  { hour, minute }: ReminderTime,
  days: number[],
  now: Date,
  preferredDate?: number,
): Date {
  if (days.length === 0 && preferredDate !== undefined && preferredDate > now.getTime()) {
    return new Date(preferredDate);
  }

  for (let offset = 0; offset <= 7; offset++) {
    const day = (now.getDay() + offset) % 7;
    if (days.length !== 0 && !days.includes(day)) continue;
    const candidate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute);
    if (candidate > now) return candidate;
  }

  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hour, minute);
}

export function formatReminderDay(date: Date, now: Date): string {
  if (date.toDateString() === now.toDateString()) return 'Hoy';
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (date.toDateString() === tomorrow.toDateString()) return 'Mañana';
  const weekday = weekdayFormat.format(date);
  return weekday.charAt(0).toUpperCase() + weekday.slice(1);
}
