import { NOTES_TIME_ZONE, noteCalendarDay, parseNoteDateTime } from "@/lib/notes/time";

/**
 * Calendar dates and business days.
 *
 * Two kinds of date live in the database and they must not be mixed up:
 *
 * - Date-only values (payment `dueDate`, milestone and project `targetDate`,
 *   project `startDate`) are stored at UTC midnight of the calendar day the
 *   admin typed. They name a day, not an instant. Format and compare them by
 *   their UTC parts, never in the server's zone: a US-zoned host would show
 *   the day before.
 * - Instants (`paidAt`, `createdAt`) are real points in time. "What day is
 *   it" for an instant is answered in the owner's zone, the same one Notes
 *   uses (`lib/notes/time.ts`).
 */
export const BUSINESS_TIME_ZONE = NOTES_TIME_ZONE;

const shortCalendar = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const longCalendar = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const shortInstant = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: BUSINESS_TIME_ZONE,
});

/**
 * A date-only value as a calendar date: "Nov 22", or "Nov 22, 2026" with
 * `"long"`. The same on every host, whatever its time zone.
 */
export function formatCalendarDate(date: Date, style: "short" | "long" = "short"): string {
  return (style === "long" ? longCalendar : shortCalendar).format(date);
}

/** "2026-11-22" for a date-only value. */
export function calendarDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** "Oct 4" for an instant, as the day it fell on in the business zone. */
export function formatInstantDay(date: Date): string {
  return shortInstant.format(date);
}

/** The business-zone calendar day at `now`, as "2026-11-22". */
export function businessDayKey(now: Date = new Date()): string {
  return noteCalendarDay(now);
}

/**
 * The business-zone day at `now` in date-only form (UTC midnight), so it can
 * be compared with stored date-only values in a query.
 */
export function businessToday(now: Date = new Date()): Date {
  return new Date(`${businessDayKey(now)}T00:00:00.000Z`);
}

/**
 * The day `count` working days (Monday to Friday) after the business-zone day
 * at `now`, in date-only form. Format it with `timeZone: "UTC"`.
 */
export function addWorkingDays(count: number, now: Date = new Date()): Date {
  const date = businessToday(now);
  for (let added = 0; added < count; ) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return date;
}

/**
 * True once a date-only value's day has ended in the business zone. All
 * through the day itself this is false: something due today is not late.
 */
export function isCalendarDatePast(date: Date, now: Date = new Date()): boolean {
  return calendarDateKey(date) < businessDayKey(now);
}

/** The instant the current month began in the business zone. */
export function businessMonthStart(now: Date = new Date()): Date {
  const start = parseNoteDateTime(`${businessDayKey(now).slice(0, 7)}-01T00:00`);
  // Midnight on the first always exists in this zone; the fallback is unreachable.
  return start ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
