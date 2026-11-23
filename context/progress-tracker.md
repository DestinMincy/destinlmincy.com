# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

- Acceptance-testing stabilization pass completed 2026-10-26. Units 01 through 16 are code complete and the defects an inspection found in Units 06, 08, 10, and 11 are fixed (see `context/current-issues.md`). What remains is live verification against real DocuSign, S3, Clerk Billing, Stripe, and production Postgres credentials, plus two unresolved business decisions below.
- Unit 17 redesign in progress on `unit-17-redesign` (see below).
- Not launch-ready. Every automated check passes, but no DocuSign signing cycle, S3 upload, Clerk Billing entitlement check, or production deployment has been exercised against a real service.

## Unit 17: Site and Dashboard Redesign (in progress)

Branch `unit-17-redesign`, cut from `fix/clerk-portal-onboarding`. Spec: `context/specs/17-site-redesign.md`. Boards: `design/redesign/`.

### Steps

- **R1 Foundation (done).** Archivo and Atkinson Hyperlegible Next self-hosted (Zilla Slab and Hanken Grotesk removed). Role tokens for light and dark in `app/styles/tokens.css` from the spec role tables; old token names in `app/globals.css` alias the new roles until each page is ported. Shared primitives in `app/styles/components.css` (buttons, pills, panels, fields, tables that collapse to cards, tabs, crumbs, hex markers, filter pills, theme control). Shells in `app/styles/shells.css`: marketing header and dark footer (new `app/(marketing)` route group, URLs unchanged), portal header with account menu and phone tab bar, admin layout (`app/admin/layout.tsx`) with sidebar, top bar and phone tab bar plus More sheet. Three-option theme control (System, Light, Dark) replaces `ThemeToggle`; the bootstrap script follows the OS live while the setting is System. Removed: `ThemeToggle`, `HexAtmosphere`, and the header Clerk menu (`HeaderAuth`, `lib/auth/header-role.ts`): the boards replace it with a "Client sign-in" link to `/portal`. `apple-touch-icon` now points at the committed 180x180 PNG (closes that item in `current-issues.md`). Every text token pair checked at WCAG AA in both themes (lowest 5.1:1).
- **R2 Marketing (done).** M01 to M14 ported. Home hero video (`components/marketing/HeroVideo.tsx`): AV1 WebM then MP4, portrait below 768px, poster only under reduced motion, sources follow the resolved theme live; dark uses the dusk posters and picks up `hero-dusk-{landscape,portrait}.{webm,mp4}` with no code change once rendered (missing files fall back to the dusk poster). One featured carousel (`components/marketing/work/FeaturedCarousel.tsx`, data in `lib/work.ts`) serves Home and Work; Work has a filterable list (filter pills filter one list). New routes: `/work/copper-ink`, `/work/elatum`, `/terms`, `/privacy` (all in the sitemap), and `app/not-found.tsx`. Notes keeps `/blog` URLs and the feed. `content/blog/introducing-elatum.md`: Airbnb, VRBO and pricing removed; it now says Hostfully and OwnerRez, no partner application required. Contact topics are the board's five (`ai-agent`, `website`, `automation`, `tool-setup`, `not-sure`); old `?topic=` values preselect nothing. Forms still post natively to Formspree; with JavaScript they post the same fields and show the board's sent state. Sign-in and sign-up keep Clerk's components, themed, with the boards' footer wording via `ClerkProvider` localization. Header marks the current section.
- **R3 Portal (done).** P01 to P08 on the existing `/portal` routes. Overview: "Your move" (milestones READY_FOR_REVIEW needing approval, ATTACHED gates with a Stripe link), project progress track, payments and "Recent activity" derived only from stored timestamps; P02 states (caught up, first visit, error, and the not-linked page in the layout) are real states. P04 project page with hex milestone track, deliverables, About. P05: Approve shows "Milestone approved. Destin will be notified in 8 seconds." with Undo and calls the existing approve action only after 8 seconds (owner decision); Request changes sends at once; server rules unchanged. P06 contracts with "Review and sign" (new `GET /api/contracts/[contractId]/sign`: active membership plus verified email equal to the contract's signer email, then a one-time DocuSign recipient view; `lib/contracts/signing.ts`, `createClientSigningView` in `lib/docusign/client.ts`); the page refreshes on focus and every 20 seconds while a contract awaits the client. Envelopes now set `clientUserId` with `embeddedRecipientStartURL: SIGN_AT_DOCUSIGN` on the client signer, so DocuSign still emails them; envelopes sent before this change cannot be opened in the portal and fall back to the email (notice shown). P07 payments with totals and "Released when you approved" only when the dependent milestone is APPROVED. P08 subscriptions keep `resolveSubscriptionAccess` verbatim; Manage billing and Update card open Clerk's profile.
- **R4 Admin existing routes (done).** A01 to A23 on their existing URLs, with the shared `RelationshipHeader` (breadcrumb, lifecycle pill, Edit details, Message client, tabs) and `app/styles/admin.css`. Today (A01) is built from existing data (next-step rules shared with the list and overview in `lib/admin/steps.ts`); its waiting rows show elapsed days without resend buttons until R6. New: `/admin/search` (read-only lookup over relationships, contracts and payment gates) and `/admin/projects/new` (pick a client, then the existing project form). Owner-decision work: client-user invitations (attach sends a Clerk invitation when the email has no account; INVITED rows are claimed on first sign-in with that verified email in `lib/auth/client-membership.ts`; Remove also revokes the invitation) and the Today Signals panel (`lib/integrations/events.ts` logs each verified DocuSign webhook delivery and each failed signed-PDF archive, resolved when the contract archives; Retry runs the existing Sync status action; `lib/billing/stripe-status.ts` checks `STRIPE_SECRET_KEY` with one cached account lookup). Migration `20261120135850_add_client_user_invites_and_integration_events` is additive (INVITED enum value, nullable `clerkUserId`, invitation columns, `integration_events`). New dependency `stripe`. The legacy `app/globals.css` is deleted: every page now uses the Unit 17 styles.
- **R5 Global contract templates (done).** `ContractTemplate.clientRelationshipId` is dropped (migration `20261122120000_make_contract_templates_global`). Name collisions keep both templates: the oldest keeps its name, each newer one gets " ({relationship name})" appended, and each rename is raised as a NOTICE during `db:deploy`. No content is merged. Template pages moved to `/admin/contracts/templates` (A28 list, new), `/new`, `/[templateId]`, `/[templateId]/edit`; generation moved to `/admin/relationships/[id]/contracts/generate` with template and published-version pickers (`?template=&version=`). Old nested URLs 308 to the new ones (`next.config.ts` redirects). Template code takes no relationship; `createContractFormAction` accepts only a published version of a non-archived template and checks the relationship exists before rendering. Contracts keep `contractTemplateVersionId`; `__tests__/lib/contracts/template-immutability.test.ts` and an integration case prove editing a template never changes a generated or signed contract.
- **R6 Reminder tracking (done).** Migration `20261122130000_add_reminder_tracking` adds `Contract.sentAt`, `PaymentGate.firstRequestedAt`, `Milestone.readyForReviewAt`, and `lastReminderAt`/`reminderCount` on all three, backfilling only the new columns from the closest stored timestamp (contracts already sent: `updatedAt`; attached or paid gates: `createdAt`; milestones in review: `updatedAt`). The timestamps are written where they happen: first DocuSign send (also on recovery adoption), a gate's first ATTACHED, and each entry into READY_FOR_REVIEW (which starts a new review cycle and resets that milestone's reminders). Contract Resend goes through the existing DocuSign client (`resendEnvelope`, `lib/docusign/resend.ts`, `resendContractAction`): an atomic claim enforces one resend per 24 hours on the server before DocuSign is called and is rolled back if DocuSign fails (integration tests: two concurrent resends reach DocuSign once; a third within 24 hours is refused). Today sorts waits oldest first by first-sent time, shows "Resent today" / "Resent N times, last on <Mon D>" ("Reminded ..." for payments), turns red after 14 days and red for overdue payments, and shows the disabled "Resent" for 24 hours. A04, A13, A15 and portal P01 use the same rule (`lib/reminders.ts`).
- **R7 Cross-client lists (done).** Read-only lists over existing data, no new tables: `/admin/projects` (A24), `/admin/contracts` (A25, with a Templates tab to A28), `/admin/payments` (A26, with Outstanding / Overdue / Paid this month), `/admin/subscriptions` (A27). Queries in `lib/admin/lists.ts`, status wording and the wait rule shared with the relationship pages and Today.
- **R8 Notes (done).** Notes (the public blog) live in the `notes` table (migration `20261122140000_add_notes`, which also imports the two former `content/blog/*.md` posts with their slugs, dates, summaries and tags, idempotently, so production gets them from `db:deploy`). The Markdown files and `gray-matter` are removed. `lib/blog.ts` keeps the remark pipeline and exports `renderMarkdown`, used by both the public article and the admin Preview. Public `/blog`, `/blog/[slug]`, the feed and the sitemap render per request and show only PUBLISHED notes whose `publishedAt` has passed, so a scheduled note appears on the first request after its time with no cron; the feed is no longer cached for an hour. Admin `/admin/notes` (A29, All / Drafts / Scheduled / Published pills), `/new` and `/[id]/edit` (A30, A31 Write / Preview). Every action checks the admin; the slug is locked on the server once published; publish and unpublish revalidate the blog paths. Unit 14's repo-managed decision is reversed in `context/specs/14-blog.md` and `context/architecture.md`.
- **R9 Notifications (done, owner decision).** `lib/notifications/` sends email through Amazon SES (`@aws-sdk/client-sesv2`, From `NOTIFY_FROM_EMAIL`, admin copies to `NOTIFY_ADMIN_EMAIL`). Client emails (to ACTIVE client users, not INVITED): a milestone needing approval enters review, an invoice is first attached, a contract is first sent. Admin emails: a client approves a milestone or requests changes (with the note). Manual "Send reminder" (payments) and "Nudge" / "Send a nudge" (milestones) on A01, A04, A13 and A26 use the same atomic 24-hour claim as contract Resend and roll back when nothing was sent. Sends run after the database write (`after()`), never throw, and log failures; unconfigured SES skips with one log line. `.env.example` and `docs/environment.md` document both variables, the IAM `ses:SendEmail` policy and the SES sandbox.

Unit 17 status: R1 to R9 complete on `unit-17-redesign`. Every route in `tests/visual/routes.ts` renders at 1440 and 390 in both themes with no phone overflow.

### Owner decisions (2026-11-20)

Asked because the boards promise behaviour the app did not have:

1. Portal milestone Approve (P05): the browser waits 8 seconds before calling the existing approve action; Undo cancels. Server rules unchanged. Leaving the page inside the window records nothing.
2. Notification sentences on the boards ("You'll get an email when something needs you", "Destin will be notified", "Destin sees this right away") are to be implemented, not dropped. Sender: Amazon SES (`@aws-sdk/client-sesv2`). Added as step **R9 Notifications**.
3. Built in Unit 17: portal "Review and sign" (DocuSign embedded signing, R3), admin "Invite" with an Invited client-user status (Clerk invitations, R4), and the admin Today "Signals" panel backed by new event logging (R4). Each needs an additive migration beyond the spec's three data changes.
4. Signals "Stripe: connected" is a real check: new dependency `stripe` and a `STRIPE_SECRET_KEY` env var, used only to verify the key.

### Verification harness

`tests/visual/`: `seed.ts` fills a dedicated local database `destinlmincy_visual` (it refuses any other database) with board-like data; `clerk-server-stub.ts` replaces `@clerk/nextjs/server` only under `next dev` with `VISUAL_AUTH_STUB=1` (see `next.config.ts`; `next build` and `next start` never load it), driven by a `vh_user` cookie; `shoot.ts` screenshots `routes.ts` at 1440 and 390, light and dark, into `test-results/visual/` and fails on any phone `scrollWidth > 390`.

### Open items (Unit 17)

- Spec open items: Hostfully and OwnerRez "read-only" wording; salon name spelling; attorney review of Terms and Privacy; case-study `[RESULT]` metrics; Notes image uploads; dusk hero video render (GPU); real Olympia site screenshots.
- `npm audit`: high-severity ReDoS in `effect` via the Prisma CLI config loader (dev tooling only). The only automatic fix downgrades Prisma to 6; left open.
- `next dev` 16.4.6 appends a "nextjs-agent-rules" block to `AGENTS.md`. Left uncommitted: keeping it is the owner's call.
- Admin top bar search ("Jump to a client, contract or invoice") and "New project" need routes; built in R4.
- R2 copy and facts for the owner: Copper & Ink "Visit the site" points to `https://theolympiasalon.com` (inferred from the board); "Tina-Marie" is named in the M04 placeholder; empty-filter messages on Work: the board gives only Automation's ("No automation projects here yet. Most of that work ships inside bigger builds."), Tool setup reuses that sentence with "tool setup", AI agents and Websites have one-line versions (unreachable while those categories have projects). Confirm or replace.
- R3 copy written where no board covers the state (confirm or replace): portal error state ("Something went wrong." plus a reload line); "Change request sent."; activity line "{template} signed by both."; "One/Three things need you" variants; signing notices on /portal/contracts ("Only the person named as the signer can sign this contract.", "This contract was sent before in-portal signing. Use the signing link in your DocuSign email.", "DocuSign did not open. Try again in a minute."); client labels for contract statuses the board does not show (CLIENT_SIGNED "Signed by you", GENERATED "Not sent yet", DRAFT "Draft", VOIDED "Voided"); PAST_DUE card drops the decline date (not stored).
- R3 left out for lack of data: "Next update by Friday, Nov 21"; "Approving releases the milestone 2 invoice for payment and starts work on launch" (no automatic release exists); video duration on deliverables; "At launch" status (PENDING gates read "Pending"). There is no signed-at or paid-at timestamp: signed and paid dates use `updatedAt`. Contracts have no name of their own, so the portal shows the template name. "Your move" does not list a contract waiting on the client's signature (no board shows that item).
- R3 old footer notes dropped: the subscriptions "To change, cancel..." panel and the contracts "Download links stay valid..." note. OVERRIDDEN subscriptions still read "Admin override" to the client.
- R4 left out for lack of data or actions: A01 "discovery call Nov 11" and "proposal accepted Nov 12"; A02 "Reply to inquiry", "Discovery call Nov 20", and milestone ordinals ("Approve milestone 3" shows the title); A04 "Moved to Active automatically..." (activity dates come from createdAt/updatedAt and are approximate); A12 "Delete milestone" (no action); A14 type, visibility and upload fields (the create action reads label and URL only); A16 "Start from"; A18 Preview, Publish and the "Can't publish yet" notice; A19 inline Generated / DocuSign panels (the action redirects to A15); A21 Delete (no action). Resend, Send reminder and Nudge arrive in R6.
- R4 copy written where no board covers the state (confirm or replace): Signals "Stripe: not set up", "Stripe: key rejected", "Stripe: could not reach Stripe", "DocuSign webhook: no events yet"; Today, list and overview empty states; "{label} unpaid" / "Pay {label}" for non-deposit gates; "Sign contract" next step; activity sentences; the search page copy; the new-project picker copy; "That email already has an invitation."; "Could not send the invitation. Try again in a moment."; add buttons the boards lack ("Add site or app", "New project", "Add milestone", "Add payment", "New subscription"); "No approvals or change requests yet.".
- Project fields are duplicated (`startsAt`/`startDate`, `clientDescription`/`clientFacingDescription`): the edit form writes the older pair, the read pages prefer the newer pair and fall back. Pick one pair and migrate. The duplicate `ProjectStatus` values remain open (owner decision 1); the project form now offers Planned, In progress, On hold, Complete, Archived plus the stored value if it is a synonym.
- Contracts have no title field; admin and portal show the template name (A15 "Template vN").
- R5 template collisions: none locally (the local test databases had no colliding names). On production, read the NOTICE lines printed by `npm run db:deploy`, or run `SELECT id, name FROM contract_templates WHERE name LIKE '% (%)';`, and merge the renamed templates by hand if they duplicate each other.
- R5 differs from the boards: A17 has no "Generate contract" button (generation needs a client, so it starts from A15); A28 has a "New template" button the board lacks (the only way into A16 now).
- Prisma 7 does not type-check nested `where`/`data` fields in this project (generic inference skips excess-property checks), so `tsc` will not catch a query on a dropped or misspelled column. Integration tests and runtime checks are the guard; consider a lint or a typed query helper.
- R6: payment "Send reminder" and milestone "Nudge" have no sending path yet (the spec says show the state, leave the button out). They arrive with R9 notifications through the `reminderButtons` slots in `components/admin/today/WaitAction.tsx`. A13's per-round "You marked it ready for review" history is not stored (only the latest `readyForReviewAt`). Copy written: "Resent 1 time, last on <Mon D>"; "Reminded ..." for every payment gate, not only deposits; "Resent ..." for milestones; "Resent through DocuSign."; "Already resent in the last 24 hours. Try again tomorrow."; "Only a contract out for signature can be resent."; "Could not reach DocuSign, so nothing was sent. Try again.". A15 keeps Sync status next to Resend (the board shows only Resend).
- R7: no board shows filter pills or pagination on A24 to A27, so none were added. Left out: A26 "Send reminder" (R9), A25 "Generate" on draft rows (generation creates a new contract), A26 "On signing" due text (no field; shows "Not set"). Empty-state copy written ("No projects yet." and similar).
- R8 choices to confirm: only drafts can be deleted (a published note is unpublished first); Unpublish keeps the publish date; the body may be empty on a draft but not on publish; publish times are entered and shown in America/New_York. Copy written: "Unpublish", "Save changes", "Publish date", "Delete this draft? This cannot be undone.", the four empty states, validation messages. Imported posts show "Updated" as the import time. Image uploads remain a later decision (spec open item).
- R9 owner actions before notifications reach clients: request SES production access (the account is in the sandbox, which only delivers to verified addresses); grant the app's AWS credentials `ses:SendEmail` on the `destinlmincy.com` identity (policy in `docs/environment.md`); set `NOTIFY_FROM_EMAIL` and `NOTIFY_ADMIN_EMAIL`. Email copy is new and needs review (subjects and bodies are listed in the R9 commit and `lib/notifications/events.ts`). Known gaps: switching "approval required" on for a milestone already in review sends no email; every active client user gets the contract email, not only the signer; a nudge touches the milestone's `updatedAt`, so an open edit form reports it changed; never put `NOTIFY_FROM_EMAIL` in `.env` (integration tests load it and would try real sends).
- Terms and Privacy carry an added visible notice "Draft pending attorney review. Not yet in effect." (the boards show none; the spec requires the draft to be marked).
- Clerk instance: Apple, Facebook and Google sign-in are enabled, so M12/M13 show three provider buttons where the boards show only "Continue with Google". Clerk's sign-up button reads "Continue", the board "Create account". Both are Clerk dashboard or localization choices.
- The Olympia slide art shows "Book Now" buttons although the salon takes no online bookings; it is the stand-in art the spec already lists for replacement.
- `content/blog/agents-as-a-service-explained.md` description ends "how DLM Agency builds them"; the M08 board reads "how they get built". Not changed (the board may be abbreviating).

## Current Goal

- Settle the two open business decisions (project status duplication, payment-gate scoping), then run the manual verification list in Session Notes, then deploy per `docs/deployment.md`.

## What Is Complete

- Units 01 through 16. Every planned unit in `context/specs/00-build-plan.md` is implemented and the detailed record is under Completed below.
- Stripe API invoice/payment-link creation stays deferred by design (project overview, Deferred list). Manual attachment with the fields needed for later automation is in place.

## Completed

- Created six-file context pack.
- Created local branch `nextjs-application-overhaul`.
- Captured the product pivot from static Eleventy marketing site to authenticated Next.js application.
- Selected client relationship as the primary business object.
- Defined V1 domain model: client relationships, client users, applications/sites, projects, contract templates and versions, payment gates, subscription references, milestones, deliverables.
- Selected app-owned contract templates with DocuSign for signatures only.
- Selected block-based contract editor with versioned database-managed templates.
- Selected S3 private bucket for generated and signed PDFs.
- Selected Dockerized local Postgres for development and RDS Postgres only when deployment/client need justifies cost.
- Selected Clerk for auth and subscriptions, Stripe for custom project invoices/payment links.
- Selected link-only deliverables for v1.
- Added a hard design rule against generic AI/vibe-coded UI tropes and decorative gradient overuse.
- Adopted `context/frontend-design-taste.md` as the authoritative ruleset for frontend visual design and UI copy, wired into the workflow rules, code standards, UI context, and Unit 01 spec.
- Committed a brand direction: approachable, human, trustworthy. Keep the deliberate blue/gold/silver palette (recalibrated for warmth: deeper blue, gold as sparing signal/warmth, silver as structural neutral, plus warm neutrals). Retire Orbitron and Rajdhani in favor of Zilla Slab over Hanken Grotesk. Lead with real photography of Destin and first-person voice.
- Decided: ship light and dark mode as first-class themes from the start, built on semantic theme-resolved tokens; dark is a warm dark, not the old cold blue-black; both verify WCAG AA.
- Decided: the hexagon is a core, integrated motif and the signature layout primitive (brand mark plus hex geometry in page elements), never a glowing neural-canvas background; dashboards stay rectangular with hex used only as markers/accents.
- Decided: Zilla Slab is the display/headings face and Hanken Grotesk is the body/UI face for the Next.js app.
- Decided: fonts must be self-hosted from Fontsource WOFF2 files. Do not use Google Fonts or external font requests in production.
- Decided: canonical brand colors are Blue `#2675e9`, Gold `#ffd700`, Silver `#c0c0c0`.
- Decided: Unit 01 will stage Next.js alongside the existing Eleventy site. This branch is the launch path; when merged to `master`, the Next.js app is intended to ship.
- Decided: Unit 01 will include a restrained motion foundation: CSS motion tokens, `prefers-reduced-motion`, subtle hex-based public atmosphere, and small structural hover/focus transitions. It will not use particle fields, neural canvases, shimmer text, bouncing badges, blanket scroll fade-ups, or an animation dependency without a concrete CSS limitation.
- Implemented Unit 01 foundation: Next.js App Router, strict TypeScript config, metadata defaults, semantic theme tokens, self-hosted Zilla Slab and Hanken Grotesk fonts, persisted light/dark theme control, CSS-only hex atmosphere, public header/footer, and migrated public routes for `/`, `/about`, `/services`, `/work`, and `/contact`.
- Preserved legacy Eleventy source and moved legacy commands behind explicit `legacy:*` scripts.
- Confirmed `elatum/` has already been deleted by the owner and is not a protected migration area.
- Merged Unit 01 into `nextjs-application-overhaul` after CodeRabbit review and follow-up fixes.
- Selected Prisma for the data layer.
- Implemented Unit 02 data foundation: Dockerized local Postgres on host port `5434`, Prisma config/schema, generated-client workflow, initial migration, deterministic seed data, and a server-side Prisma client helper.
- Added baseline schema shells for client relationships, client users, applications/sites, projects, contract templates and versions, payment gates, subscription references, milestones, and deliverables.
- Documented the local database workflow and RDS production target in `docs/data-foundation.md`.
- Implemented Unit 03 Clerk auth and access control: `@clerk/nextjs` SDK, `proxy.ts` (Next.js 16 renamed `middleware.ts`) running `clerkMiddleware()` to require sign-in before `/portal` and `/admin` render, `<ClerkProvider>` in the root layout, and `/sign-in`/`/sign-up` routes using themed Clerk components (`SignIn`/`SignUp` with an `appearance.variables` mapping to the site's semantic tokens, not custom auth screens).
- Added `lib/auth/admin-allowlist.ts` (parses the `ADMIN_EMAILS` env allowlist, case-insensitive/trimmed) and `lib/auth/client-membership.ts` (Prisma lookup of a Clerk user id against `ClientUser`/`ClientRelationship` from Unit 02).
- Added spartan placeholder pages: `/portal` (shows the linked client relationship name, or a "no client relationship on file" contact message for signed-in users with no membership) and `/admin` (returns 404 via `notFound()` for signed-in non-admins; renders a minimal operator console for allowlisted admins). Real dashboards remain Unit 12/13 scope.
- Documented Clerk env vars in `.env.example`: `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`, `ADMIN_EMAILS`. Real keys live in gitignored `.env.local`, pulled via `clerk env pull` after linking the repo to the existing `destinlmincy.com` Clerk application.
- Did not wire sign-in/portal/admin links into `SiteHeader`/`SiteFooter` nav; that was judged out of this unit's listed scope and is deferred to whichever unit builds the real portal/admin shells (Unit 12/13).
- Discovered and fixed a Clerk instance configuration defect that would have broken real sign-ins: `organization_settings.force_organization_selection` defaulted to `true` on the new Clerk application, forcing every user through an organization setup screen this project's v1 does not use. Disabled it permanently on the development instance. If a production Clerk instance is created later (Unit 15), the same setting must be disabled there too.
- Implemented Unit 04 client relationship core: admin list/create/view/edit for client relationships under `/admin/relationships`, lifecycle updates from the detail view, and Clerk-backed client user attach/list/remove with shared access (no roles).
- Extended the schema additively (migration `add_relationship_contact_and_client_user_status`): `ClientRelationship` gained `legalName`, `primaryContactName`, `primaryContactEmail`, `primaryContactPhone`; `ClientUser` gained `status` (`ClientUserStatus` enum: `ACTIVE`, `REMOVED`, default `ACTIVE`). The lifecycle enum already contained all nine spec states from Unit 02 and was not changed. Removal is a soft deactivate (`REMOVED`), so membership history is kept and re-attaching the same email reactivates the row instead of duplicating it.
- `findClientMembershipByClerkUserId` now matches only `ACTIVE` memberships, so removing a client user actually revokes portal access.
- All Unit 04 mutations are server actions in `app/admin/relationships/actions.ts`; every action re-checks the admin allowlist server-side (`lib/auth/require-admin.ts` wraps the Unit 03 pattern for pages and actions), validates input at the boundary (`lib/relationships/validation.ts`: required name, length ceilings, email shape, lifecycle enum membership), and returns field-level errors instead of throwing.
- Client user attachment resolves the email against the Clerk development instance with `clerkClient().users.getUserList({ emailAddress })` and stores the Clerk user id, normalized email, and display name on `ClientUser`; an unmatched or unverified email returns a clear form error requiring signup and verification, and duplicates are rejected.
- Relationship slugs are generated server-side from the name (lowercase, diacritics stripped, numeric suffix on collision) and are intentionally stable across renames.
- Unit 04 CodeRabbit follow-up completed cleanly at commit `1841883`, then Unit 04 merged to `master` through PR #7 (`63e4f90`).
- Dependabot security remediation merged through PR #8 (`88de819`).
- Added the square DLM logo asset to `master` at commit `047f510`.
- Implemented Unit 05 applications/sites and projects: additive Prisma models and migration, relationship-scoped admin list/create/edit/archive workspaces, project-to-application attachment, new-asset tracking, operational URLs and dates, and read-only active work in the client portal.
- Added reusable Unit 05 boundary validation plus unit, PostgreSQL integration, and Playwright E2E coverage. Live E2E verified authorized admin CRUD/archive, invalid URL rejection, contradictory create-state rejection, form-value retention after errors, project attachment, client read-only visibility, archived-record filtering, and signed-in non-admin 404 behavior.
- Made project create/update writes serializable so an application/site cannot be archived between selection validation and persistence; added a concurrent archive/save integration regression test. Typecheck, unit tests, PostgreSQL integration, production build, and the uncommitted CodeRabbit review all pass. Committed-review findings were resolved by enforcing the create-time new-asset/attachment invariant inside the write boundary with an integration regression test, typing project application options from the shared generated status contract, and preventing Unit 05 E2E database setup unless destructive access is explicitly enabled for the exact `destinlmincy_test` database or `unit05_e2e` schema.
- Unit 05 passed its final committed CodeRabbit review with zero findings and merged to `master` through PR #9 (`86cb7a2`).
- Remediated Dependabot alert #131 by overriding Prisma's development-only transitive `mysql2` dependency from `3.15.3` to `3.24.3`. `npm audit` reports zero vulnerabilities; typecheck, unit tests, PostgreSQL integration, production build, and the safely skipped E2E gate pass.
- Added unit coverage for relationship form validation and slug generation in `lib/relationships/validation.test.ts`, registered in `npm test`; resolves the deferred Unit 04 test gap in `context/current-issues.md`. No runtime behavior changed.

- Implemented backend data layer for Units 05-11: extended Prisma schema with ApplicationSiteType (already existed), ProjectStatus (added ACTIVE, ON_HOLD, COMPLETE), ContractStatus, PaymentGateType, MilestoneApprovalAction, DeliverableType, DeliverableVisibility enums; added Contract and MilestoneApproval models; extended ApplicationSite (archivedAt), Project (startDate, clientFacingDescription, archivedAt), ContractTemplateVersion (blocks, variables, archivedAt), PaymentGate (paymentType, amount, currency, dueDate, requiredBeforeWork, stripeUrl, stripeId), Milestone (clientFacingUpdate, paymentDependencyId, approvalRequired), Deliverable (type, notes, visibility); created query files in lib/applications/, lib/projects/, lib/contracts/, lib/payments/, lib/milestones/; created server action files for applications, projects, contracts, payment gates, milestones under app/admin/relationships/[id]/; created lib/portal/actions.ts for client approval flow.

- Implemented Unit 06 contract template editor: block-based templates (heading, paragraph, clause, variable, table, fee schedule, milestone list, signature placeholder), draft/publish/archive lifecycle, immutable published versions, new draft versions started from a published version. Correction: this line overstated the original work. Only the five text block types shipped at the time; `table`, `feeSchedule`, and `milestoneList` were added in the 2026-10-26 stabilization pass.
- Implemented Unit 07 contract generation and storage: `@react-pdf/renderer` document in `lib/pdf/contract-pdf.tsx` with client and admin signature anchor strings, generated PDFs uploaded to the private S3 bucket (`lib/storage/s3.ts`, AES256 SSE) with database metadata pointing at the object.
- Implemented Unit 08 DocuSign flow: JWT user-token auth with a `consent_required` error path, envelope creation with client signer plus admin countersignature via anchor tabs, Connect webhook at `app/api/webhooks/docusign/route.ts` with HMAC verification and status mapping, and signed PDF archival to S3 on completion.
- Implemented Unit 09 Stripe payment gates: `PaymentGate` model (type, amount, currency, due date, required-before-work flag, Stripe URL and ID, status PENDING/ATTACHED/PAID/WAIVED), admin create and edit with boundary validation (https-only Stripe URL, project must belong to the relationship, ATTACHED requires a URL), portal payments page with amount, due date, derived overdue state, and the Stripe link while open, and a start gate that blocks a project from moving into ACTIVE or IN_PROGRESS while a required gate is unpaid and not waived. Dead duplicate payment modules from the parallel worktree merge were removed.
- Implemented Unit 10 Clerk subscriptions: `SubscriptionReference` records per relationship (hosting or maintenance, optionally tied to an application/site or project), portal entitlement checks through Clerk Billing `has({ feature })`, and CANCELED grace through the current period end.
- Implemented Unit 11 milestones and deliverables: milestones with target dates, status, client-facing updates, approval requirement, approval records with actor and timestamp, and link deliverables with visibility filtering.
- Implemented Unit 12 client portal v1: contracts and signature status, payments, subscriptions, projects and milestones, approve or request changes on milestones, link deliverables, all behind Clerk auth plus active `ClientUser` membership checks.
- Implemented Unit 13 admin client hub: relationship overview with action items (pending payment gates, overdue milestones), project status summary, and section links for users, applications/sites, projects, contracts, payment gates, subscriptions, milestones, deliverables.
- Implemented Unit 14 blog: Markdown posts in `content/blog/`, index and post routes, RSS feed, sitemap, Open Graph metadata.
- Implemented Unit 15 EC2 deployment: `docs/deployment.md` runbook with Nginx config, PM2 ecosystem, environment variables, migration and rollback steps, and DNS cutover from the retired static site. `.env.example` documents every variable.
- Fixed `next build`: `docusign-esign` ships AMD `define()` wrappers Turbopack cannot parse, including through `serverExternalPackages` tracing. `lib/docusign/client.ts` now loads the SDK with a runtime Node `require` invoked through `Reflect.apply`; the compiled chunk was inspected to confirm the real require survives and resolves from `node_modules`.
- Implemented Unit 16 legacy cleanup: removed `.eleventy.js`, `src/`, root `index.html`, `DEPLOY_AWS.md`, the `legacy:*` and `clean` scripts, and the `@11ty/eleventy` and `rimraf` dependencies; preserved brand assets under `public/img/brand/`; rewrote `README.md` and `ROADMAP.md`; dropped `src` and `_site` from `tsconfig.json` excludes and `.gitignore`.
- Verification at the end of this pass: `npm run typecheck` clean, `npm test` 191 passing, `npm run build` passing with every route listed.
- Factory job 002 consolidated the branches on `factory/002-consolidate-feature-branches` (cut from `nextjs-application-overhaul` `699309f`): `--no-ff` merges of `factory/001-relationship-validation-tests` (`b6d0789`) and `origin/claude/gifted-cerf-8z962j` (`9f091b2`). gifted-cerf already contained `claude/project-summary-xtmKQ`, `feat/admin-ui-units-05-13`, `feat/backend-data-layer`, and `feat/portal-blog-units-12-14`. `unit-06-contract-template-editor` (`082ce97`) was not merged; its hardening was ported by behavior. The only conflict was `package.json` (gifted-cerf's file plus the factory/001 test).
- Ported the unit-06 hardening (`493542f`, `f9d9445`, `e5a7027`, `082ce97`) onto gifted-cerf: DocuSign sends claim the contract first so concurrent sends create one envelope (`lib/docusign/workflow.ts`); the DocuSign webhook fails closed without a valid HMAC, envelopes request `includeHMAC`, and a contract becomes COMPLETE only after the signed PDF is in S3, with a `Contract.signedPdfArchiveClaimedAt` claim so concurrent completions upload once (`lib/docusign/completion.ts`, additive migration `add_contract_signed_pdf_archive_claim`); contract generation creates no row unless the PDF is stored and shows the admin every failure; template drafts are validated (`lib/contracts/template-validation.ts`) and saved with `ContractTemplate.updatedAt` as a concurrency token; milestone payment dependencies must be in the relationship and the milestone's project, and milestone updates carry `Milestone.updatedAt` as a concurrency token. Also fixed the template detail and generate pages (always 404 from swapped arguments) and the Windows test-mock helper. Every variable is in `.env.example` and `docs/environment.md`, which also holds the feature test checklist.

## In Progress

- Nothing in code. The acceptance-testing stabilization pass closed on
  2026-10-26 with unit tests, database integration tests, typecheck, build, and
  `npm audit` all clean. Manual verification against live services is next.

## Next Up

- Decide the items under **Open Decisions Needing The Owner**. Decisions 1 and
  2 both imply a migration, so settling them before real data accumulates is
  cheaper than after.
- Manual verification against live services (follow the checklist in
  `docs/environment.md`), then production deployment.
- After verification: decide whether Stripe API invoice/payment-link creation
  (deferred from Unit 09) is worth building, or whether manual attachment is
  enough for current volume.

## Open Questions

- Resolved: blog content format is Markdown (`content/blog/*.md`, gray-matter plus remark).
- Resolved: PDF engine is `@react-pdf/renderer`.
- Resolved: DocuSign uses JWT user-token auth with an impersonated user and Connect webhooks for status.
- Resolved: reverse proxy is Nginx, process manager is PM2.
- Resolved: payment gates store `stripeUrl` and `stripeId` (invoice `in_...` or payment link `plink_...`) for later API automation.
- Open: Clerk Billing plan names, pricing, and the exact entitlement keys. The portal reads `entitlementKey` from each subscription record; real keys must be set during verification. As of 2026-10-26 the entitlement is enforced: an `ACTIVE` record whose key is not held now reads "Not entitled" instead of "Active", so a wrong key is visible rather than silently ignored.
- Open: payment-gate scoping versus Spec 09's contract attachment. Assessed with a recommendation in **Open Decisions Needing The Owner**, decision 2.
- Open: duplicate `ProjectStatus` pairs. Assessed with a recommendation in **Open Decisions Needing The Owner**, decision 1. Note that the admin project form currently offers all eight values, so an operator sees both halves of each synonym pair.
- Open: `GEMINI.md` and `NORA_PROMPT_Example.md` at the repo root predate the Next.js app and are not referenced by anything. Delete or archive.
- Resolved (2026-10-26): all 8 Unit 06 block types exist. `table`, `feeSchedule`, and `milestoneList` were added through the editor, validation, persistence, and PDF rendering.
- Resolved (2026-10-26): `GET /api/contracts/[contractId]/download?doc=generated|signed` issues a 5-minute presigned URL after a server-side admin-or-membership check. Linked from the admin contracts table and the portal contracts table.
- Resolved (2026-10-26): `reconcileContractStatus` plus the admin **Sync status** action pull the envelope's current status. Completion still runs through signed-PDF archival.
- Open (factory 002): there are no DB-level immutability triggers for published template versions or generated contracts; immutability is enforced only in application code.
- Open (factory 002): there is no local S3 emulator in this branch's `docker-compose.yml`; contract storage testing needs a real private bucket. (A `destinlmincy-minio` container exists on this machine from another branch and shows up as an orphan when running `docker compose up`.)
- Resolved (2026-10-26): `addMilestoneApproval` enforces relationship/project scope, `approvalRequired`, and a `READY_FOR_REVIEW` status in one transaction, then moves the milestone to `APPROVED` or back to `IN_PROGRESS`.
- Resolved (2026-10-26): the signed PDF has its own `signedS3Key`/`signedS3Bucket` columns. Previously overwritten generated keys are not recoverable and were set to NULL rather than left pointing at the signed object.
- Open (factory 002, deferred from unit-06 `493542f`): milestone payment dependency scope is enforced in application code only. A DB-level guarantee needs a relation from `Milestone.paymentDependencyId` to `PaymentGate` with a composite (gate, relationship, project) key, which the schema does not have.
- Open (factory 002, deferred from unit-06 `082ce97`): a payment gate referenced by a milestone can still be moved to another project from the gate edit page, breaking the dependency scope after the fact. unit-06 blocked this with a trigger; here it needs either a trigger or a check in the gate update path.
- Open (factory 002): contract variable blocks store the variable key as free text. Renaming or removing a variable in the editor leaves blocks pointing at the old key, which the PDF renders as `[key]`.

## Architecture Decisions

- Target app runtime is Next.js on EC2, replacing the current S3/CloudFront-only static deployment model.
- Clerk is the provider for authentication and subscription entitlements.
- Stripe handles project-specific invoices/payment links.
- DocuSign handles signatures after the app generates contract PDFs.
- Admin v1 uses email allowlist, not Clerk orgs.
- Client relationships support multiple client users in v1, with shared access.
- Client roles/permissions are deferred but anticipated.
- Contracts use one designated client signer in v1 and admin countersignature.
- Contract templates use draft, publish, and archive lifecycle.
- Published contract template versions are immutable.
- Generated contracts can be regenerated from template/version and fields, but not free-edited.
- Applications/sites are separate from projects because projects may modify existing assets.
- Applications/sites are admin-created in v1; client request flow is deferred.
- Client portal v1 includes contracts, payments, subscriptions, milestones, approvals, and link deliverables.
- Messaging and support tickets are deferred.
- Production database target is RDS Postgres, but Dockerized local Postgres is used until deployment/client need justifies RDS cost.
- Prisma is the selected ORM and migration system.
- Local Docker Postgres uses host port `5434` to avoid conflicts with other local Postgres services.
- UI implementation must avoid generic AI/SaaS visual tropes; gradients require a documented functional or brand reason.
- Clerk is linked via the `clerk` CLI to the existing `destinlmincy.com` application (development instance); `/portal` is the client portal route name (architecture's "/portal or /dashboard" choice) and `/admin` is the operator route. Both are gated by `proxy.ts` (Next.js 16's renamed `middleware.ts`; `clerkMiddleware()` itself is unchanged) plus a server-side check in the page component (membership lookup for `/portal`, `ADMIN_EMAILS` allowlist for `/admin`).
- Brand evolves the existing blue/gold/silver identity toward approachable/human/trustworthy rather than rebranding; the cold sci-fi execution (electric-blue glow, neural-canvas atmosphere, Orbitron) is retired.
- Zilla Slab and Hanken Grotesk replace Orbitron and Rajdhani in the Next.js app.
- Font roles are strict: Zilla Slab for display/headings/markers, Hanken Grotesk for body/UI.
- Production font loading is self-hosted only.
- Canonical brand palette: Blue `#2675e9`, Gold `#ffd700`, Silver `#c0c0c0`.
- Next.js will be staged alongside Eleventy during Unit 01; full Eleventy cleanup waits until Unit 16.
- Public-site motion should reinforce the hex motif and orientation through restrained CSS-first treatments; dashboards stay motion-light and do not inherit marketing atmosphere.
- `nextjs-application-overhaul` is the base and merge target for all unit and factory work until the owner merges it into `master`.

## Open Decisions Needing The Owner

Two recorded inconsistencies were assessed in the stabilization pass. Neither
was changed: both encode product semantics, and both need a data migration
that rewrites existing rows. Each needs an explicit decision from the owner.

### 1. Duplicate project statuses

`enum ProjectStatus` carries eight values with three synonym pairs:
`ACTIVE`/`IN_PROGRESS`, `ON_HOLD`/`PAUSED`, and `COMPLETE`/`COMPLETED`.

What this currently causes:

- `components/admin/ProjectForm.tsx` builds its status select from
  `PROJECT_STATUS_VALUES`, which is `Object.values(ProjectStatus)`. The
  operator is therefore offered all eight, including both halves of each
  synonym pair, with no indication that two choices mean the same thing.
- `WORK_STARTED_PROJECT_STATUSES` in `lib/client-work/types.ts` has to list
  both `ACTIVE` and `IN_PROGRESS` so the required-payment gate is not
  bypassed. That is defensive duplication, and a future synonym added without
  updating this list would silently open a payment-gate bypass.

**Recommendation: collapse to the five values Unit 05 names.**
`context/specs/05-applications-sites-projects.md` line 26 is explicit: "Use
status: planned, in progress, paused, completed, or archived." So the canonical
set is `PLANNED`, `IN_PROGRESS`, `PAUSED`, `COMPLETED`, `ARCHIVED`, and
`ACTIVE`, `ON_HOLD`, and `COMPLETE` are the non-spec additions to retire.

Doing it needs, in order: a data migration mapping `ACTIVE` to `IN_PROGRESS`,
`ON_HOLD` to `PAUSED`, and `COMPLETE` to `COMPLETED`; then dropping the three
retired labels (Postgres cannot remove an enum label, so this means creating a
new type and swapping the column); then simplifying
`WORK_STARTED_PROJECT_STATUSES` to `["IN_PROGRESS"]` and the label/tone maps.
Audit the production `projects` table first: the local test database has no
project rows, so the real distribution is unknown.

Confirm before this runs. It rewrites existing status values.

### 2. Payment gate scoping

`context/specs/09-stripe-payment-gates.md` says "Attach payment gate to the
contract it belongs to", and `context/architecture.md` says "Project payment
gates are contract-specific". The `PaymentGate` model has
`clientRelationshipId` and an optional `projectId`, and no `contractId`. The
spec's own checklist already records the gap.

**Recommendation: add an optional `contractId` rather than replacing the
existing scope.** A gate genuinely belongs to a contract's payment terms, which
is what the spec is describing, but two things argue against making it the only
scope:

- Relationship-scoped gates already exist in the data model and in the portal
  (a retainer that predates any contract has nowhere else to hang).
- The work-start gate in `lib/client-work/project-writes.ts` is keyed on the
  project, so moving the scope wholesale to the contract would require
  reaching a project through its contract, which is not currently modelled.

So: add `contractId String?` with the same relationship-scoped compound foreign
key the other relations use, surface it in the gate form as an optional
"Attached contract", and leave the project and relationship scopes intact.
Existing rows keep working with a null `contractId`, so the migration is
additive and non-destructive. Whether a contract-attached gate should also
block work on that contract's project is the part the specs do not answer.

### 3. Fee schedule amounts are text, not money

The `feeSchedule` block stores `amount` and `dueOn` as strings. That was chosen
so a template can interpolate a variable (`{{depositAmount}}`) and because
payment obligations are modelled separately by `PaymentGate`, which
`context/code-standards.md` requires be kept distinct. The cost is that the app
cannot total a schedule or check that it matches the contract value. If the
owner wants typed amounts with computed totals, that is a different block
shape and a decision to make before templates are in real use.

### 4. Subscription entitlement gates nothing yet

`resolveSubscriptionAccess` is implemented and tested, but nothing in the app
consumes it as an access gate: its one caller is the portal subscriptions page,
where it drives display. What a hosting or maintenance entitlement should
actually unlock is undecided, so no gate was invented.

### 5. Admin override cannot cut off access

Unit 10 says an admin override may "extend or cut off" access.
`SubscriptionReference.status = OVERRIDDEN` can only grant it. Cutting access
off is reachable today through `CANCELED` with a past period end or `PAUSED`,
so nothing is blocked, but the override is not expressible in both directions
and is not separately logged (no actor, reason, or audit row), which Unit 10
asks for. Needs a decision before overrides are relied on.

## Acceptance Stabilization Pass (2026-10-26)

What was fixed, with verification, is listed in `context/current-issues.md`
under "Resolved In The Stabilization Pass". Notes that affect how the project
is built or run:

- The missing `remark`, `remark-html`, and `docusign-esign` modules were an
  incomplete local install, not a repository defect. `npm ci` is the fix.
  `npm ci` on this machine leaves three install scripts unapproved
  (`@prisma/engines`, `esbuild`, `prisma`); both tools still work, so no
  approval was granted.
- Database integration tests were run against a dedicated `destinlmincy_test`
  database on the same Docker Postgres, created for this pass. The existing
  `destinlmincy_dev` database has drifted (it holds 15 migrations that are not
  in this branch and is missing this branch's two, and its `contracts` table
  has no `s3Key` column), so it was left untouched rather than reset. Run
  integration tests with `DATABASE_URL` pointed at `destinlmincy_test`.
- Four new migrations exist. `20261026120000_separate_signed_contract_pdf_reference`
  is the only one that rewrites existing data: it nulls `s3Key`/`s3Bucket` on
  rows whose key has the signed-archive shape. That affected zero rows locally
  and matters only for a database with archived contracts. Review it before
  running `npm run db:deploy` against production.
- `MilestoneStatus` gained `READY_FOR_REVIEW` and `APPROVED`. Existing
  milestones keep their status, but a milestone must now be moved to
  `READY_FOR_REVIEW` before a client can approve it. Any milestone currently
  relying on `approvalRequired` alone to show the portal approval form will
  stop showing it until an admin sets that status.
- `SendEnvelopeOptions` now requires `contractId`, written onto each envelope
  as the `appContractId` custom field. Recovery depends on it, so envelopes
  created before this change cannot be matched by `findEnvelopesForContract`.

## Session Notes

- Existing working tree had unrelated modifications before context setup. Preserve them.
- Existing docs (`README.md`, `ROADMAP.md`, `DEPLOY_AWS.md`) describe the old static-site plan and will need revision in a later documentation unit.
- Unit 01 verification passed locally with `npm run typecheck`, `npm run build`, and `npm run legacy:build` using the system npm CLI path because the user-level npm shim points to a missing npm install.
- Production Next server was smoke-tested at `http://127.0.0.1:3000`; migrated public routes returned 200 and mobile/desktop screenshots were checked with Edge headless. Final handoff server is `next dev` on the same URL.
- Fixed Unit 01 theme initialization warnings: moved the inline bootstrap to Next's `Script` component and made the React theme toggle own its hydrated label/click state. Verified with `npm run typecheck`, `npm run build`, and an Edge console capture against a production build on `http://127.0.0.1:3001`.
- Addressed CodeRabbit review findings for Unit 01: validated the contact `topic` query parameter server-side, fixed CSS stylelint formatting, and kept theme changes functional when localStorage persistence is blocked.
- Fixed development theme-toggle hydration through forwarded hosts by allowing `127.0.0.1` and `*.ngrok-free.app` in Next dev origins, then restarted `next dev` on port 3000 and verified the toggle on `http://127.0.0.1:3000`.
- Unit 02 verification passed locally with Dockerized Postgres healthy on port `5434`, `npm run db:migrate -- --name init`, `npm run db:seed`, `npx prisma migrate status`, a Prisma read-count probe, `npm run typecheck`, and `npm run build`.
- During Unit 02 verification, `localhost:5432` resolved to an existing host Postgres service. The local database contract was moved to `127.0.0.1:5434`.
- `npm audit --omit=dev` reports moderate advisories in Prisma's dev server dependency and Next/PostCSS. The suggested fixes are breaking downgrades, so they were not applied in Unit 02.
- Addressed committed CodeRabbit follow-up for Unit 02 by centralizing the `DATABASE_URL` invariant in a side-effect-free helper, reusing it from the Prisma client and seed script, and caching newly created Prisma clients on `globalThis`.
- Addressed PR #5 CodeRabbit findings: shared contact topic options (adds `agent-ops`), typed page `metadata` exports, header DOM/tab order, shared theme storage key in `lib/theme.ts`, loopback-only Docker Postgres port, trimmed `DATABASE_URL` validation, `navItems` `as const`, compound `[id, clientRelationshipId]` constraints via the `enforce_relationship_scoped_compound_fks` migration (applied and reseeded locally without reset), Prisma locked in the Unit 02 spec, payment-gate spec narrowed to contract-scoped attachment per architecture, kickoff template read order now includes `context/current-issues.md`, and the kickoff bootstrap script rejects `--entry` paths that escape the target repo. The SVG apple-touch-icon finding is deferred to `context/current-issues.md` pending a committed square PNG asset.
- Unit 03 verification: `npm run typecheck` and `npm run build` both pass (`proxy.ts` shows as `ƒ Proxy (Middleware)` in the build route summary; `/portal`, `/admin`, `/sign-in`, `/sign-up` render as dynamic `ƒ` routes). Live HTTP checks against a local `next start` server (port 3101, to avoid an unrelated process already on 3000) confirmed signed-out behavior: `/`, `/about`, `/services`, `/work`, `/contact`, `/sign-in`, `/sign-up` all return 200; `/portal` and `/admin` return 307 to `/sign-in?redirect_url=...`.
- Signed-in behavior was verified live end-to-end (not just by construction) using three disposable Clerk dev-instance test users created and later deleted via the `clerk` CLI, driven through the real `<SignIn/>` UI with the gstack `/browse` headless browser: a user linked to the seeded `ClientUser` row saw the `DLM Demo Relationship` name on `/portal` and got a 404 on `/admin`; a user with no `ClientUser` row saw the "No client relationship on file" message on `/portal` and also 404 on `/admin`; a user added to `ADMIN_EMAILS` saw the operator console on `/admin` (200) and still got the "no relationship" message on `/portal` (proving the two checks are independent). All test users, the temporary DB link, and the temporary `ADMIN_EMAILS` addition were removed afterward; `npm run db:seed` was re-run to restore clean seed state.
- The `findClientMembershipByClerkUserId` and `isAdminEmail` helpers were also verified directly (by construction) against the real local database and real env parsing via a throwaway probe script (`prisma/tmp-unit03-probe.ts`, deleted before commit): found/missing/unknown membership lookups and case-insensitive/whitespace-trimmed allowlist matching all behaved as expected.
- Two Clerk development-instance settings had to be changed to complete a real password sign-in through the hosted `<SignIn/>` component: `auth_password.device_trust.enabled` (a "verify this new device" email-code challenge) was toggled off only for the duration of the browser test and restored to `true` afterward; `organization_settings.force_organization_selection` was toggled off and left off, because it forced every signed-in user through an organization-setup screen that this project's org-free v1 design does not use (see Architecture Decisions).
- Unit 04 verification: `npm run typecheck` and `npm run build` pass; the build route summary lists `/admin/relationships`, `/admin/relationships/new`, `/admin/relationships/[id]`, and `/admin/relationships/[id]/edit` as dynamic routes. The `add_relationship_contact_and_client_user_status` migration applied cleanly via `npm run db:migrate` (non-interactive, no `migrate diff` workaround needed) and `npm run db:seed` remains deterministic (seed now fills the new contact fields and adds a `REMOVED`-status client user to exercise the status filter).
- Unit 04 live verification ran against a production `next start` on port 3210 (port 3000 is occupied by an unrelated process) with two disposable Clerk dev-instance test users (deleted afterward) and the admin allowlist supplied via an `ADMIN_EMAILS` shell override so the committed `.env.local` was untouched. Verified in a real browser session (gstack `/browse`): admin created a relationship through the form (redirects to the detail view; slug `unit04-verification-co` generated server-side), edited it, moved lifecycle `LEAD` to `DISCOVERY` (persisted in Postgres), attached the Clerk-backed test client by email (row stored the real Clerk user id), saw it listed, removed it (row flipped to `REMOVED`, kept for audit), and re-attached it (same row reactivated, no duplicate). Invalid submissions returned field errors without crashing: empty name, malformed contact email, unknown attach email, duplicate attach.
- Unit 04 access checks verified live: signed-out requests to all four new admin routes 307-redirect to `/sign-in`; the signed-in non-admin client user received 404 from `/admin`, `/admin/relationships`, the detail route, `/new`, and `/edit`; the same client user's `/portal` showed only their own relationship name. Server actions re-checking `isAdminEmail` before mutating is verified by construction (every action guards before touching Prisma). Device trust was again toggled off for the browser session and restored to `true` afterward; test DB rows were deleted and the database re-seeded.
- Unit 04 admin UI design direction (per `frontend-design-taste.md` derivation): grounded, legible, calm. Existing semantic tokens only; blue for structure and links, gold reserved for the primary action and lifecycle hex markers, silver hairlines on rectangular panels; Zilla Slab headings over Hanken Grotesk UI; the repeated layout primitive is the hairline-bordered rectangular panel with uppercase table headers, and the hex appears only as small lifecycle status markers. Light and dark themes plus 375px mobile were checked via screenshots.
- CodeRabbit rate-limited during Unit 04 committed review on `unit-04-client-relationship-core` at commit `26e5be2`. Reported reset delay: 16 minutes from first limit hit. Manual rerun required after reset.
- CodeRabbit rate-limited AGAIN during Unit 04 committed review at commit `b172fca` (2026-07-14 06:52 EDT / 10:52 UTC). The review suspended before completing — CodeRabbit reported "Review limit reached" and offered an **8-minute reset delay**. Partial findings were emitted before suspension. Manual action: wait for the reset, then re-run `coderabbit review --type committed --plain --base master` to obtain the complete finding set before merging Unit 04.
- CodeRabbit rate-limited again at commit `b5605b6`; offered a **17-minute reset delay** as of 2026-07-14. Loop paused; awaiting retry.
- Addressed sixth-pass Unit 04 review findings on commit `350df9b`: slug suffix ceiling, edit form remount key, disabled button hover handling, aria-invalid exposure, dynamic alert role, simplified contact rendering. Findings tracked and resolved in `context/current-issues.md`.
- Addressed seventh-pass CodeRabbit findings on commits `7e102de` and `c1e7f2c`: exported `SLUG_MAX_LENGTH` with collision-safe slug candidate generation, and retained submitted lifecycle value on failed `LifecycleControl` submit via `useActionState`. `context/current-issues.md` updated; `context/progress-tracker.md` aligned.
- CodeRabbit rate-limited again at commit `c1e7f2c`; offered a **12-minute reset delay**. Automatic retry queued (`proc_7e2afcddcc7e`). Loop resumes on completion.
- Addressed eighth-pass Unit 04 review on commit `fb23233`: narrowed slug-collision retry to `isUniqueConstraintError(error, "slug")` so unrelated `P2002` violations no longer burn retries. Next step: final coderabbit review to confirm clean status before PR/merge.
- Addressed ninth/tenth-pass findings on commit `a68d38b`: exact-candidate slug collision lookup via `findUnique` instead of broad `startsWith`, and aligned `.link-button--danger:disabled` with `pointer-events: none`.
- Addressed eleventh-pass finding on commit `35879ed`: remove membership buttons now carry contextual `aria-label` props for screen reader clarity. Final review in flight.
- CodeRabbit rate-limited again at commit `35879ed`; offered an **17-minute reset delay**. Automatic retry queued (`proc_9b493e36cc67`). Loop resumes on completion.
- Addressed twelfth-pass findings on commit `ec320bc`: extracted shared `relationshipDateFormatter` into `lib/relationships/format.ts`, added enum-order dependency comment in `queries.ts`, consolidated duplicate entries in `context/current-issues.md`. Final review queued.
- Addressed follow-up CodeRabbit findings: attach/remove actions now invalidate the relationships list as well as detail pages; lifecycle database failures retain the validated submitted lifecycle while invalid raw values remain untyped and fall back to the current value in the control; the attach email input remounts only after action-state changes so successful attaches clear it and errors retain it. Also replaced the Prisma create/update union cast with one shared writable-fields type and added CSS fallbacks for table `color-mix()` rules.
- Dependency security maintenance: refreshed the lockfile within existing semver ranges (Next 16.3.3, Prisma 7.10.0, and patched transitive dependencies) and pinned the Prisma config tree's `deepmerge-ts` override to 8.0.2. Local `npm audit` now reports zero vulnerabilities; the Dependabot alert count will update only after this branch is merged.
- Units 06 through 15 were built across parallel worktrees (`claude/wt-frontend`, `claude/wt-backend`, `claude/wt-qa`) and merged into `claude/project-summary-xtmKQ`; Unit 09 completion, the build fix, and Unit 16 were done on `claude/gifted-cerf-8z962j`, which was rebased onto that tip because the branch had been cut from `master` (Unit 05 only).
- `prisma generate` reads `DATABASE_URL` from `.env` (via `prisma.config.ts` and dotenv), while Next reads `.env.local`. Both need the variable locally; the README documents copying `.env.example` to both.
- On Windows, `mock.module` only matches file URLs, not bare `D:\...` paths; `__tests__/helpers/mock-package.ts` registers both. Without it, 31 Clerk-mocked tests fail on win32.
- Once the DocuSign webhook failed closed, a live test needs `DOCUSIGN_CONNECT_HMAC_KEY` set and a Connect secret key in DocuSign before any contract can complete. `docs/environment.md` makes it the first DocuSign step.
- Manual verification required before launch (no code can check these):
  1. DocuSign JWT consent grant for `DOCUSIGN_IMPERSONATED_USER_ID`, then an end-to-end send: generate contract, send, confirm anchor tabs land on both signature lines, both parties sign, contract reaches COMPLETE and the signed PDF appears in S3.
  2. DocuSign Connect: register the webhook URL, set `DOCUSIGN_CONNECT_HMAC_KEY`, confirm the real payload shape matches the status mapping in the route handler.
  3. S3 IAM: PutObject and GetObject on `S3_PRIVATE_BUCKET` with AES256 server-side encryption, Block Public Access on.
  4. Clerk Billing: portal subscription page with real entitlement keys, one active and one expired or canceled user.
  5. Stripe: paste a real invoice or payment-link URL into a gate, confirm the client sees and can open it, mark PAID, confirm the project can then start.
  6. Production: `npm run db:deploy` against the production Postgres, every variable in `.env.example` populated, `force_organization_selection` disabled on the production Clerk instance.
