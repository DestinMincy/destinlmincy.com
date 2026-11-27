import assert from "node:assert/strict";
import test, { before, mock } from "node:test";

import { neutraliseServerOnly } from "@/__tests__/helpers/mock-package";

const POSTS = [
  {
    slug: "cdata",
    title: "Closing ]]> early & <b>",
    description: "A ]]> in the summary",
    date: "2026-12-02",
    // 9:30 p.m. Eastern on Dec 2.
    publishedAt: new Date("2026-12-03T02:30:00Z"),
    tags: ["a]]>b"],
  },
];

neutraliseServerOnly();
mock.module("@/lib/blog", { namedExports: { getAllPosts: async () => POSTS } });

let GET: typeof import("@/app/(marketing)/blog/feed.xml/route").GET;

before(async () => {
  ({ GET } = await import("@/app/(marketing)/blog/feed.xml/route"));
});

test("the feed splits ']]>' so no CDATA section ends early", async () => {
  const xml = await (await GET()).text();
  assert.ok(xml.includes("<title><![CDATA[Closing ]]]]><![CDATA[> early & <b>]]></title>"));
  assert.ok(xml.includes("<description><![CDATA[A ]]]]><![CDATA[> in the summary]]></description>"));
  assert.ok(xml.includes("<category><![CDATA[a]]]]><![CDATA[>b]]></category>"));
  // Every "]]>" left is a real section end: a tag or a reopened section follows.
  for (const match of xml.matchAll(/\]\]>(.)/g)) assert.equal(match[1], "<");
});

test("pubDate is the real publish instant", async () => {
  const xml = await (await GET()).text();
  assert.ok(xml.includes("<pubDate>Thu, 03 Dec 2026 02:30:00 GMT</pubDate>"));
});
