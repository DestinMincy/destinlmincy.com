# Unit 17: Site and dashboard redesign

Status: approved design, ready to build. Source of truth for visuals and copy: `design/redesign/`.

This unit replaces the visual layer and copy of every public page, the client portal and the admin hub. It also adds a small number of routes and data changes, all named below. It does not change auth, DocuSign, Stripe, PDF generation or subscription logic except where a section below says so.

## Authority and precedence

1. This spec, for anything it states explicitly.
2. `design/redesign/screens/` (rendered boards) and `design/redesign/html/` (the exact HTML/CSS each board was rendered from). Copy in the boards is final: use it word for word, desktop and phone identical.
3. `context/ui-context.md` and `context/frontend-design-taste.md` for everything the boards do not show. Where they conflict with this unit (fonts, palette detail, layout), this unit wins and those files must be updated in R1.

`design/redesign/mockup.css` is the CSS the boards were rendered with. Port values into the app's tokens and components. Do not import it.

Board naming: `M` = marketing, `P` = portal, `A` = admin. Every board exists at desktop width (`screens/desktop/`) and at 390px (`screens/phone/`, rendered at 2x), and in dark under `screens/dark/desktop/` and `screens/dark/phone/` (HTML: `html/DK-*.html`). Tall boards are split into `.partNN.jpg` slices, top to bottom.

## Design system (summary; `mockup.css` has exact values)

- Fonts: Archivo (variable, `wdth` axis) for display, set at `font-stretch: 112%`, weight 700, `letter-spacing: -0.02em`. Atkinson Hyperlegible Next for body and UI (400/500/600/700). Self-host via `@fontsource-variable/archivo` and `@fontsource/atkinson-hyperlegible-next` (or `next/font` with local files). Remove `@fontsource/zilla-slab` and `@fontsource-variable/hanken-grotesk` and every reference to them.
- Palette: paper `#FBF8F2` (page), ink `#17140F`, action blue `#1D5FCC` (links, primary buttons, AA on paper), brand blue `#2675E9` (display and brand use only, never body links), gold `#FFD700` (fill only, never text on paper; reserved for "your move" signals), silver `#C0C0C0` (borders, secondary button outline). Status: green `#2F7A4B`, red `#B3261E`. Warm dark set `--d-*` in `mockup.css` is for the sections that are dark in light mode (footer, carousel). The dark theme uses the role tables under Dark theme.
- Logo: the hex mark lockup, `public/img/brand/dlm-logo--hex.png` (or `public/img/dlm-logo--hex.svg` if it renders identically).
- Components visible on the boards: buttons (primary, secondary, quiet, danger, gold), pills (status), tables that become stacked label/value cards on phone (`td[data-label]`), panels, forms with 44px controls, breadcrumbs, relationship tabs, hex markers.
- Dashboards stay rectangular and dense. The hex appears only as markers. No glow, no gradients, no glass.

### Phone layer rules (from the boards)

- Same copy as desktop, always. No phone-only rewrites.
- Admin and portal on phone: top bar with logo and one action, plus a sticky bottom tab bar with icons and short labels. Portal tabs: Overview, Projects, Contracts, Payments (with count badge), Subscriptions. Admin tabs: Today, Clients (= Relationships), Projects, Payments, More. No horizontal scrolling anywhere: verify `document.documentElement.scrollWidth <= 390` on every page.
- Relationship tabs wrap into two rows of three on phone. Breadcrumbs wrap. Checkboxes sit left of their label, aligned to the first line.
- Tables collapse to one card per row with labels from `data-label`.

## Dark theme (designed; boards in `screens/dark/` and `html/DK-*.html`)

Every board has a dark version. Dark is the same layout and copy with colors re-pointed by role. No layout differences.

### Behavior

- Theme setting: System (default), Light, Dark. Keep the existing `data-theme` attribute on `<html>`, the localStorage key in `lib/theme.ts` and the no-flash inline script in `app/layout.tsx`. Change `ThemeToggle` from a two-state switch to a three-option control (System / Light / Dark). System follows `prefers-color-scheme` live.
- The control is drawn on the `TH-Theme-control` board (`screens/desktop/TH-Theme-control.part*.jpg`, `html/TH-Theme-control.html`), and in place on every marketing footer and the admin sidebar boards. It is a radio group: icon plus label, the selected option filled. In the admin sidebar it shows icons only, and the text labels stay for screen readers.
- Where the control lives:
  - Marketing: footer bottom row, next to Terms and Privacy.
  - Portal: the account menu.
  - Admin desktop: the sidebar footer, above "View site".
  - Admin phone: the More sheet.
- Both themes must pass WCAG AA. Check the dark set the same way as light.

### Role tables

Every color in the app is a semantic token, and dark re-points the token. Never hardcode a hex value in a component.

| Role | Light | Dark |
| --- | --- | --- |
| Page ground | `#FBF8F2` | `#16130F` |
| Sunken (sidebar, rails, alt sections) | `#F3EEE4` | `#1C1814` |
| Raised neutral (neutral pill, chip) | `#E9E2D5` | `#2A241D` |
| Panel / card / input surface | `#FFFFFF` | `#201B16` (inputs `#16130F`) |
| Already-dark sections (footer, carousel) | `#16130F` | `#0F0D0A` |
| Ink | `#17140F` | `#F4EEE4` |
| Ink 2 | `#3A342C` | `#D6CCBD` |
| Muted | `#6B6358` | `#A99E8D` |
| Rule | `#DDD5C7` | `#3B342B` |
| Rule strong / silver outline | `#C0C0C0` | `#4A4238` |
| Emphasis rule (2px section tops) | `#17140F` | `#D6CCBD` |
| Link, quiet button text | `#1D5FCC` | `#6FA6FF` (hover `#9CC2FF`) |
| Primary button | `#1D5FCC` bg, white text | unchanged (`#1D5FCC`, white) |
| Gold fill (your move, badges) | `#FFD700`, ink text | unchanged; text stays `#16130F` |
| Selected chip (ink fill) | `#17140F` bg, white text | `#F4EEE4` bg, `#16130F` text |
| Blue soft / ink | `#E4ECFA` / `#1A4FA8` | `#1B2A44` / `#9CC2FF` |
| Green soft / ink / text | `#E2F0E6` / `#24603A` / `#2F7A4B` | `#16301F` / `#8FD1A4` / `#7CC795` |
| Red soft / ink / text | `#F8E1DF` / `#8F1F18` / `#B3261E` | `#3A1B17` / `#FF9C92` / `#FF8A80` |
| Danger button | `#B3261E`, white | unchanged |
| Gold soft | `#FFF4B8` | `#3D3510` |

Rule: any surface lighter than mid-grey in dark (gold fills, selected chips, the inverted toast) carries dark text `#16130F`.

### Hero in dark

The light hero video is a daytime scene and glares on dark, so dark gets its own render. It's the same scene, camera and timing at dusk: dark warm sky, blue ridgeline under cool ambient light, and the gold tops lighting up as the camera settles.

- Posters are rendered and committed: `public/media/hero/hero-dusk-{landscape,portrait}-poster.{avif,jpg}`.
- The dusk video is rendered and committed (2026-11-23: Blender 5.3 with OptiX on a GTX 1660 Ti, about 35 s a frame, then `encode_dusk.sh`): `public/media/hero/hero-dusk-{landscape,portrait}.{webm,mp4}`. The posters were regenerated from the same render.
- To render it on a GPU machine:

  ```
  cd design/hero
  blender -b -P scene_dusk.py -- 2400 1350 48
  HEX_DEVICE=OPTIX blender -b -P render_dusk.py -- frames_dusk
  ./encode_dusk.sh frames_dusk ../../public/media/hero
  ```

  Use `HEX_DEVICE=CUDA`, `HIP` or `CPU` as the hardware requires.
- The hero component picks its sources from the resolved theme and swaps them on theme change: reload the `<video>` sources and keep `prefers-reduced-motion` behavior.

## Marketing (M01 to M14)

| Board | Route | Notes |
| --- | --- | --- |
| M01 Home | `/` | Hero video background, home only (see Hero). |
| M02 Services | `/services` | Four services: AI agents, websites and web apps, standard automation, tool setup. No prices anywhere. Line: "Every project is priced on its own." |
| M03 Work | `/work` | Featured carousel (Copper & Ink, ELATUM) with full-bleed slide images, then a filterable grid that will hold many projects. |
| M04 Case study | `/work/copper-ink` | New route. |
| M05 Case study | `/work/elatum` | New route. |
| M06 About | `/about` | "almost 20 years" of writing code. |
| M07 Contact | `/contact` | Topic chips are radio inputs. |
| M08 Notes | `/blog` | Label it "Notes" in nav and headings. Keep the `/blog` URLs and `/blog/feed.xml` so existing links and the feed don't break. |
| M09 Notes article | `/blog/[slug]` | |
| M10 Terms | `/terms` | New route. Placeholder legal text: mark it clearly as draft pending attorney review. |
| M11 Privacy | `/privacy` | New route. Same caveat. |
| M12 / M13 | `/sign-in`, `/sign-up` | Clerk components styled to match. Owner decision 2026-11-25: sign-up is email only (no provider buttons); sign-in offers Apple, Facebook, Google and email, and a provider sign-in never creates an account (`transferable={false}`). |
| M14 404 | `app/not-found.tsx` | |

Footer on every marketing page links Terms and Privacy.

### Hero (M01 only)

Assets already in the repo: `public/media/hero/hero-landscape.{webm,mp4}`, `hero-portrait.{webm,mp4}`, posters in AVIF and JPEG. Source scene: `design/hero/`.

- `<video autoplay muted loop playsinline preload="metadata">` with the AV1 WebM first and the H.264 MP4 second, poster set. Portrait sources below 768px wide via `<source media>` or a `matchMedia` swap.
- `prefers-reduced-motion: reduce` shows the poster only, no video.
- Headline in ink. The sub-line sits on a translucent paper backdrop, as on the board, so it stays AA over the video.
- The video is decorative: `aria-hidden="true"`, and no controls in the UI.

### Content facts (do not drift from these)

- ELATUM appears only under Work, never as a service.
- ELATUM integrates with Hostfully and OwnerRez (no partner application required). Do not mention Airbnb or VRBO as integrations.
- Copper & Ink is the project for The Olympia Salon: a new, modern site plus the salon's first online store. The salon does not take online bookings. Guest checkout is delivery only; pickup at the salon requires an account. Do not claim the owner edits settings herself.
- Case studies contain `[RESULT]` placeholders where metrics belong. Leave them visibly as placeholders. Never invent numbers.
- `content/blog/introducing-elatum.md` still mentions Airbnb, VRBO and pricing. Rewrite those lines to match the facts above, or flag them to the owner if the rewrite changes meaning.

## Client portal (P01 to P08)

Map each board onto the existing `/portal` routes. P02 shows overview empty and error states; implement them as real states of P01, not a separate route. P05 (milestone review) is the review/approve view inside `/portal/projects/[projectId]`, unless the existing code already gives it its own route. In that case keep the existing route.

## Admin (A01 to A31)

Existing routes keep their URLs. Board to route:

- A01 Today: `/admin`
- A02 to A05: relationships list, new, overview, edit
- A06/A07: applications (sites and apps)
- A08 to A14: projects, milestones, deliverables
- A15: `/admin/relationships/[id]/contracts`, now that client's contracts only
- A16 to A18: templates, which move (see Data change 1)
- A19: generate contract, with a template picker
- A20/A21: payment gates
- A22/A23: subscriptions

New cross-client list routes (read-only lists over existing data, no new tables):

- A24 `/admin/projects`
- A25 `/admin/contracts`
- A28 `/admin/contracts/templates`
- A26 `/admin/payments`
- A27 `/admin/subscriptions`

Notes (new section, see Data change 3):

- A29 `/admin/notes`: the list, with All, Drafts, Scheduled and Published filter pills (the same pattern as the Work page filters; pills filter one list, tabs switch between different views).
- A30 `/admin/notes/new` and `/admin/notes/[id]/edit`: the editor.
- A31: the same editor with the Preview tab open.

The admin sidebar becomes Today, Relationships, Projects, Contracts, Payments, Subscriptions, Notes. On phone, Notes sits in the More sheet with Contracts and Subscriptions.

The blue dashed "New route" and designer notes on the boards are annotations. Do not ship them in the UI.

### Today (A01): waiting-on-clients rule

- Rows are sorted oldest first. The number is the elapsed wait since the item was **first** sent. A resend never resets it.
- After a resend or reminder, a second line reads "Resent today", or "Resent N times, last on <Mon D>". For deposits the wording is "Reminded ...".
- The Resend / Send reminder / Nudge button turns into a disabled "Resent" for 24 hours after use. Enforce this on the server too, not only in the UI.
- The wait turns red after 14 days. Overdue payments are red regardless of age.
- The same rule applies to contracts out for signature, unpaid deposits and payment gates, and milestone review nudges.

## Data changes (the only schema changes in this unit)

### 1. Global contract templates

- `ContractTemplate.clientRelationshipId` goes away. Templates are global and reusable across clients and projects.
- Migration: existing per-relationship templates become global. Where two templates share a name, keep both, suffix the newer one with the relationship name, and list the collisions in `context/progress-tracker.md` for the owner to merge. Do not auto-merge content.
- `Contract` keeps its reference to the exact `ContractTemplateVersion` it was generated from. Published versions stay immutable, so editing a template never changes a generated or signed contract. Verify that with a test.
- Routes:
  - Templates move to `/admin/contracts/templates`, `/admin/contracts/templates/new`, `/admin/contracts/templates/[templateId]` and `/admin/contracts/templates/[templateId]/edit`.
  - Generation moves to `/admin/relationships/[id]/contracts/generate`, which picks a template and a published version.
  - Redirect the old nested template URLs.

### 2. Reminder tracking

Add the fields that rule needs. Check what already exists first; reuse an existing sent timestamp if there is one.

- `Contract`: `sentAt` (first send to DocuSign), `lastReminderAt`, `reminderCount`.
- `PaymentGate`: `firstRequestedAt`, `lastReminderAt`, `reminderCount`.
- `Milestone`: `readyForReviewAt` if it doesn't exist, plus `lastReminderAt` and `reminderCount`.

Resend must go through the existing DocuSign and Stripe paths. Do not add a new sending mechanism. If a reminder action doesn't exist yet for an item type, show the state but leave the button out, and record that as an open item.

### 2a. Payment gates: paid date, contract link, delete, due dates

Added after the boards were built, to close gaps the stabilization pass recorded.

- `PaymentGate.paidAt` (nullable). Written when a gate moves to `PAID`, kept while it stays `PAID`, cleared when it leaves `PAID`. Existing `PAID` rows were backfilled from `updatedAt`. It replaces `updatedAt` as the paid date on P01 and P07 ("Paid Oct 4"), in the A04 and P01 activity lists, and in "Paid this month" on A01 and A26. A paid date is an instant and reads as its New York day.
- `PaymentGate.contractId` (nullable), with the relationship-scoped compound foreign key `(contractId, clientRelationshipId)` to `contracts (id, clientRelationshipId)`, `ON DELETE RESTRICT`. The gate form (A21) offers it as "Attached contract (optional)", limited to that relationship's contracts (voided ones only when already attached). A20 shows the contract under the payment label. The relationship and project scopes are unchanged, and the work-start gate is still keyed on the project.
- A21 Delete: admin only, scoped to the relationship, behind the same browser confirm as "Delete draft" on Notes. Refused when the gate is `PAID` or when a milestone's `paymentDependencyId` points at it.
- The gate update path refuses a project change that would leave a dependent milestone on a different project (a dependency must be a gate with no project or on the milestone's own project).
- Overdue: a gate is overdue only after its due day has ended in `America/New_York`. It is not overdue on its due date. "Milestones due this week" and "Paid this month" on Today use New York days and months too.
- Date-only values (payment due dates, milestone and project target dates, project start dates) are stored at UTC midnight and formatted as calendar dates through `lib/dates/calendar.ts`, never in the server's time zone.

### 2b. Contracts: client signature, signed dates, titles, typed fees

Added after the boards were built, to close gaps the stabilization pass recorded.

- `CLIENT_SIGNED` is written. The client signer is recipient 1 of the envelope. When that recipient has signed and the envelope has not completed, the contract moves to `CLIENT_SIGNED`: from the Connect payload in the webhook, and through `listRecipients` in admin Sync status. A later "sent" or "delivered" event never moves it back. The portal then reads "Signed by you" and stops offering "Review and sign", Today no longer lists it as waiting on the client, and Resend refuses it.
- `Contract.clientSignedAt` and `Contract.completedAt` (nullable), set from DocuSign. Existing `CLIENT_SIGNED` rows were backfilled from `updatedAt` into `clientSignedAt`, and existing `COMPLETE` rows from `updatedAt` into `completedAt`. They replace `updatedAt` as the signed date on P06, in the P01 and A04 activity lists. They are instants and read as New York days.
- `Contract.title` (required, default "Contract"). It defaults to the template name at generation and is editable on the generate form (A19, "Contract title"). Existing rows were backfilled from their template's name. It is the name shown on A15 (Contract column, next to a Template column), A25, P06, P01 activity, A04 activity, admin search, payment gates, the PDF heading, the DocuSign document and the "contract sent" email.
- Clients see only sent contracts: `SENT_FOR_SIGNING`, `CLIENT_SIGNED`, `COMPLETE` and `VOIDED`. The portal never lists a `DRAFT` or `GENERATED` contract, and a non-admin download of one answers 404. Admin access is unchanged.
- A recovered or adopted send emails the signer the "contract sent" email exactly once.
- Publishing goes through the transactional `publishContractTemplateVersion` only. It requires a `DRAFT` template, so an archived template cannot be republished, and it refuses a draft that fails the publish checks (A18 "Can’t publish yet"): no blocks, a variable defined but never used, a variable used but not defined, or a fee schedule still holding text amounts.
- A16 "Start from": Blank, or "Copy of <template> vN" for each template that is not archived (its newest published version, or its draft when it was never published). The copy is a new draft v1; the source is only read.
- A18: Preview (the draft as the PDF lays it out), Publish vN (saves the draft, then publishes) and "Can’t publish yet".
- A19: generating keeps the result on the page. The Generated panel offers Open PDF and Send to DocuSign; a send that fails part-way shows "DocuSign didn’t confirm the envelope" with Check status, which asks DocuSign what exists before anything is sent again.
- Fee schedule amounts are money: integer cents per row plus one currency per schedule, with a computed Total in the editor, the preview and the PDF. An amount cannot hold a `{{variable}}` (owner decision). Published versions and generated contracts are never rewritten: the validator and renderer keep reading the old text shape. Draft versions were converted by migration only where every amount was a plain number; a draft copied from an old version is converted the same way.

### 3. Notes in the database

Notes (the public blog) move from `content/blog/*.md` to a database table, so publishing no longer needs a commit and a deploy. This reverses Unit 14's "repo-managed posts" decision: update `context/specs/14-blog.md` and `context/architecture.md` to say so.

- New model `Note`:
  - `id`, `title`, `slug` (unique), `summary` (at most 160 characters), `body` (Markdown);
  - `tags` (string array);
  - `status` (`DRAFT`, `PUBLISHED`), with `publishedAt` (nullable);
  - `createdAt`, `updatedAt`.
- Status rules:
  - A future `publishedAt` on a `PUBLISHED` note is shown as Scheduled.
  - Public pages only show notes with `status = PUBLISHED` and `publishedAt <= now`.
  - On publish, revalidate `/blog`, `/blog/[slug]`, the feed and the sitemap. A scheduled note appears on the first request after its time; no cron is needed.
- The slug is editable while the note is a draft and locked once it's published. There is no redirect table.
- Rendering keeps the existing remark pipeline in `lib/blog.ts`. Only the source changes, from files to the table. The editor's Preview tab uses the same renderer as the public page, so what you preview is what ships.
- Admin only: every Notes action checks `requireAdmin`.
- Import: a one-time script (or the seed) reads the two files in `content/blog/` into `Note` rows, keeping their slugs, dates, descriptions (as summary) and tags. After that, delete the files and stop reading the folder. The public URLs `/blog/[slug]` don't change.
- While importing, fix `introducing-elatum.md` per the content facts above: no Airbnb, no VRBO, no pricing.
- Out of scope for now: image uploads and cover images. Markdown image links to an absolute URL are allowed. Record uploads as an open item.

## Build order (one PR-sized step each; verify before moving on)

- **R1 Foundation.**
  - Fonts, tokens, base components and the phone tab bar.
  - Update `context/ui-context.md`: fonts, palette, this unit as the design authority.
  - Dark theme from the role tables above, plus the three-option theme control.
  - Check every R2 to R8 page in both themes against `screens/` and `screens/dark/`.
- **R2 Marketing.** M01 to M14, the hero, the new case study, terms and privacy routes, the 404 page and the footer.
- **R3 Portal.** P01 to P08.
- **R4 Admin, existing routes.** A01 to A23. Today uses existing data first.
- **R5 Data change 1.** Global templates, with migration, routes, redirects and tests.
- **R6 Data change 2.** Reminder tracking and the Today rule end to end.
- **R7 Cross-client lists.** A24 to A28.
- **R8 Notes.** Data change 3, the import, A29 to A31, and the public `/blog` pages reading from the table.

After each step:
- `npm run typecheck`, `npm test`, `npm run build`.
- A Playwright pass that screenshots the changed routes at 1440 and 390, in light and in dark, and checks there's no horizontal overflow at 390.
- Compare against the matching board.
- Update `context/progress-tracker.md`.

## Out of scope

Deployment, new paid services, new billing abstractions, subscription entitlement decisions (still open in the tracker), and new copy beyond what is on the boards.

## Open items for the owner (do not decide silently)

- Is "read-only" the correct description of both the Hostfully and OwnerRez integrations?
- Salon name spelling: "The Olympia Salon" is assumed.
- Legal text for Terms and Privacy needs attorney review.
- The case study `[RESULT]` metrics.
- Notes: image uploads (a public bucket or a CDN path) are a later decision.
- Dusk hero video: render it on a GPU machine (see Hero in dark).
- Olympia site screenshots: the boards use the slide art as a stand-in. Capture real desktop and phone screenshots of the live salon site.
