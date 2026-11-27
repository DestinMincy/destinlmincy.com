const postDateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
});

/** Post dates are calendar days ("2026-06-15"); noon avoids a timezone day shift. */
export function formatPostDate(date: string): string {
  return postDateFormatter.format(new Date(date + "T12:00:00"));
}

/** Short label for crumbs and prev/next links: the title up to its first colon. */
export function shortTitle(title: string): string {
  const colon = title.indexOf(":");
  return colon > 0 ? title.slice(0, colon) : title;
}
