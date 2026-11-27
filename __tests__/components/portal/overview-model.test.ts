import assert from "node:assert/strict";
import test from "node:test";

import { formatLastUpdate, greeting } from "@/components/portal/overview/model";
import { trackCaption } from "@/components/portal/project/format";

/**
 * Portal times are read in the business zone (America/New_York), whatever
 * zone the server runs in. Every instant below is on a different calendar day
 * in UTC than in New York, so a server-zone reading fails on a UTC host.
 */

test("the greeting follows the hour in New York", () => {
  // 00:30 UTC on Nov 14 is 7:30 p.m. on Nov 13 in New York.
  assert.equal(greeting(new Date("2026-11-14T00:30:00Z")), "Good evening");
  assert.equal(greeting(new Date("2026-11-14T13:00:00Z")), "Good morning");
  assert.equal(greeting(new Date("2026-11-14T17:00:00Z")), "Good afternoon");
  // Midnight in New York is still morning, not hour 24.
  assert.equal(greeting(new Date("2026-11-14T05:00:00Z")), "Good morning");
});

test("the last update reads today and yesterday as New York days", () => {
  const now = new Date("2026-11-14T01:00:00Z"); // 8:00 p.m. Nov 13 in New York

  assert.equal(formatLastUpdate(new Date("2026-11-13T19:14:00Z"), now), "today, 2:14 p.m.");
  // UTC calls this "today" too; in New York it was the evening before.
  assert.equal(
    formatLastUpdate(new Date("2026-11-13T02:05:00Z"), now),
    "yesterday, 9:05 p.m.",
  );
  assert.equal(formatLastUpdate(new Date("2026-11-12T02:05:00Z"), now), "Nov 11");
});

test("yesterday survives the 25-hour day when clocks go back", () => {
  // 11:30 p.m. on Nov 1, 2026 in New York, the day daylight time ends.
  const now = new Date("2026-11-02T04:30:00Z");

  assert.equal(
    formatLastUpdate(new Date("2026-10-31T16:00:00Z"), now),
    "yesterday, 12:00 p.m.",
  );
});

test("an approval is dated by its New York day", () => {
  const caption = trackCaption({
    id: "ms-1",
    title: "Discovery",
    status: "APPROVED",
    approvalRequired: true,
    targetDate: null,
    // 8:30 p.m. on Nov 13 in New York.
    approvedAt: new Date("2026-11-14T01:30:00Z"),
  });

  assert.equal(caption.text, "Approved Nov 13");
});
