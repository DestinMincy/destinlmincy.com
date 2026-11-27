import { cache } from "react";
import { remark } from "remark";
import html from "remark-html";

import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import { publicNoteWhere } from "@/lib/notes/rules";
import { noteCalendarDay } from "@/lib/notes/time";
import { isValidSlug, readMinutes, wordCount } from "@/lib/notes/validation";

/**
 * Public Notes (the blog at /blog). Since Unit 17 R8 the posts live in the
 * `notes` table instead of `content/blog/*.md`. Only PUBLISHED notes whose
 * publishedAt has passed are returned, compared against the request time, so
 * a scheduled note appears on the first request after its time with no cron.
 *
 * Lists (index, feed, sitemap, previous/next) read summaries: no body and no
 * Markdown rendering. Only the article page renders a body.
 */
export interface BlogPostSummary {
  slug: string;
  title: string;
  description: string;
  /** Calendar day of publishedAt ("2026-06-15") in the Notes time zone. */
  date: string;
  /** The publish instant itself (the feed's pubDate, the sitemap's lastModified). */
  publishedAt: Date;
  tags?: string[];
}

export interface BlogPost extends BlogPostSummary {
  /** Whole minutes to read the body. */
  minutes: number;
  contentHtml: string;
}

/**
 * Markdown to HTML. The admin editor's Preview calls this same function, so
 * what is previewed is what ships. remark-html sanitizes its output.
 */
export async function renderMarkdown(markdown: string): Promise<string> {
  const processed = await remark().use(html).process(markdown);
  return processed.toString();
}

const SUMMARY_SELECT = {
  slug: true,
  title: true,
  summary: true,
  tags: true,
  publishedAt: true,
} as const satisfies Prisma.NoteSelect;

const NEWEST_FIRST = [
  { publishedAt: "desc" },
  { slug: "asc" },
] satisfies Prisma.NoteOrderByWithRelationInput[];

interface SummaryRow {
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  publishedAt: Date | null;
}

function toSummary(row: SummaryRow): BlogPostSummary {
  // publicNoteWhere guarantees publishedAt is set.
  const publishedAt = row.publishedAt ?? new Date(0);
  return {
    slug: row.slug,
    title: row.title,
    description: row.summary,
    date: noteCalendarDay(publishedAt),
    publishedAt,
    tags: row.tags.length > 0 ? row.tags : undefined,
  };
}

/**
 * One public post with its rendered body. Wrapped in React `cache`, so
 * `generateMetadata` and the page share one read and one render per request.
 * Slugs arrive from the URL, so anything that is not a valid note slug is
 * refused without a query.
 */
export const getPostBySlug = cache(async (slug: string): Promise<BlogPost | null> => {
  if (!isValidSlug(slug)) return null;

  const row = await prisma.note.findFirst({
    where: { slug, ...publicNoteWhere(new Date()) },
    select: { ...SUMMARY_SELECT, body: true },
  });
  if (!row) return null;
  return {
    ...toSummary(row),
    minutes: readMinutes(wordCount(row.body)),
    contentHtml: await renderMarkdown(row.body),
  };
});

/** Every public post, newest first, without its body. */
export async function getAllPosts(): Promise<BlogPostSummary[]> {
  const rows = await prisma.note.findMany({
    where: publicNoteWhere(new Date()),
    orderBy: NEWEST_FIRST,
    select: SUMMARY_SELECT,
  });
  return rows.map(toSummary);
}

/** The /blog index: every public post with its reading time. The body is read only to count words. */
export async function getAllPostsWithMinutes(): Promise<(BlogPostSummary & { minutes: number })[]> {
  const rows = await prisma.note.findMany({
    where: publicNoteWhere(new Date()),
    orderBy: NEWEST_FIRST,
    select: { ...SUMMARY_SELECT, body: true },
  });
  return rows.map((row) => ({ ...toSummary(row), minutes: readMinutes(wordCount(row.body)) }));
}
