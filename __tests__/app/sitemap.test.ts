import assert from "node:assert/strict";
import test, { before, mock } from "node:test";

import { neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { site } from "@/lib/site";

const publishedAt = new Date("2026-12-03T02:30:00Z");

neutraliseServerOnly();
mock.module("@/lib/blog", {
  namedExports: { getAllPosts: async () => [{ slug: "introducing-elatum", publishedAt }] },
});

let sitemap: typeof import("@/app/sitemap").default;
let robots: typeof import("@/app/robots").default;

before(async () => {
  sitemap = (await import("@/app/sitemap")).default;
  robots = (await import("@/app/robots")).default;
});

test("the sitemap lists the static pages without a made-up lastModified, then the posts", async () => {
  const entries = await sitemap();
  assert.deepEqual(entries[0], { url: site.url, changeFrequency: "weekly", priority: 1 });
  assert.deepEqual(
    entries.map((e) => e.url.slice(site.url.length)),
    [
      "",
      "/about",
      "/services",
      "/work",
      "/work/copper-ink",
      "/work/elatum",
      "/contact",
      "/blog",
      "/terms",
      "/privacy",
      "/blog/introducing-elatum",
    ],
  );
  assert.ok(entries.slice(0, -1).every((e) => !("lastModified" in e)));
  assert.deepEqual(entries.at(-1), {
    url: `${site.url}/blog/introducing-elatum`,
    lastModified: publishedAt,
    changeFrequency: "monthly",
    priority: 0.7,
  });
});

test("robots points at the sitemap on the site URL", () => {
  assert.equal(robots().sitemap, `${site.url}/sitemap.xml`);
});
