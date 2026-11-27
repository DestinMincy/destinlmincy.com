import { remark } from "remark";
import html from "remark-html";

import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import { publicNoteWhere } from "@/lib/notes/rules";
import { noteCalendarDay } from "@/lib/notes/time";

/**
 * Public Notes (the blog at /blog). Since Unit 17 R8 the posts live in the
 * `notes` table instead of `content/blog/*.md`; the remark pipeline and the
 * shapes below are unchanged. Only PUBLISHED notes whose publishedAt has
 * passed are returned, compared against the request time, so a scheduled
 * note appears on the first request after its time with no cron.
 */
export interface BlogPost {
  slug: string;
  title: string;
  description: string;
  /** Calendar day of publishedAt ("2026-06-15") in the Notes time zone. */
  date: string;
  /** The publish instant itself (the feed's pubDate). */
  publishedAt: Date;
  tags?: string[];
  contentHtml?: string;
}

/**
 * Markdown to HTML. The admin editor's Preview calls this same function, so
 * what is previewed is what ships. remark-html sanitizes its output.
 */
export async function renderMarkdown(markdown: string): Promise<string> {
  const processed = await remark().use(html).process(markdown);
  return processed.toString();
}

/**
 * Slugs arrive from the URL, so they are untrusted input. Only plain
 * kebab/snake-case tokens are looked up.
 */
function isSafeSlug(slug: string): boolean {
  return /^[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*$/.test(slug);
}

const POST_SELECT = {
  slug: true,
  title: true,
  summary: true,
  body: true,
  tags: true,
  publishedAt: true,
} as const satisfies Prisma.NoteSelect;

interface PostRow {
  slug: string;
  title: string;
  summary: string;
  body: string;
  tags: string[];
  publishedAt: Date | null;
}

async function toBlogPost(row: PostRow): Promise<BlogPost> {
  // publicNoteWhere guarantees publishedAt is set.
  const publishedAt = row.publishedAt ?? new Date(0);
  return {
    slug: row.slug,
    title: row.title,
    description: row.summary,
    date: noteCalendarDay(publishedAt),
    publishedAt,
    tags: row.tags.length > 0 ? row.tags : undefined,
    contentHtml: await renderMarkdown(row.body),
  };
}

export async function getPostBySlug(slug: string): Promise<BlogPost | null> {
  if (!isSafeSlug(slug)) return null;

  const row = await prisma.note.findFirst({
    where: { slug, ...publicNoteWhere(new Date()) },
    select: POST_SELECT,
  });
  return row ? toBlogPost(row) : null;
}

/** Every public post, newest first. */
export async function getAllPosts(): Promise<BlogPost[]> {
  const rows = await prisma.note.findMany({
    where: publicNoteWhere(new Date()),
    orderBy: [{ publishedAt: "desc" }, { slug: "asc" }],
    select: POST_SELECT,
  });
  return Promise.all(rows.map(toBlogPost));
}
