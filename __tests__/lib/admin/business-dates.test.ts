// A UTC host on purpose (production runs on UTC): from about 7 p.m. Eastern
// the server's own day is already tomorrow. Set before anything formats a date.
process.env.TZ = "UTC";

import assert from "node:assert/strict";
import test, { before } from "node:test";

type Format = typeof import("@/lib/admin/format");
type Reminders = typeof import("@/lib/reminders");
let format: Format;
let reminders: Reminders;

before(async () => {
  format = await import("@/lib/admin/format");
  reminders = await import("@/lib/reminders");
});

// 01:30 UTC on Nov 14 is 8:30 p.m. on Friday Nov 13 in New York.
const evening = new Date("2026-11-14T01:30:00Z");

test("admin instants read as New York days on a UTC host", () => {
  assert.equal(format.shortDate(evening), "Nov 13");
  assert.equal(format.longDate(evening), "Friday, November 13");
});

test("reminderLine counts 'today' and the last date in New York", () => {
  // Sent at 11 p.m. Eastern on Nov 13 (04:00 UTC Nov 14).
  const sent = new Date("2026-11-14T04:00:00Z");
  const state = { reminderCount: 2, lastReminderAt: sent };
  // 11:30 p.m. Eastern the same evening: still today.
  assert.equal(
    reminders.reminderLine("Resent", state, new Date("2026-11-14T04:30:00Z")),
    "Resent today",
  );
  // 10 a.m. Eastern on Nov 14: the same UTC day, but the next New York day.
  assert.equal(
    reminders.reminderLine("Reminded", state, new Date("2026-11-14T15:00:00Z")),
    "Reminded 2 times, last on Nov 13",
  );
  assert.equal(reminders.reminderLine("Resent", { reminderCount: 0, lastReminderAt: null }), null);
});
