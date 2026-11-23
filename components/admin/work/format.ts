/** Display helpers for the work pages (A06 to A14). Dates are stored as UTC days. */

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const longDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "Oct 2" (tables). */
export function formatShortDay(date: Date): string {
  return shortDate.format(date);
}

/** "Sep 22, 2026" (detail panels). */
export function formatLongDay(date: Date): string {
  return longDate.format(date);
}

/**
 * A URL as the A06 table shows it: no protocol, no trailing slash, and long
 * paths folded to "host/.../last".
 */
export function displayUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length >= 2) {
      return `${url.host}/…/${segments[segments.length - 1]}`;
    }
    return `${url.host}${segments.length ? `/${segments[0]}` : ""}`;
  } catch {
    return raw.replace(/^https?:\/\//, "").replace(/\/$/, "");
  }
}

/** First name for "Waiting on Sam ..." copy. */
export function firstName(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first : null;
}

/** "Milestone 2, $2,400.00": a payment gate as the milestone pages name it. */
export function gateWithAmount(label: string, amount: string | null): string {
  return amount ? `${label}, ${amount}` : label;
}
