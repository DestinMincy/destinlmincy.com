import assert from "node:assert/strict";
import test, { before, beforeEach, mock } from "node:test";

import { neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { argsOf, prismaModel, resetModels } from "@/__tests__/helpers/prisma-mock";

const note = prismaModel("findFirst", "findMany");

neutraliseServerOnly();
mock.module("@/lib/db/client", { namedExports: { prisma: { note } } });

type Blog = typeof import("@/lib/blog");
let getAllPosts: Blog["getAllPosts"];
let getAllPostsWithMinutes: Blog["getAllPostsWithMinutes"];
let getPostBySlug: Blog["getPostBySlug"];
let renderMarkdown: Blog["renderMarkdown"];

const ROW = {
  slug: "agents-as-a-service-explained",
  title: "What Is Agents-as-a-Service",
  summary: "AI agents are more than chatbots.",
  body: "Intro paragraph.\n\n## What a chatbot is not\n\nA chatbot responds.",
  tags: ["ai-agents", "business"],
  publishedAt: new Date("2026-06-15T12:00:00Z"),
};

before(async () => {
  ({ getAllPosts, getAllPostsWithMinutes, getPostBySlug, renderMarkdown } = await import("@/lib/blog"));
});

beforeEach(() => {
  resetModels(note);
});

/** The where clause a public read sent, with `now` checked and stripped. */
function publicWhere(where: Record<string, unknown>, before: number, after: number) {
  const publishedAt = where.publishedAt as { lte: Date };
  assert.ok(publishedAt.lte instanceof Date, "publishedAt.lte should be the request time");
  assert.ok(publishedAt.lte.getTime() >= before && publishedAt.lte.getTime() <= after);
  return { ...where, publishedAt: "<now>" };
}

test("getPostBySlug reads only a published note whose publishedAt has passed", async () => {
  note.findFirst.mock.mockImplementation(async () => ROW);
  const start = Date.now();
  const post = await getPostBySlug(ROW.slug);
  const end = Date.now();

  const { where } = argsOf(note.findFirst);
  assert.deepEqual(publicWhere(where, start, end), {
    slug: ROW.slug,
    status: "PUBLISHED",
    publishedAt: "<now>",
  });

  assert.ok(post);
  assert.equal(post.slug, ROW.slug);
  assert.equal(post.title, ROW.title);
  assert.equal(post.description, ROW.summary);
  assert.equal(post.date, "2026-06-15");
  assert.equal(post.publishedAt, ROW.publishedAt);
  assert.equal(post.minutes, 1);
  assert.deepEqual(post.tags, ["ai-agents", "business"]);
  assert.match(post.contentHtml, /<h2>What a chatbot is not<\/h2>/);
  assert.match(post.contentHtml, /<p>Intro paragraph\.<\/p>/);
});

test("getPostBySlug returns null when no public note matches", async () => {
  note.findFirst.mock.mockImplementation(async () => null);
  assert.equal(await getPostBySlug("no-such-post"), null);
});

test("getPostBySlug refuses unsafe slugs without querying", async () => {
  for (const slug of ["../../README", "../README", "/etc/passwd", "", "a b", "a--", "A_b"]) {
    assert.equal(await getPostBySlug(slug), null, `${JSON.stringify(slug)} should be refused`);
  }
  assert.equal(note.findFirst.mock.calls.length, 0);
});

test("getAllPosts lists public notes newest first, without reading or rendering a body", async () => {
  const { body: _body, ...SUMMARY } = ROW;
  note.findMany.mock.mockImplementation(async () => [
    SUMMARY,
    { ...SUMMARY, slug: "introducing-elatum", publishedAt: new Date("2026-05-01T12:00:00Z"), tags: [] },
  ]);
  const start = Date.now();
  const posts = await getAllPosts();
  const end = Date.now();

  const args = argsOf(note.findMany);
  assert.deepEqual(publicWhere(args.where, start, end), {
    status: "PUBLISHED",
    publishedAt: "<now>",
  });
  assert.deepEqual(args.orderBy, [{ publishedAt: "desc" }, { slug: "asc" }]);
  assert.deepEqual(args.select, {
    slug: true,
    title: true,
    summary: true,
    tags: true,
    publishedAt: true,
  });
  assert.ok(!("contentHtml" in posts[0]));

  assert.deepEqual(
    posts.map((p) => [p.slug, p.date]),
    [
      ["agents-as-a-service-explained", "2026-06-15"],
      ["introducing-elatum", "2026-05-01"],
    ],
  );
  assert.equal(posts[1].tags, undefined, "an empty tag list reads as no tags");
});

test("getAllPostsWithMinutes reads the body only to count words", async () => {
  note.findMany.mock.mockImplementation(async () => [
    { ...ROW, body: Array.from({ length: 660 }, () => "word").join(" ") },
  ]);
  const posts = await getAllPostsWithMinutes();
  assert.equal(argsOf(note.findMany).select.body, true);
  assert.equal(posts[0].minutes, 3);
  assert.ok(!("body" in posts[0]) && !("contentHtml" in posts[0]));
});

test("dates are the publish day in the Notes time zone, not UTC", async () => {
  // 02:30 UTC on Dec 3 is 9:30 p.m. on Dec 2 in New York.
  note.findFirst.mock.mockImplementation(async () => ({
    ...ROW,
    publishedAt: new Date("2026-12-03T02:30:00Z"),
  }));
  const post = await getPostBySlug(ROW.slug);
  assert.equal(post?.date, "2026-12-02");
});

test("renderMarkdown is the remark pipeline and strips raw HTML", async () => {
  const out = await renderMarkdown("**bold** and <script>alert(1)</script>");
  assert.match(out, /<strong>bold<\/strong>/);
  assert.doesNotMatch(out, /<script>/);
});

test("renderMarkdown keeps an uploaded image with its app URL and alt text", async () => {
  const out = await renderMarkdown(
    "![A kitchen calendar](/media/notes/0123456789abcdef0123456789abcdef.png)",
  );
  assert.match(
    out,
    /<img src="\/media\/notes\/0123456789abcdef0123456789abcdef\.png" alt="A kitchen calendar">/,
  );
});

test("renderMarkdown image sources: relative, http and https only", async () => {
  // Unit 17 allows absolute image URLs, so http(s) stays.
  assert.match(
    await renderMarkdown("![x](https://example.com/a.png)"),
    /<img src="https:\/\/example\.com\/a\.png" alt="x">/,
  );
  for (const src of [
    "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    "javascript:alert(1)",
    "vbscript:x",
    "file:///etc/passwd",
  ]) {
    const out = await renderMarkdown(`![x](${src})`);
    assert.doesNotMatch(out, /src=/, src);
  }
});

test("renderMarkdown drops raw HTML images and event handlers", async () => {
  const out = await renderMarkdown(
    '<img src="/media/notes/x.png" onerror="alert(1)">\n\ntext <img src=x onerror=alert(1)> more',
  );
  assert.doesNotMatch(out, /<img/);
  assert.doesNotMatch(out, /onerror/);
});
