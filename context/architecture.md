# Architecture Context

## Current State

The repo is a Next.js App Router application under `app/`, `components/`, and `lib/`, with Prisma over Postgres (Docker locally, RDS when justified), private S3 for contract PDFs, DocuSign for signatures, Clerk for auth, Stripe for subscription billing (Unit 18), and Stripe invoice/payment-link metadata for project payment gates. The legacy Eleventy source was removed in Unit 16. Production runs on EC2 behind Nginx under PM2; see `docs/deployment.md`.

## Target Stack

| Layer | Technology | Role |
| --- | --- | --- |
| Framework | Next.js App Router + React + TypeScript | Public site, blog, dashboards, route handlers |
| Runtime | Node.js on AWS EC2 | Server-rendered app runtime |
| Auth | Clerk | Sign-in, sign-up, sessions, user profile, protected routes |
| Admin Access | Email allowlist in env/config for v1 | Solo-admin authorization without Clerk org overhead |
| Subscriptions | Stripe Billing (Checkout, billing portal, webhooks) | Hosting and maintenance subscriptions, billed by card (Unit 18) |
| Custom Payments | Stripe invoices/payment links | Contract-specific upfront payments and deposits |
| Signatures | DocuSign API | Signature workflow after app-owned contract generation |
| Styling | Tailwind CSS plus CSS custom properties | Application styling while preserving brand tokens |
| UI Components | Local components, likely shadcn/ui where useful | Accessible dashboard, editor, table, and form primitives |
| Blog Content | `Note` rows in PostgreSQL (Markdown body), edited at `/admin/notes` | Publish without a commit or deploy (Unit 17 reverses Unit 14's repo-managed posts) |
| App Data | PostgreSQL | Client relationships, contracts, projects, payments, milestones |
| Dev Database | Dockerized Postgres container | Local development without early RDS spend |
| Production Database | RDS Postgres when justified | Durable managed database once deployment/client need exists |
| Document Storage | Private S3 bucket | Generated and signed contract PDFs |
| ORM | Prisma | Type-safe database access, migrations, and local seed workflow |
| Web Server | Nginx in front of Node | HTTPS termination/proxy on EC2 |
| Process | PM2 | Keep Next.js server running after deploy/reboot |

## System Boundaries

- `app/` - Next.js routes, layouts, route groups, route handlers, and metadata.
- `components/` - Reusable UI and feature components.
- `components/editor/` - Contract template editor blocks and controls when implemented.
- `lib/notes/` - Notes (the public blog): admin queries, validation, status rules and server actions. `lib/blog.ts` renders the public reads with remark.
- `lib/auth/` - Clerk helpers, admin allowlist checks, relationship access checks.
- `lib/billing/` - Stripe subscription billing (`subscriptions.ts`: Customers, Checkout, sync, billing portal, webhook events; `subscription-state.ts`: pure status and display rules) and the Today Stripe connection check.
- `lib/contracts/` - Template versioning, contract generation, PDF rendering, DocuSign orchestration.
- `lib/storage/` - S3 object storage and signed URL helpers.
- `lib/notifications/` - Email notifications through Amazon SES (Unit 17): client emails when something needs them (milestone ready for review, invoice attached, contract sent), admin emails on client approvals and change requests, and the manual payment reminder and milestone nudge (one per 24 hours, server-enforced). Delivery never fails the action that triggered it.
- `lib/dates/` - Calendar-date formatting for date-only values and the New York business day (today, month start, past-due rule). Builds on the zone helpers in `lib/notes/time.ts`.
- `lib/integrations/` - Integration event log (verified DocuSign webhook deliveries, signed-PDF archive failures) behind the admin Today Signals panel.
- `lib/db/` - Prisma client initialization and future data access helpers.
- `prisma/` - Prisma schema, migrations, and seed workflow.
- `docker-compose.yml` - Dockerized local Postgres development service.
- `public/` - Static assets that must be served directly.
- `context/` - Product, architecture, workflow, and unit specs. Not runtime application code.
- `public/img/brand/` - Brand assets preserved from the retired Eleventy site (logo variants, banners, wallpapers, ELATUM lockup).

## Data Model Boundaries

Primary relational model:

- Client relationships own users, applications/sites, projects, contracts, payment gates, subscriptions, milestones, and deliverables.
- Client users reference Clerk user IDs and belong to one or more client relationships.
- Applications/sites are ongoing assets. Projects are scoped work efforts.
- A project has one of five statuses (`PLANNED`, `IN_PROGRESS`, `PAUSED`, `COMPLETED`, `ARCHIVED`); only `IN_PROGRESS` means work has started. It stores one start date (`startDate`) and one client-facing description (`clientFacingDescription`). Archiving a project sets its status to `ARCHIVED`, and an archived project is hidden from the client portal, including by direct URL.
- Each milestone stores a `number` that is unique within its project ("Milestone 3"). A new milestone takes the project's highest number plus one, and numbers are never reassigned, so deleting a milestone leaves a gap.
- Contracts reference a published immutable template version.
- Contract templates are global (Unit 17): no client relationship owns them, one template serves every client, and each contract keeps the exact version it was generated from.
- A contract has its own `title`, set at generation (it defaults to the template's name and can be edited on the generate form). The boards, the PDF heading, the DocuSign document and emails show the title; renaming a template never changes it.
- Contract status moves forward only: `DRAFT`/`GENERATED`, `SENT_FOR_SIGNING`, `CLIENT_SIGNED`, `COMPLETE`, with `VOIDED` as the other end state. `CLIENT_SIGNED` is written when the envelope's client signer (recipient 1) has signed and the envelope has not completed; a later "sent" or "delivered" notification cannot downgrade it. `clientSignedAt` and `completedAt` store when the client signed and when both had signed, from DocuSign. They are instants, shown as New York days.
- A client sees a contract only once it has been sent (`SENT_FOR_SIGNING`, `CLIENT_SIGNED`, `COMPLETE`, `VOIDED`; `lib/contracts/visibility.ts`). Unsent contracts are not listed in the portal, and a non-admin download of one answers 404.
- The fee schedule block of a template stores real money: integer cents per row plus one currency for the schedule, with a computed total in the editor, the preview and the PDF. An amount cannot hold a `{{variable}}`. Versions and contracts saved before this keep their text amounts and are still read; they are never rewritten.
- Generated and signed contract PDFs are S3 objects referenced by database metadata.
- Payment gates reference Stripe invoice/payment-link identifiers or URLs. A gate belongs to a relationship and may also name a project and the contract whose terms it comes from (`contractId`, relationship-scoped compound foreign key). `paidAt` records when it was marked paid. Overdue is derived: the due day has ended in `America/New_York`.
- Date-only values (payment due dates, milestone and project target dates, project start dates) are stored at UTC midnight and are formatted and compared as calendar dates through `lib/dates/calendar.ts`, never in the server's time zone. "Today" and "this month" for the business are New York days.
- Subscriptions carry their price (`amountCents`, `billingInterval`) and their Stripe subscription id, and optionally attach to application/site or project records. A relationship has one Stripe Customer (`ClientRelationship.stripeCustomerId`). Records with no amount are legacy, hand-entered before Unit 18.

## Storage Model

- **Clerk**: user identity, sessions, account profile. Clerk Billing is not used.
- **Stripe**: invoice/payment-link/payment state for contract-specific project payments.
- **DocuSign**: envelope workflow, signer routing, signature status, and signature completion events.
- **PostgreSQL**: app-owned domain data, relationships, contract metadata, template versions, payment gate records, milestones, deliverables, audit-friendly records.
- **S3 private bucket**: generated contract PDFs and final signed PDFs under `contracts/`; Notes images under `notes/`, streamed by the app at `/media/notes/<name>` (the bucket itself stays private).
- **Amazon SES**: outbound notification email from the verified `destinlmincy.com` identity (`NOTIFY_FROM_EMAIL`).
- **Repo files**: public marketing copy. Blog posts moved to PostgreSQL in Unit 17 (`notes` table); post images are uploaded from the Notes editor to the private S3 bucket under `notes/` and served by the app at `/media/notes/<name>` (absolute image URLs still render).

## ORM And Migration Model

- Prisma is the selected ORM.
- `prisma/schema.prisma` defines the baseline relational schema.
- `prisma/migrations/` stores checked-in SQL migrations.
- `prisma/seed.ts` creates deterministic local development seed data.
- `DATABASE_URL` is the database contract for local, CI, and production database access.
- Local development uses Docker Compose Postgres on host port `5434` to avoid conflicts with other local Postgres services.
- Production uses RDS Postgres later. Unit 02 does not provision RDS.

## Auth And Access Model

- Public routes are readable without auth.
- `/portal` or `/dashboard` requires a signed-in Clerk user attached to a client relationship.
- `/admin` requires signed-in Clerk user plus explicit email allowlist.
- Admin authorization must not rely on client-side checks.
- Client relationship access must be verified server-side before reading contracts, projects, payments, subscriptions, milestones, or deliverables.
- V1 client users share access within the relationship. Record actor identity for approvals.
- Billing/subscription state must be checked from trusted Clerk/server data, not browser-supplied claims alone.

## Contract Flow

1. Admin creates/edits a contract template draft.
2. Admin publishes an immutable template version. Publishing runs in one transaction (`publishContractTemplateVersion`), only for a `DRAFT` template (an archived template cannot be republished), and only when the draft passes the publish checks (`lib/contracts/publish-checks.ts`).
3. Admin creates a contract from a published version, a title and contract-specific field values.
4. App generates a PDF and stores it in S3.
5. Admin sends generated PDF to DocuSign with one designated client signer and admin countersignature. The signer gets the "contract sent" email once, including when the send is recovered or adopted later.
6. App tracks DocuSign envelope status through API/webhooks. The client signer's own recipient status, from the Connect payload or `listRecipients`, moves the contract to `CLIENT_SIGNED`.
7. After both signatures, app stores final signed PDF in S3 and marks contract complete.

## Payment And Subscription Flow

- Project payment gates are contract-specific and tracked through Stripe invoice/payment-link metadata.
- V1 project payment records are manually attached by admin. A pasted payment link must be https on `stripe.com` or a subdomain.
- Later Stripe API automation can create invoices/payment links from app data.
- Hosting and maintenance subscriptions are Stripe subscriptions (Unit 18, `context/specs/18-stripe-subscriptions.md`): the admin sets the price, the client sets up payment on Stripe Checkout, the card is charged automatically, and the webhook keeps the record in sync. Stripe state is only written from data read back from Stripe. Concurrent syncs are ordered by this server's clock, which assumes one app server; more than one would need a Stripe-side order.
- Subscriptions may attach to a client relationship, application/site, or project.
- Cancellation defaults to access through the paid billing period end.
- Admin override can extend or cut off service access for edge cases; overrides must be visible and logged.
- **Owner decision (Unit 17): subscriptions are display only; nothing is gated until the owner defines what a subscription unlocks.** No route, download or feature checks subscription state.
- `/portal/subscriptions` shows the relationship's own `SubscriptionReference` record through `resolveSubscriptionDisplay` in `lib/billing/subscription-state.ts`, the same for every client user of the relationship. Any of them can set up payment, open the billing portal, or cancel; a cancellation always takes effect at the end of the paid period. The admin can also cancel at period end or undo a cancellation.

## Deployment Model

- EC2 hosts the Next.js runtime.
- A reverse proxy terminates HTTPS and forwards to the app process.
- Environment variables are managed on the instance or through AWS-managed secret storage.
- Development uses a Dockerized Postgres container.
- Production target is RDS Postgres, but RDS should not be provisioned until deployment/client need justifies the cost.
- S3 stores generated and signed contract PDFs from the first production contract workflow.
- Existing S3/CloudFront static deployment is legacy for the current Eleventy build and should not be extended for the Next.js server runtime without a clear reason.

## Invariants

1. Protected data is never exposed based only on client-side route hiding.
2. Admin access requires an explicit server-side authorization rule.
3. Client relationship data requires server-side relationship membership checks.
4. Published contract template versions are immutable.
5. Generated contracts cannot be free-edited outside the template/version plus field-value model.
6. Client-generated contracts are out of scope by design.
7. Signed contracts and generated PDFs are stored in private S3, not only on EC2.
8. Project payment gates and subscriptions are separate concepts.
9. Subscription access defaults to paid-period-end cancellation behavior unless an admin override says otherwise.
10. Public marketing and blog routes must remain crawlable and fast.
11. Blog content (Notes) is database-backed since Unit 17 and edited only in the admin hub; every Notes action checks the admin allowlist. Public reads show only `PUBLISHED` notes whose `publishedAt` has passed and render per request (no cron). Adding an external CMS requires a separate spec.
12. Do not mix legacy Eleventy implementation with new Next.js runtime paths after the migration starts.
13. Every response carries the security headers set in `next.config.ts`; no page may be framed.
14. Rules the database can hold are enforced there too (unique envelope ids, one open invite per email, payment-gate and subscription CHECK constraints), not only in server actions.
