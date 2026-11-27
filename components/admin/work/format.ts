import { formatCalendarDate } from "@/lib/dates/calendar";
import { formatPaymentGateAmount } from "@/lib/payment-gates/types";

/** Display helpers for the work pages (A06 to A14). Dates are stored as UTC days. */

/** "Oct 2" (tables). */
export function formatShortDay(date: Date): string {
  return formatCalendarDate(date);
}

/** "Sep 22, 2026" (detail panels). */
export function formatLongDay(date: Date): string {
  return formatCalendarDate(date, "long");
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

/**
 * Payment-dependency options for a milestone form: the gates of this project
 * and the relationship-level gates (no project). The server rejects any other.
 */
export function milestoneGateOptions(
  gates: {
    id: string;
    label: string;
    amount: Parameters<typeof formatPaymentGateAmount>[0];
    currency: string;
    projectId: string | null;
  }[],
  projectId: string,
): { id: string; label: string }[] {
  return gates
    .filter((gate) => gate.projectId === null || gate.projectId === projectId)
    .map((gate) => ({
      id: gate.id,
      label: gateWithAmount(
        gate.label,
        formatPaymentGateAmount(gate.amount, gate.currency),
      ),
    }));
}
