import type { ScheduleItem } from '@radio/types';
import { mergeConsecutiveScheduleItems } from '@radio/api';

/**
 * Time helpers for the mobile app. Instants are shown in the device timezone;
 * station day keys sent to the backend keep the station's timezone.
 */

export const SECONDS_PER_DAY = 24 * 60 * 60;

export function formatScheduleTime(timestampInSeconds: number): string {
  return new Intl.DateTimeFormat('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(timestampInSeconds * 1000);
}

/** Start of the device's calendar day, in epoch seconds. */
export function getLocalDayStart(timestamp: number): number {
  const date = new Date(timestamp * 1000);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 1000;
}

export function formatScheduleWeekday(timestamp: number): string {
  return new Intl.DateTimeFormat('es-CO', { weekday: 'long' })
    .format(timestamp * 1000);
}

export function formatScheduleDate(timestamp: number): string {
  return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long' })
    .format(timestamp * 1000);
}

export function getScheduleForDay(schedule: ScheduleItem[], dayStart: number): ScheduleItem[] {
  const dayEnd = dayStart + SECONDS_PER_DAY;
  return schedule.filter((program) => program.start_timestamp < dayEnd && program.end_timestamp > dayStart);
}

export function isScheduledNow(program: ScheduleItem, now: number): boolean {
  return program.start_timestamp <= now && program.end_timestamp > now;
}

export function getScheduleHighlights(schedule: ScheduleItem[], now: number) {
  const ordered = mergeConsecutiveScheduleItems(schedule);
  const current = ordered.find((program) => isScheduledNow(program, now));
  const next = ordered.find((program) => program.start_timestamp >= (current?.end_timestamp ?? now + 1));
  return { current, next };
}

/** Day of the week (0 = Sunday ... 6 = Saturday) in the device timezone. */
export function getLocalDayOfWeek(dateInput: Date | number): number {
  const timestampInSeconds =
    typeof dateInput === 'number'
      ? dateInput
      : Math.floor(dateInput.getTime() / 1000);
  return new Date(timestampInSeconds * 1000).getDay();
}

/** The calendar day of a moment in the device timezone, as YYYY-MM-DD. */
function localDayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * A moment of a petition, in the words a listener would use: "Hoy, 18:40",
 * "Ayer, 18:40", "20 oct, 18:40". The year only shows up when it is not the
 * current one, because a petition from last year is a different thing than
 * one from last Tuesday.
 */
export function formatPrayerMoment(dateStr: string, now: Date = new Date()): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';

  const time = new Intl.DateTimeFormat('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);

  const day = localDayKey(date);
  if (day === localDayKey(now)) return `Hoy, ${time}`;
  if (day === localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return `Ayer, ${time}`;

  const sameYear = date.getFullYear() === now.getFullYear();
  const label = new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);

  return `${label}, ${time}`;
}
