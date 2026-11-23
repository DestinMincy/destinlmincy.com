/**
 * Notes dates (Unit 17 R8). Publish times are stored as UTC instants; the
 * admin enters and reads them as wall-clock time in the owner's time zone
 * (Maryville, Tennessee), so a production server running in UTC still
 * schedules "Dec 2, 9:00 a.m." for 9:00 a.m. Eastern.
 */
export const NOTES_TIME_ZONE = "America/New_York";

const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: NOTES_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

interface WallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function wallParts(date: Date): WallParts {
  const parts: Record<string, number> = {};
  for (const part of partsFormatter.formatToParts(date)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

/** Milliseconds the zone is ahead of UTC at the given instant. */
function zoneOffsetMs(instant: number): number {
  const p = wallParts(new Date(instant));
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Parses a `datetime-local` value ("2026-12-02T09:00") as wall-clock time in
 * NOTES_TIME_ZONE. Returns null for anything that is not a real date and time.
 */
export function parseNoteDateTime(value: string): Date | null {
  const match = WALL_CLOCK.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  if (hour > 23 || minute > 59) return null;

  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(asUtc);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;

  // Two passes settle the offset across a daylight-saving change.
  let instant = asUtc - zoneOffsetMs(asUtc);
  instant = asUtc - zoneOffsetMs(instant);
  return new Date(instant);
}

/** The `datetime-local` value for an instant, in NOTES_TIME_ZONE. */
export function toNoteDateTimeInput(date: Date): string {
  const p = wallParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** The calendar day ("2026-06-15") an instant falls on in NOTES_TIME_ZONE. */
export function noteCalendarDay(date: Date): string {
  const p = wallParts(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

const dayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: NOTES_TIME_ZONE,
  month: "short",
  day: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: NOTES_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

/** "Jun 15" (A29 tables). */
export function formatNoteDay(date: Date): string {
  return dayFormatter.format(date);
}

/** "Dec 2, 9:00 a.m." (A29 Publishes column for a scheduled note). */
export function formatNoteDayTime(date: Date): string {
  const time = timeFormatter
    .format(date)
    .replace(/\s?AM$/, " a.m.")
    .replace(/\s?PM$/, " p.m.");
  return `${dayFormatter.format(date)}, ${time}`;
}

/** "just now", "2 minutes ago", "3 hours ago", then "Nov 18" (A30 Saved). */
export function formatSavedAgo(date: Date, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "1 minute ago" : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  return formatNoteDay(date);
}
