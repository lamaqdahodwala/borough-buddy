import { addDays, parseISO } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

import { PILOT_TIMEZONE } from '@/api/contracts';

/** Calendar day in the pilot timezone, e.g. `2026-12-05`. Never uses the device timezone. */
export function pilotDateKey(instant: Date = new Date()): string {
  return formatInTimeZone(instant, PILOT_TIMEZONE, 'yyyy-MM-dd');
}

/** Adds whole calendar days to a `yyyy-MM-dd` key without touching time zones. */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const shifted = addDays(parseISO(`${dateKey}T12:00:00Z`), days);
  return shifted.toISOString().slice(0, 10);
}

/** Day of week for a `yyyy-MM-dd` key: 0 = Sunday … 6 = Saturday. */
export function weekdayOfDateKey(dateKey: string): number {
  return parseISO(`${dateKey}T12:00:00Z`).getUTCDay();
}

/** First `yyyy-MM-dd` key at least `minDaysAhead` days after `dateKey` that falls on `weekday`. */
export function nextWeekdayDateKey(dateKey: string, weekday: number, minDaysAhead = 0): string {
  const earliest = addDaysToDateKey(dateKey, minDaysAhead);
  const offset = (weekday - weekdayOfDateKey(earliest) + 7) % 7;
  return addDaysToDateKey(earliest, offset);
}

/** Converts a New York wall-clock time (`HH:mm`) on a pilot-calendar day to a UTC ISO string. */
export function pilotLocalToUtcIso(dateKey: string, time: string): string {
  return fromZonedTime(`${dateKey}T${time}:00`, PILOT_TIMEZONE).toISOString();
}

/** "Sun, Dec 13" */
export function formatMeetupDay(iso: string): string {
  return formatInTimeZone(iso, PILOT_TIMEZONE, 'EEE, MMM d');
}

/** "6:30 PM" */
export function formatMeetupTime(iso: string): string {
  return formatInTimeZone(iso, PILOT_TIMEZONE, 'h:mm a');
}

/** "Sun, Dec 13 · 10:00 – 11:30 AM" (or "… 11:30 AM – 1:00 PM" across noon). */
export function formatMeetupRange(startIso: string, endIso: string): string {
  const day = formatMeetupDay(startIso);
  const startPeriod = formatInTimeZone(startIso, PILOT_TIMEZONE, 'a');
  const endPeriod = formatInTimeZone(endIso, PILOT_TIMEZONE, 'a');
  const start =
    startPeriod === endPeriod
      ? formatInTimeZone(startIso, PILOT_TIMEZONE, 'h:mm')
      : formatMeetupTime(startIso);
  return `${day} · ${start} – ${formatMeetupTime(endIso)}`;
}
