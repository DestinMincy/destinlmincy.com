# Unit 14: Blog

> **Superseded in part by Unit 17 (data change 3).** Posts are no longer repo-managed. They are `Note` rows in the database, written and published from `/admin/notes` (A29 to A31), so publishing needs no commit or deploy. The two original Markdown posts were imported by migration `20261122140000_add_notes` and `content/blog/` was deleted. Unchanged: the `/blog` and `/blog/[slug]` URLs, the RSS feed at `/blog/feed.xml`, sitemap entries, per-post metadata, and the remark pipeline in `lib/blog.ts`. Public pages show only notes with `status = PUBLISHED` and `publishedAt <= now`, rendered per request so a scheduled note appears on the first request after its time. The Content Model section below is historical. See `context/specs/17-site-redesign.md`.

> **Image uploads (Unit 17, owner-approved).** The Notes editor uploads images. Rules:
>
> - Storage: the existing private bucket (`S3_PRIVATE_BUCKET`), SSE-S3, keys `notes/<32 random hex>.<png|jpg|webp|avif>`. No new AWS resources, no public bucket, no CDN.
> - Upload: `POST /admin/notes/images`, admin only on the server, same-origin only. PNG, JPEG, WebP and AVIF, decided from the file's magic bytes. SVG is rejected. 5 MB limit. Alt text is required.
> - Serving: `GET /media/notes/<name>` streams from S3 with `Cache-Control: public, max-age=31536000, immutable` and the image content type. The name must match the generated shape, so only keys under `notes/` are ever read.
> - Editor (A30): an Image button after Code opens a row with the file, the alt text, Cancel and Insert image. The Markdown image goes in at the cursor on its own paragraph. Preview (A31) renders it through the same `renderMarkdown`.
> - Markdown: `renderMarkdown` sanitizes with the remark-html default schema. `img` keeps `src`, `alt` and `title`; `src` may be a relative URL (the `/media/notes/` URLs), `http` or `https`. `data:` and `javascript:` sources and raw HTML (`<img onerror>`, `<script>`) are dropped. External `https` images were already allowed by Unit 17 and still are; narrowing that to app URLs is an open owner decision.
> - No storage configured: uploading shows a clear error; the media route answers 404; nothing else changes.
> - No image table. Images are not tied to a note and the app never deletes them; an unused image stays in the bucket until removed by hand.
> - Cost: S3 storage only, cents a month. IAM and Nginx details are in `docs/environment.md` (Notes images).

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
