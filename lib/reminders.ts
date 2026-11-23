/**
 * The reminder rule behind admin Today's "Waiting on clients" (Unit 17 R6):
 * one Resend, Send reminder or Nudge per 24 hours, and the second line that
 * says how often the client has been reminded. Pure, so the server action,
 * Today, A04 and A15 all apply the same rule.
 */

/** A reminder can be sent again this long after the last one. */
export const REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/** True while the last reminder is less than 24 hours old. */
export function reminderCoolingDown(
  lastReminderAt: Date | null,
  now: Date = new Date(),
): boolean {
  return lastReminderAt !== null && now.getTime() - lastReminderAt.getTime() < REMINDER_COOLDOWN_MS;
}

/** The oldest `lastReminderAt` that allows another reminder at `now`. */
export function reminderCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - REMINDER_COOLDOWN_MS);
}

export interface ReminderState {
  reminderCount: number;
  lastReminderAt: Date | null;
}

const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

/**
 * "Resent today", or "Resent 2 times, last on Nov 15". Deposits and payment
 * gates read "Reminded ..." instead. Null when no reminder was ever sent.
 */
export function reminderLine(
  verb: "Resent" | "Reminded",
  state: ReminderState,
  now: Date = new Date(),
): string | null {
  if (state.reminderCount < 1 || !state.lastReminderAt) return null;
  if (sameDay(state.lastReminderAt, now)) return `${verb} today`;
  const times = state.reminderCount === 1 ? "1 time" : `${state.reminderCount} times`;
  return `${verb} ${times}, last on ${monthDay.format(state.lastReminderAt)}`;
}
