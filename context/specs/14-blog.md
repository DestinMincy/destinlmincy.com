# Unit 14: Blog

> **Superseded in part by Unit 17 (data change 3).** Posts are no longer repo-managed. They are `Note` rows in the database, written and published from `/admin/notes` (A29 to A31), so publishing needs no commit or deploy. The two original Markdown posts were imported by migration `20261122140000_add_notes` and `content/blog/` was deleted. Unchanged: the `/blog` and `/blog/[slug]` URLs, the RSS feed at `/blog/feed.xml`, sitemap entries, per-post metadata, and the remark pipeline in `lib/blog.ts`. Public pages show only notes with `status = PUBLISHED` and `publishedAt <= now`, rendered per request so a scheduled note appears on the first request after its time. The Content Model section below is historical. See `context/specs/17-site-redesign.md`.

## Goal

Add a public blog with repo-managed posts, SEO metadata, sitemap participation, and RSS.

## Design

Blog pages should be more readable than decorative. Keep brand alignment through typography, color, and header/footer, but prioritize article legibility.

## Implementation

### Content Model

- Choose Markdown or MDX before implementation.
- Store posts under `content/blog/`.
- Require frontmatter: title, description, date, slug, tags if used, and Open Graph fields.

### Routes

- Add `/blog`.
- Add `/blog/[slug]`.
- Add not-found behavior for invalid slugs.

### Feeds And Metadata

- Add RSS feed.
- Add sitemap integration.
- Add per-post metadata and Open Graph support.

## Dependencies

- Next.js foundation.
- Markdown/MDX parser selected during implementation.
- RSS generation package if not implemented through framework utilities.

## Verify When Done

- [ ] Blog index lists posts in reverse chronological order.
- [ ] Individual post pages render metadata and content.
- [ ] Invalid slug returns a proper not-found response.
- [ ] RSS feed includes published posts.
- [ ] Sitemap includes blog routes.
