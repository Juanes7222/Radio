import { describe, expect, it } from 'vitest';
import { describeReminderRepeat, formatReminderDay, nextReminderDate, reminderAfter } from '../lib/reminderSchedule';

describe('reminder scheduling', () => {
  it('suggests a five-minute boundary at least 30 minutes from the current time', () => {
    const now = new Date(2026, 11, 11, 9, 12, 40);
    expect(reminderAfter(now, 30, 5)).toEqual(new Date(2026, 11, 11, 9, 45));
    expect(reminderAfter(new Date(2026, 11, 11, 9, 15), 30, 5)).toEqual(new Date(2026, 11, 11, 9, 45));
  });

  it('preserves a shortcut across midnight and describes the next local day', () => {
    const now = new Date(2026, 11, 11, 23, 50, 5);
    const date = reminderAfter(now, 15);
    expect(date).toEqual(new Date(2026, 11, 12, 0, 6));
    expect(nextReminderDate({ hour: 0, minute: 6 }, [], now, date.getTime())).toEqual(date);
    expect(formatReminderDay(date, now)).toBe('Mañana');
  });

  it('moves a manually selected time to tomorrow if it already passed today', () => {
    const now = new Date(2026, 11, 11, 9, 15, 8);
    const time = { hour: 9, minute: 15 };
    const previousDate = new Date(2026, 11, 11, 9, 15).getTime();
    expect(nextReminderDate(time, [], now, previousDate)).toEqual(new Date(2026, 11, 12, 9, 15));
  });

  it('uses the next selected weekday and distinguishes a custom schedule from every weekday', () => {
    const friday = new Date(2026, 11, 11, 9, 15);
    expect(nextReminderDate({ hour: 8, minute: 30 }, [1, 5], friday)).toEqual(new Date(2026, 11, 14, 8, 30));
    expect(nextReminderDate({ hour: 10, minute: 0 }, [5], friday)).toEqual(new Date(2026, 11, 11, 10, 0));
    expect(describeReminderRepeat([5, 1])).toBe('Lun · Vie');
    expect(describeReminderRepeat([5, 4, 3, 2, 1])).toBe('Entre semana');
  });

  it('retains the exact future occurrence specified by the editor', () => {
    const now = new Date(2026, 11, 11, 9, 15);
    const occurrence = new Date(2026, 11, 12, 10);
    expect(nextReminderDate({ hour: 10, minute: 0 }, [], now, occurrence.getTime())).toEqual(occurrence);
    expect(nextReminderDate({ hour: 10, minute: 0 }, [5], now, occurrence.getTime())).toEqual(new Date(2026, 11, 11, 10));
  });
});
