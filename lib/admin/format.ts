import { BUSINESS_TIME_ZONE, formatCalendarDate, formatInstantDay } from "@/lib/dates/calendar";

/** Admin display formats (A01 to A05, search). Instants read as New York days. */

const longDay = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: BUSINESS_TIME_ZONE,
});

/** "Nov 13" for a stored timestamp (createdAt, updatedAt), as its New York day. */
export function shortDate(date: Date): string {
  return formatInstantDay(date);
}

/** "Nov 20" for a date-only field stored at UTC midnight (targetDate, dueDate). */
export function shortDay(date: Date): string {
  return formatCalendarDate(date);
}

/** "Tuesday, November 18" (Today heading): the New York day at that instant. */
export function longDate(date: Date): string {
  return longDay.format(date);
}

/** "2 h ago" style age for the Signals panel. */
export function relativeAge(date: Date, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

/** First word of a contact name, for "Waiting on Sam". */
export function firstName(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first : null;
}
