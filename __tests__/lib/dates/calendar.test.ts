// A US zone on purpose: the bugs this guards against only show up when the
// host is not on UTC. Set before anything formats a date.
process.env.TZ = "America/Los_Angeles";

import assert from "node:assert/strict";
import test, { before } from "node:test";

type Calendar = typeof import("@/lib/dates/calendar");
type GateTypes = typeof import("@/lib/payment-gates/types");
type PortalFormat = typeof import("@/components/portal/project/format");
type AdminFormat = typeof import("@/lib/admin/format");
type WorkFormat = typeof import("@/components/admin/work/format");

let calendar: Calendar;
let gates: GateTypes;
let portal: PortalFormat;
let admin: AdminFormat;
let work: WorkFormat;

const utc = (iso: string) => new Date(iso);
/** A date-only value as the forms store it. */
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

before(async () => {
  calendar = await import("@/lib/dates/calendar");
  gates = await import("@/lib/payment-gates/types");
  portal = await import("@/components/portal/project/format");
  admin = await import("@/lib/admin/format");
  work = await import("@/components/admin/work/format");
});

test("the test host is not on UTC", () => {
  assert.notEqual(new Date(2026, 10, 22).getTimezoneOffset(), 0);
  // The server-local reading of a date-only value is the day before here.
  assert.equal(day("2026-11-22").getDate(), 21);
});

test("date-only values format as the calendar date that was typed", () => {
  assert.equal(calendar.formatCalendarDate(day("2026-11-22")), "Nov 22");
  assert.equal(calendar.formatCalendarDate(day("2026-11-22"), "long"), "Nov 22, 2026");
  assert.equal(calendar.formatCalendarDate(day("2027-01-01")), "Jan 1");
  assert.equal(calendar.calendarDateKey(day("2026-11-22")), "2026-11-22");
});

test("every date-only formatter goes through the shared helper", () => {
  const target = day("2026-12-06");
  assert.equal(admin.shortDay(target), "Dec 6");
  assert.equal(work.formatShortDay(target), "Dec 6");
  assert.equal(work.formatLongDay(target), "Dec 6, 2026");
  assert.equal(portal.formatCalendarDate(target), "Dec 6");
  assert.deepEqual(
    portal.trackCaption({
      id: "m",
      title: "Launch",
      status: "PLANNED",
      approvalRequired: false,
      targetDate: target,
      approvedAt: null,
    }),
    { text: "Target Dec 6", strong: false },
  );
});

test("an instant reads as its New York day", () => {
  // 10:00 p.m. Eastern on Oct 4 is already Oct 5 in UTC.
  assert.equal(calendar.formatInstantDay(utc("2026-10-05T02:00:00Z")), "Oct 4");
  assert.equal(calendar.formatInstantDay(utc("2026-10-04T16:00:00Z")), "Oct 4");
});

test("the business day is the New York day", () => {
  // 8:00 p.m. Eastern on Nov 18: UTC has moved on to Nov 19.
  const evening = utc("2026-11-19T01:00:00Z");
  assert.equal(calendar.businessDayKey(evening), "2026-11-18");
  assert.equal(calendar.businessToday(evening).toISOString(), "2026-11-18T00:00:00.000Z");
});

test("working days are counted from the New York day and skip weekends", () => {
  const iso = (now: string) => calendar.addWorkingDays(2, utc(now)).toISOString().slice(0, 10);
  // 8:00 p.m. Eastern on Thursday Nov 26 (already Friday in UTC): Friday, Monday.
  assert.equal(iso("2026-11-27T01:00:00Z"), "2026-11-30");
  // Friday and Saturday both land on Tuesday.
  assert.equal(iso("2026-11-27T15:00:00Z"), "2026-12-01");
  assert.equal(iso("2026-11-28T15:00:00Z"), "2026-12-01");
});

test("the business month starts at New York midnight on the first", () => {
  // EDT (UTC-4) on Oct 1, EST (UTC-5) on Dec 1.
  assert.equal(
    calendar.businessMonthStart(utc("2026-10-20T12:00:00Z")).toISOString(),
    "2026-10-01T04:00:00.000Z",
  );
  assert.equal(
    calendar.businessMonthStart(utc("2026-12-20T12:00:00Z")).toISOString(),
    "2026-12-01T05:00:00.000Z",
  );
  // 11:00 p.m. Eastern on Oct 31 is Nov 1 in UTC but still October here.
  assert.equal(
    calendar.businessMonthStart(utc("2026-11-01T03:00:00Z")).toISOString(),
    "2026-10-01T04:00:00.000Z",
  );
});

test("a date is past only after its day ends in New York", () => {
  const due = day("2026-11-22");
  // 7:30 p.m. Eastern the evening before: the old UTC comparison said overdue.
  assert.equal(calendar.isCalendarDatePast(due, utc("2026-11-22T00:30:00Z")), false);
  // Noon on the due date.
  assert.equal(calendar.isCalendarDatePast(due, utc("2026-11-22T17:00:00Z")), false);
  // 11:59 p.m. Eastern on the due date.
  assert.equal(calendar.isCalendarDatePast(due, utc("2026-11-23T04:59:00Z")), false);
  // Midnight Eastern: the due day is over.
  assert.equal(calendar.isCalendarDatePast(due, utc("2026-11-23T05:00:00Z")), true);
});

test("a payment gate is overdue only after its due day ends in New York", () => {
  const dueDate = day("2026-11-22");
  const onTheDay = utc("2026-11-22T23:00:00Z");
  const after = utc("2026-11-23T05:00:00Z");
  assert.equal(gates.isPaymentGateOverdue({ status: "ATTACHED", dueDate }, onTheDay), false);
  assert.equal(gates.isPaymentGateOverdue({ status: "ATTACHED", dueDate }, after), true);
  assert.equal(gates.isPaymentGateOverdue({ status: "PENDING", dueDate }, after), true);
  assert.equal(gates.isPaymentGateOverdue({ status: "PAID", dueDate }, after), false);
  assert.equal(gates.isPaymentGateOverdue({ status: "WAIVED", dueDate }, after), false);
  assert.equal(gates.isPaymentGateOverdue({ status: "ATTACHED", dueDate: null }, after), false);
});

test("paidAt is stamped on entering PAID, kept while PAID, cleared on leaving", () => {
  const now = utc("2026-11-23T15:00:00Z");
  const earlier = utc("2026-10-04T15:00:00Z");
  assert.equal(gates.nextPaidAt(null, "PAID", now), now);
  assert.equal(gates.nextPaidAt(null, "PENDING", now), null);
  assert.equal(gates.nextPaidAt({ status: "ATTACHED", paidAt: null }, "PAID", now), now);
  assert.equal(gates.nextPaidAt({ status: "PAID", paidAt: earlier }, "PAID", now), earlier);
  assert.equal(gates.nextPaidAt({ status: "PAID", paidAt: null }, "PAID", now), now);
  assert.equal(gates.nextPaidAt({ status: "PAID", paidAt: earlier }, "ATTACHED", now), null);
  assert.equal(gates.nextPaidAt({ status: "PAID", paidAt: earlier }, "WAIVED", now), null);
});
