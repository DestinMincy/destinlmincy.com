# Code Review, 2026-11-27

Eight reviewers, one per area, each running Fable 5.2 and reading every line:
- auth and client access;
- billing and payment gates;
- contracts and PDF;
- DocuSign, storage and API routes;
- admin client and project management;
- admin dashboard, lists and Notes;
- notifications and the public site;
- schema, migrations and CSS.

Every finding below was checked against the code before it was listed. Where two or more reviewers found the same thing independently, it says so.

**Result: no critical findings, 1 high, 17 medium, and about 60 low.** Nothing lets one client reach another client's data. Every reviewer confirmed tenant scoping, admin checks, webhook signature checks, upload validation and Markdown sanitizing. The real issues are a handful of race conditions around money and signatures, missing security headers, time-zone bugs, and roughly 1,500 lines of dead or duplicated code (about 1,000 of TypeScript and about 500 of CSS).

**Status (2026-11-27): fixed on `unit-17-redesign`, then the fixes had their own independent security review (1 medium, 12 low, all fixed).** What was skipped, and why, and what the second review changed, are in `context/progress-tracker.md` under "Code review fixes".

Format for each item: **where**, then what is wrong, then the fix.

---

## Fix first: security, money and correctness

### High

1. **PDF tables get rows cut off** (`lib/pdf/contract-pdf.tsx:243`).
   - The whole table is one block that is never allowed to break across pages.
   - A long table loses its rows past the page edge, and that PDF goes to DocuSign. The reviewer reproduced it with the project's own renderer.
   - Fix: move `wrap={false}` from the table to each row.

### Medium

2. **No security response headers anywhere** (`next.config.ts`; nginx config). Found by 2 reviewers.
   - Admin and portal pages can be framed by any site (clickjacking).
   - There is no HSTS, `nosniff` or `Referrer-Policy`, and `X-Powered-By` is sent.
   - Fix: `headers()` in `next.config.ts` with `frame-ancestors 'none'` / `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and HSTS, plus `poweredByHeader: false`. Then test that Clerk sign-in still works.
3. **A second Stripe Checkout can still be payable** (`lib/billing/subscriptions.ts:260-311`).
   - The old session is expired after the new one is created, and errors from that expire are swallowed.
   - If the client pays the old session in that window, a second subscription can follow, and nothing cancels it.
   - Fix: expire the previous session before creating the new one, and let a failure surface.
4. **Admin Delete can remove a subscription the client just paid for** (`lib/billing/subscriptions.ts:478-492`).
   - It has the same swallowed-expire window, so the result can be a live Stripe subscription with no record in the app.
   - Fix: call `expire` directly and let it throw.
5. **A failed DocuSign send can lead to a duplicate envelope** (`lib/docusign/workflow.ts:162-173`).
   - On a timeout or 5xx, DocuSign may have created the envelope, but the claim is released, so Send appears again.
   - Fix: release the claim only when the failure is definitive (before the call, or a 4xx). Otherwise keep it for the recovery check.
6. **The client change-request note has no length limit** (`lib/portal/actions.ts:137`). Found by 2 reviewers.
   - It is the only client free-text input. It is stored, loaded on admin lists and emailed.
   - Fix: cap it at 4,000 characters on the server, plus `maxLength` on the textarea.
7. **Template publish can publish content it never checked** (`lib/contracts/queries.ts:227-265`).
   - It reads the template, then writes unconditionally. A draft save at the same moment slips past the checks.
   - Fix: claim the template first (conditional `updateMany` on `status: DRAFT`), then validate and publish.
8. **The publish check and the PDF renderer disagree** (`lib/pdf/contract-pdf.tsx:232,365`; `publish-checks.ts:45`).
   - An untrimmed variable key prints `[key ]`.
   - `{{key}}` in a Signature block prints literally.
   - The editor's placeholder suggests typing `{{clientName}}`, which the check then rejects.
   - Fix: trim variable keys in `parseTemplateSnapshot`, resolve variables in signature blocks, and change the placeholder text.
9. **Dates use the server's time zone, not New York** (`lib/admin/format.ts`, `components/portal/project/format.ts`, `lib/reminders.ts`, `lib/pdf/generate.ts:22`, `components/admin/contracts/format.ts:12` (UTC), `app/portal/subscriptions/page.tsx`). Found by 4 reviewers.
   - On a UTC server, from about 7 pm Eastern:
     - the admin Today heading and the contract PDF footer show tomorrow;
     - "Approved Nov 14" appears for a Nov 13 approval;
     - "Reminded today" is wrong;
     - the portal greeting is off;
     - "Renews" dates are a day off.
   - Fix: use the existing `formatInstantDay`/`businessDayKey`, or `timeZone: BUSINESS_TIME_ZONE`, everywhere.
10. **The theme script does not run before first paint** (`app/layout.tsx:65`).
    - `next/script beforeInteractive` with inline content is queued until Next's bundle loads.
    - A visitor whose saved theme differs from their device setting sees a flash of the wrong theme.
    - Fix: use a plain `<script dangerouslySetInnerHTML>`.
11. **The "already exists" error check never matches on Prisma 7** (`app/admin/relationships/actions.ts:77`).
    - With the pg driver adapter, P2002 has no `meta.target`.
    - So the slug retry never retries, and a concurrent attach says "Something went wrong" instead of "already attached".
    - Fix: drop the field match, or read `meta.driverAdapterError.cause.constraint`.
12. **The carousel stops after a background-tab visit** (`components/marketing/work/FeaturedCarousel.tsx:77`).
    - A timeout that fires while the tab is hidden never re-arms.
    - Fix: use `setInterval` instead of `setTimeout`.
13. **Clicking any carousel control pauses rotation indefinitely** (same file, line 112).
    - Focus stays on the clicked button.
    - Fix: pause only for keyboard focus (`e.target.matches(":focus-visible")`).
14. **Deleting a template would wipe the version link on its contracts** (`prisma/schema.prisma:461`; migration uses `ON DELETE SET NULL`).
    - Latent: there is no delete path today.
    - Fix: `onDelete: Restrict`, in a migration.
15. **`docusignEnvelopeId` is neither indexed nor unique** (`prisma/schema.prisma:432`). Found by 2 reviewers.
    - Every DocuSign webhook delivery scans the whole contracts table, and nothing stops two contracts sharing an envelope.
    - Fix: `@unique`, in a migration.
16. **`paymentDependencyId` has no foreign key** (`prisma/schema.prisma:362`).
    - It is the one tenant pointer without a compound-key guarantee in the database.
    - Fix: a compound FK `(paymentDependencyId, clientRelationshipId)` to `payment_gates`, with `onDelete: Restrict`.
17. **Public blog routes render every post's Markdown on every request** (`lib/blog.ts:61-91`). Found by 2 reviewers.
    - The sitemap, the feed and the previous/next lookup never use the HTML.
    - The article page also loads its post twice.
    - Fix: a summary query without `body`; wrap `getPostBySlug` in React `cache`.
18. **The portal membership lookup runs twice per request**, in the layout and in the page (`lib/auth/client-membership.ts`; 10 call sites). `currentUser()` is also uncached.
    - Fix: one `cache()`d `getPortalMembership()` and `getCurrentUser`.

### Low: security hardening

- **Invitation claim** (`lib/auth/client-membership.ts:115`): reactivating a removed user is not conditional, so an admin removal made at the same moment can be undone. Guard it on `status: "INVITED"`.
- **Note image upload** (`app/admin/notes/images/route.ts:23,36`):
  - It trusts a client-sent `X-Forwarded-Host`, which nginx never sets. Use `host`.
  - It parses up to 6 MB before checking the admin. Check the admin first.
- **Portal milestone actions** (`lib/portal/actions.ts`):
  - Server Action arguments are not type-checked at runtime.
  - The exported inner actions are extra public endpoints.
  - Keep two actions, take the relationship from the membership, and check `typeof id === "string"`.
- **Contract generation** (`lib/contracts/actions.ts:442`): it stores any `var_*` form field. Build field values from the version's own variables and cap their length.
- **Template input** (`lib/contracts/template-validation.ts`): there are no caps on the block count, content length, or variable key format and length.
- **DocuSign sign route** (`app/api/contracts/[contractId]/sign/route.ts:71`): the return URL falls back to the request origin. Refuse instead when `NEXT_PUBLIC_APP_URL` is unset.
- **DocuSign consent link** (`lib/docusign/client.ts:135`): it points to `/api/auth/callback`, which does not exist (404).
- **DocuSign recovery lookup** (`lib/docusign/client.ts:379`): the window is a fixed 30 days. Use the claim date.
- **Signed PDF** (`lib/docusign/client.ts:369`): it is archived without checking it is a PDF, so an empty response would be stored as COMPLETE.
- **Pasted payment URLs** (`lib/payment-gates/actions.ts:90`): any https host is accepted. Restrict to `*.stripe.com`, unless you use a custom Stripe domain.
- **Subscription amounts** (`lib/billing/subscription-state.ts:156`): amounts above Stripe's $999,999.99 maximum are accepted.
- **Legacy cancel display** (`lib/billing/subscription-state.ts:131`): a client-cancelled legacy record with status OVERRIDDEN shows no "Ending" state.
- **Duplicate invitations** (`prisma/schema.prisma:190`): nothing in the database stops two open invites for one email. Add a partial unique index on `(clientRelationshipId, lower(email)) WHERE status = 'INVITED'`.
- **Failed invite writes** (`app/admin/relationships/actions.ts:507-550`): if the database write fails after Clerk sends the invite, the invitation is left untracked. Revoke it in the catch.
- **Subscription status default** (`prisma/schema.prisma:321`): the default is `ACTIVE`. It should be `AWAITING_PAYMENT`.
- **Missing CHECK constraints** (payment gates; subscription shape): a non-negative amount, `paidAt` only when PAID, and amount and interval set together.
- **Demo seed** (`prisma/seed.ts`): it has no production guard. Reuse the visual seed's localhost check.
- **Stripe sync** (`lib/billing/subscriptions.ts:66`): concurrent syncs can write stale state. Compare `stripeSyncedAt` with the time the data was read.
- **Milestone form** (`lib/milestones/actions.ts:56,72`):
  - The target date is not validated.
  - An unknown status silently becomes PLANNED.
  - `clientFacingUpdate` has no length cap.
- **Payment dependency picker** (milestone new and edit pages): it offers gates the server will reject. Filter to this project's gates and relationship-level gates.
- **Serializable transactions with no retry** (`lib/client-work/project-writes.ts`, milestone update and delete): a conflict surfaces as a generic error.
- **Portal Recent activity** (`lib/portal/queries.ts:439`): it shows approvals from archived projects.

### Low: visual and accessibility

- **Placeholder text contrast** is 3.83:1 on white, below the 4.5:1 AA minimum (`components.css:396`). Use `var(--muted)`.
- **The carousel "Visit the site" outline** is 1.97:1 in dark theme (`marketing-b.css:136`). Use `var(--d-muted)`.
- **The no-JavaScript dark theme** is missing `--scrim` and the shadows (`tokens.css:158-188`). The hand-duplicated dark tokens have drifted.
- **The `.btn--quiet:disabled` rule** lives in a page stylesheet (`admin-c.css:291`). Move it to `components.css`.

---

## Efficiency

- **DocuSign token** (`lib/docusign/client.ts:104`): a new JWT and userinfo call on every operation, so Sync can make 3 token grants. Cache the client until near expiry.
- **S3 client** (`lib/storage/s3.ts:9`): a new client per call. Make it a module singleton.
- **Billing portal return** (`lib/billing/subscriptions.ts:417`): it re-syncs every subscription one after another, including canceled ones, on every refresh of `?billing=updated`. Skip CANCELED, use `Promise.all`, and redirect after syncing.
- **Stripe webhook** (`lib/billing/subscriptions.ts:72`): `updateMany` then `findUnique`. Use `updateManyAndReturn`.
- **Invoice events** duplicate `customer.subscription.updated`. Drop them, or fall back to `object.subscription`.
- **Contracts list** (`app/admin/relationships/[id]/contracts/page.tsx:41-69`): a second query for template names. Use a nested select, which removes about 30 lines.
- **Template detail page** loads every version's full snapshot, plus a second query for counts. Use one select with `_count`.
- **Generate page** fetches every published snapshot. Fetch only the chosen one.
- **Templates list** loads one row per generated contract to count clients. Use `distinct` or a SQL count.
- **Today and Payments** sum money in JavaScript over full row sets, and `listAllPayments` is unbounded. Use `groupBy` with `_sum`, plus a limit.
- **`getRelationshipIdentity`** runs two unused COUNT subqueries on 13 pages.
- **Milestone and project detail pages** run two or three query waves where one would do, and over-fetch for a count.
- **`resolveUniqueSlug`** makes up to 100 sequential queries. Use one `findMany` with `in`.
- **Relationship edit page** loads every client user and uses none.
- **Relationships list** filters `q` and lifecycle in memory. Push them into `where`.
- **Portal project detail** loads every approval, notes included, to show one date.
- **Portal Cancel and Set up payment** repeat the membership and record lookups, and `currentUser()` is called when it isn't needed.
- **Sequential awaits that could run in parallel:** DocuSign send (PDF and signer name), completion writes, contract generate, payment-gate create, and two others.
- **Sign-in page** downloads both hero JPEGs (about 277 KB). Use the AVIF versions and lazy-load the hidden one.
- **`integration_events`** grows forever. Prune old OK rows.
- **`milestones_projectId_idx`** is redundant with the `(projectId, number)` unique index.

---

## Leanness: dead and duplicated code (about 1,500 lines)

- **Superseded write stack, about 550 lines, all unreferenced except by their own tests:**
  - `app/admin/relationships/[id]/applications/actions.ts`
  - `app/admin/relationships/[id]/projects/actions.ts`
  - `lib/applications/queries.ts`
  - `lib/projects/queries.ts`

  They also skip URL checks, so delete them.
- **Unused contract helpers, about 200 lines:**
  - in `lib/contracts/queries.ts`: `getContractTemplateVersion`, `createContractTemplate`, `updateContractTemplateDraft`, `archiveContractTemplate`, `createContract`, `getContract` and `updateContractStatus`;
  - `publishContractTemplateVersionAction`;
  - unused types and constants in `lib/contracts/types.ts`;
  - `isClientVisibleContractStatus`.
- **Unused portal queries, about 130 lines:** `listPortalContracts`, `listPortalPaymentGates`, `listPortalSubscriptions`, `listPortalProjects` and `getPortalActionItems`.
- **Other dead code:**
  - `lib/relationships/format.ts`
  - `getClientVisibleWork`
  - `createDeliverable` and `updateDeliverable`
  - `navItems`
  - `CaseResultPlaceholder`, if results are built differently later
  - the unused carousel props
  - `NoteFormState.values`
  - `Contract.projectId` and `signerClerkUserId`, which need a migration to drop
  - about 15 exports that should be file-private
- **Duplicated helpers:**
  - `isHttpUrl` (2)
  - `readField` (2)
  - `message(error)` (3)
  - `appUrl` (2)
  - `firstName` (2)
  - `DAY_MS` (3)
  - service-type labels (4)
  - payment-gate and contract status labels, three maps that disagree ("Attached" against "Invoice sent", "Signed" against "Signed by both")
  - reading time (2) and slug validators (2)
  - `formatMoney` against `formatPaymentGateAmount`
  - the subscription price formatting in emails
  - `periodLine`, written twice
- **Duplicated components:**
  - `ReminderButton` and `ResendContractButton`
  - two breadcrumb page heads and two relationship-head queries
  - `CaseTaskForm`, a copy of `QuickContact`
  - the two reminder actions, about 90 lines that one helper would cover
- **Verbose code:**
  - `verifyHmac`: 17 lines where 6 would do.
  - The DocuSign recovery "adopt envelope" block, written twice.
  - `startNewDraftVersionAction`: about 60 lines where about 20 would do.
  - `LegacyFeeScheduleFields`: about 80 lines, now obsolete. Removing it is your call.
  - The `useCallback` wrappers in the template editor that memoize nothing.
  - The admin allowlist module: 45 lines where 6 would do.
  - The sitemap: 70 lines of repeated literals.
- **CSS, about 400 to 500 of 6,700 lines:**
  - Dark-theme values are written two or three times (`tokens.css`, `portal-a.css`, `marketing-*.css`). One `light-dark()` block would replace them.
  - About 225 rules duplicate another rule exactly: link styles, spacers, "none" text, red text, form scaffolding, definition lists, the case-study CTA, page heads, on-dark CTAs, danger buttons, and the hex clip-path written 4 times.
  - Dead selectors: `.h-sec`, `.lede`, `.btn--gold`, `.hex--green`/`.hex--blue`, `.field__label`, `.ad-form*`, `.ac-msg--ok`, `.cs-changed`, `.pt-notice*`.
  - Three unused tokens.
  - 12 `p { margin: 0 }` repeats and other declarations that do nothing.

## Not verified

- *(Fixed and checked in Stripe test mode: it now also clears `cancel_at`.)* **Keep subscription** sends only `cancel_at_period_end: false`. If a cancellation was scheduled through `cancel_at`, the record may still read Ending. This needs a Stripe test-mode check.
