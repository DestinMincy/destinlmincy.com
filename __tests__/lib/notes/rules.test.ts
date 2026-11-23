import assert from "node:assert/strict";
import test from "node:test";

import {
  noteDisplayStatus,
  noteFilterWhere,
  parseNoteFilter,
  publicNoteWhere,
  resolvePublishedAt,
  slugChangeError,
} from "@/lib/notes/rules";
import {
  formatNoteDayTime,
  noteCalendarDay,
  parseNoteDateTime,
  toNoteDateTimeInput,
} from "@/lib/notes/time";

const NOW = new Date("2026-11-23T15:00:00Z");
const PAST = new Date("2026-06-15T12:00:00Z");
const FUTURE = new Date("2026-12-02T14:00:00Z");

test("Scheduled rule: a PUBLISHED note with a future publishedAt reads as Scheduled", () => {
  assert.equal(noteDisplayStatus({ status: "PUBLISHED", publishedAt: FUTURE }, NOW), "SCHEDULED");
  assert.equal(noteDisplayStatus({ status: "PUBLISHED", publishedAt: PAST }, NOW), "PUBLISHED");
  assert.equal(noteDisplayStatus({ status: "PUBLISHED", publishedAt: NOW }, NOW), "PUBLISHED");
});

test("Scheduled rule: a draft is a draft whatever its date", () => {
  assert.equal(noteDisplayStatus({ status: "DRAFT", publishedAt: null }, NOW), "DRAFT");
  assert.equal(noteDisplayStatus({ status: "DRAFT", publishedAt: FUTURE }, NOW), "DRAFT");
  assert.equal(noteDisplayStatus({ status: "DRAFT", publishedAt: PAST }, NOW), "DRAFT");
});

test("a scheduled note goes live once its time passes, with no write", () => {
  const note = { status: "PUBLISHED" as const, publishedAt: FUTURE };
  assert.equal(noteDisplayStatus(note, NOW), "SCHEDULED");
  assert.equal(noteDisplayStatus(note, new Date(FUTURE.getTime() + 1)), "PUBLISHED");
});

test("public filter: only PUBLISHED notes with publishedAt at or before now", () => {
  assert.deepEqual(publicNoteWhere(NOW), { status: "PUBLISHED", publishedAt: { lte: NOW } });
});

test("admin filters split PUBLISHED notes on publishedAt", () => {
  assert.deepEqual(noteFilterWhere("all", NOW), {});
  assert.deepEqual(noteFilterWhere("drafts", NOW), { status: "DRAFT" });
  assert.deepEqual(noteFilterWhere("scheduled", NOW), {
    status: "PUBLISHED",
    publishedAt: { gt: NOW },
  });
  assert.deepEqual(noteFilterWhere("published", NOW), publicNoteWhere(NOW));
});

test("parseNoteFilter falls back to all for anything unknown", () => {
  assert.equal(parseNoteFilter("drafts"), "drafts");
  assert.equal(parseNoteFilter(["scheduled", "drafts"]), "scheduled");
  assert.equal(parseNoteFilter("DRAFTS"), "all");
  assert.equal(parseNoteFilter(undefined), "all");
  assert.equal(parseNoteFilter("bogus"), "all");
});

test("slug lock: editable while DRAFT, locked once PUBLISHED", () => {
  assert.equal(slugChangeError({ status: "DRAFT", slug: "old" }, "new"), null);
  assert.equal(slugChangeError({ status: "PUBLISHED", slug: "old" }, "old"), null);
  assert.match(slugChangeError({ status: "PUBLISHED", slug: "old" }, "new") ?? "", /locked/);
});

test("publishing with no date sets publishedAt to now", () => {
  assert.equal(resolvePublishedAt("publish", "now", null, NOW), NOW);
  assert.equal(resolvePublishedAt("publish", "schedule", null, NOW), NOW);
  assert.equal(resolvePublishedAt("publish", "now", FUTURE, NOW), NOW, "Publish now ignores a date");
  assert.equal(resolvePublishedAt("publish", "schedule", FUTURE, NOW), FUTURE);
});

test("a draft keeps a chosen date as its plan and no date otherwise", () => {
  assert.equal(resolvePublishedAt("draft", "now", FUTURE, NOW), null);
  assert.equal(resolvePublishedAt("draft", "schedule", null, NOW), null);
  assert.equal(resolvePublishedAt("draft", "schedule", FUTURE, NOW), FUTURE);
});

test("publish times are wall-clock in New York, across daylight saving", () => {
  // EST (UTC-5) in December, EDT (UTC-4) in June.
  assert.equal(parseNoteDateTime("2026-12-02T09:00")?.toISOString(), "2026-12-02T14:00:00.000Z");
  assert.equal(parseNoteDateTime("2026-06-15T08:00")?.toISOString(), "2026-06-15T12:00:00.000Z");
  assert.equal(toNoteDateTimeInput(new Date("2026-12-02T14:00:00Z")), "2026-12-02T09:00");
  assert.equal(formatNoteDayTime(new Date("2026-12-02T14:00:00Z")), "Dec 2, 9:00 a.m.");
  assert.equal(noteCalendarDay(new Date("2026-12-03T02:30:00Z")), "2026-12-02");
});

test("parseNoteDateTime rejects anything that is not a real date and time", () => {
  for (const value of ["", "2026-12-02", "2026-02-30T09:00", "2026-12-02T25:00", "tomorrow"]) {
    assert.equal(parseNoteDateTime(value), null, value);
  }
});
