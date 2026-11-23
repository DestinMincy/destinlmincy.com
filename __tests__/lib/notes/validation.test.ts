import assert from "node:assert/strict";
import test from "node:test";

import {
  normaliseTags,
  parseNoteForm,
  slugFromTitle,
  SUMMARY_MAX,
} from "@/lib/notes/validation";

const VALID = {
  title: "Five chores I automate first",
  slug: "five-chores",
  summary: "The repeatable work I hand to an agent first.",
  body: "Some body.",
  tags: "ai-agents",
  intent: "draft",
  when: "now",
  publishAt: "",
};

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

test("a valid draft parses with no errors", () => {
  const { errors, formError, input } = parseNoteForm(form(VALID));
  assert.deepEqual(errors, {});
  assert.equal(formError, undefined);
  assert.equal(input.intent, "draft");
  assert.deepEqual(input.tags, ["ai-agents"]);
});

test("title is required and collapses whitespace and newlines", () => {
  assert.ok(parseNoteForm(form({ ...VALID, title: "   " })).errors.title);
  assert.equal(parseNoteForm(form({ ...VALID, title: " A\r\n  title " })).input.title, "A title");
});

test("slug must be lowercase a-z, 0-9 and hyphens", () => {
  for (const slug of ["Five-Chores", "five_chores", "five chores", "-five", "five-", "five--chores", "é"]) {
    assert.ok(parseNoteForm(form({ ...VALID, slug })).errors.slug, slug);
  }
  for (const slug of ["five-chores", "2026-notes", "a"]) {
    assert.equal(parseNoteForm(form({ ...VALID, slug })).errors.slug, undefined, slug);
  }
  assert.match(parseNoteForm(form({ ...VALID, slug: "" })).errors.slug ?? "", /required/);
});

test("summary is required and at most 160 characters", () => {
  assert.match(parseNoteForm(form({ ...VALID, summary: " " })).errors.summary ?? "", /required/);
  const max = "a".repeat(SUMMARY_MAX);
  assert.equal(parseNoteForm(form({ ...VALID, summary: max })).errors.summary, undefined);
  assert.match(parseNoteForm(form({ ...VALID, summary: max + "a" })).errors.summary ?? "", /160/);
});

test("summary length counts characters the way Postgres does", () => {
  // 160 emoji are 320 UTF-16 units but 160 characters.
  const summary = "\u{1F680}".repeat(SUMMARY_MAX);
  assert.equal(parseNoteForm(form({ ...VALID, summary })).errors.summary, undefined);
});

test("tags are a comma list normalised to lowercase hyphenated strings", () => {
  assert.deepEqual(normaliseTags("AI Agents, business,, Short_Term Rental , ai-agents"), [
    "ai-agents",
    "business",
    "short-term-rental",
  ]);
  assert.deepEqual(normaliseTags(" , "), []);
});

test("body may be empty on a draft but not on publish", () => {
  assert.equal(parseNoteForm(form({ ...VALID, body: "" })).errors.body, undefined);
  assert.ok(parseNoteForm(form({ ...VALID, body: "  ", intent: "publish" })).errors.body);
});

test("body keeps its Markdown and normalises line endings", () => {
  const { input } = parseNoteForm(form({ ...VALID, body: "## Head\r\n\r\nText" }));
  assert.equal(input.body, "## Head\n\nText");
});

test("a scheduled time must be a real date and time", () => {
  const bad = parseNoteForm(form({ ...VALID, when: "schedule", publishAt: "2026-13-01T09:00" }));
  assert.ok(bad.errors.publishAt);
  const good = parseNoteForm(form({ ...VALID, when: "schedule", publishAt: "2026-12-02T09:00" }));
  assert.equal(good.input.chosenAt?.toISOString(), "2026-12-02T14:00:00.000Z");
  const now = parseNoteForm(form({ ...VALID, when: "now", publishAt: "nonsense" }));
  assert.equal(now.errors.publishAt, undefined, "Publish now ignores the date field");
});

test("an unknown intent is a form error, not a silent draft", () => {
  assert.ok(parseNoteForm(form({ ...VALID, intent: "delete" })).formError);
});

test("slugFromTitle suggests a valid slug", () => {
  assert.equal(slugFromTitle("What a chatbot is not, and why!"), "what-a-chatbot-is-not-and-why");
});
