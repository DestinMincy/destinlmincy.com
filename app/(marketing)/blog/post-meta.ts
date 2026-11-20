import type { BlogPost } from "@/lib/blog";

const postDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
});

/** Post dates are calendar days ("2026-06-15"); noon avoids a timezone day shift. */
export function formatPostDate(date: string): string {
  return postDateFormatter.format(new Date(date + "T12:00:00"));
}

/** Whole minutes at about 220 words a minute, never less than one. */
export function readingMinutes(post: BlogPost): number {
  const text = (post.contentHtml ?? "").replace(/<[^>]+>/g, " ");
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

/** Short label for crumbs and prev/next links: the title up to its first colon. */
export function shortTitle(title: string): string {
  const colon = title.indexOf(":");
  return colon > 0 ? title.slice(0, colon) : title;
}
