# Acceptance Testing Stabilization Handoff

Stabilize this repository for acceptance testing and fix the issues below. Implement the fixes, verify them, and update the project context. Do not deploy or provision paid services.

Read `AGENTS.md` and the context pack in its prescribed order. Read the relevant unit specs before changing each feature, and `context/frontend-design-taste.md` before UI work. Preserve unrelated working-tree changes.

These findings came from a previous inspection. Reproduce them against the current checkout before relying on them. The tracker claims Units 01–16 are complete, but its open issues contradict that claim.

## 1. Restore a reliable verification baseline

Previous results:

- `npm test`: 235 passed, 1 failed. The blog test could not resolve `remark`.
- `npm run typecheck` failed with:
  - Missing `remark`, `remark-html`, and `docusign-esign` modules/types.
  - Implicit `any` bindings for `email` and `routingOrder` in `__tests__/lib/docusign/client.test.ts`.
- `npm audit` reported five vulnerable packages: critical `next`; high `fast-uri`, `follow-redirects`, `sharp`, and `source-map-js`.

Determine whether missing modules reflect an incomplete local installation or repository defects. Restore dependencies using the lockfile before changing dependency declarations. Resolve remaining type errors and security findings with compatible updates.

Do not suppress errors, weaken TypeScript settings, remove tests, or blindly run `npm audit fix --force`.

Verify unit tests, typecheck, and production build. Run database integration tests against a confirmed local/test database. The configured Playwright command covers Unit 05 only; do not present it as full application acceptance coverage. Never enable destructive tests against an unverified database.

## 2. Fix subscription entitlement behavior

In `app/portal/subscriptions/page.tsx`, `hasActiveAccess()` previously contained:

```ts
if (sub.status === "ACTIVE") return clerkEntitled || true;
```

This makes the Clerk entitlement result irrelevant.

Read Unit 10 and the documented subscription rules. Implement consistent server-side entitlement behavior, including paid-period-end cancellation and the documented admin override. Trace where subscription state actually affects service access versus display.

Cover active records without entitlement, valid entitlement, expired cancellation, future cancellation, and overrides. Do not invent plan names, prices, or feature keys. Identify any business decision the written specs do not resolve.

## 3. Complete the specified contract editor

`lib/contracts/types.ts` previously supported only:

- Heading
- Paragraph
- Clause
- Variable
- Signature placeholder

Unit 06 specifies eight block types. Implement the missing table, fee/payment schedule, and milestone list blocks through the editor, validation, persistence, immutable published snapshots, and PDF rendering.

Preserve existing templates and generated contracts. Use the written spec to determine block structure; ask a focused question if it leaves a material product decision unresolved.

## 4. Add authorized contract PDF downloads

`getPrivateDownloadUrl()` existed in `lib/storage/s3.ts` but had no callers. Neither admins nor clients could download PDFs through the application.

Add download access on the appropriate admin and portal contract views. Enforce admin authorization or active relationship membership server-side before issuing a short-lived URL. Keep the bucket private and prevent callers from selecting arbitrary object keys.

Signed PDF archival previously overwrote `Contract.s3Key`, losing the database reference to the generated PDF while leaving the object in S3. Preserve generated and signed document references separately, with a migration that retains existing data. Do not claim previously lost references have been recovered without evidence.

## 5. Harden DocuSign configuration and recovery

Investigate and resolve:

- `lib/docusign/client.ts` hardcodes the production REST host as `www.docusign.net`. Resolve the correct account base URI rather than assuming all production accounts use that host.
- Send claims use `docusignEnvelopeId = "pending:<uuid>"` without expiry or an admin recovery path. A crash can leave a contract stuck.
- Failed webhook delivery has no manual status reconciliation path.

Provide an authorized, recoverable workflow for interrupted sends and status reconciliation. Do not simply expire a claim and resend: DocuSign may already have created an envelope. Preserve duplicate-send protection and resolve ambiguous outcomes safely.

Retain the existing protections:

- Webhook HMAC verification fails closed.
- Contracts become complete only after signed-PDF archival succeeds.
- Late notifications cannot regress completed contracts.

Add focused regression coverage for recovery, concurrent sends, repeated completion notifications, archival failures, and status reconciliation.

## 6. Enforce milestone approval rules

The approval path previously checked relationship membership, then created an approval record without checking whether approval was required or appropriate for the milestone’s status. It did not update milestone status.

Read Unit 11 and implement the specified transitions. Verify the milestone belongs to the authorized relationship, enforce approval eligibility server-side, and preserve actor/timestamp history. Handle repeated or stale submissions consistently.

An unreferenced action module also exists at:

```text
app/admin/relationships/[id]/milestones/actions.ts
```

Live pages reportedly use `lib/milestones/actions.ts`. Confirm usage, then remove or consolidate the obsolete path so stale mutation logic does not remain callable.

## Scope and decisions

Work through these as separate, spec-scoped changes. Update architectural context before continuing if a fix changes the documented model.

Also assess these recorded inconsistencies and make an explicit recommendation:

- Duplicate project statuses: `ACTIVE`/`IN_PROGRESS`, `ON_HOLD`/`PAUSED`, and `COMPLETE`/`COMPLETED`.
- Payment gates are relationship/project scoped, while Unit 09 calls for attachment to a contract.

Do not silently choose business semantics or perform destructive migrations.

Stripe API automation remains deferred. V1 uses manually attached invoice/payment links and manual payment status updates. Do not add Stripe API keys, webhooks, or automated invoice creation.

## Credentials and live verification

Previous inspection found Clerk keys and `ADMIN_EMAILS` populated in `.env.local`, but they were not validated. S3 and DocuSign settings were empty.

Inspect configuration presence without printing secrets. Complete all work that can be verified locally. Clearly distinguish mocked tests, database integration tests, and real service verification.

If credentials remain unavailable, report exactly which acceptance checks require them. Do not fabricate a successful DocuSign signing cycle, S3 upload, Clerk Billing entitlement check, or production deployment.

Use `docs/environment.md` as the starting point for the live checklist and correct it wherever implementation changes.

## Completion criteria

Update `context/progress-tracker.md`, `context/current-issues.md`, and relevant setup documentation so they accurately describe readiness.

Finish with:

1. What was fixed.
2. Verification commands and results.
3. Remaining defects or decisions.
4. Credentials and manual checks still needed.
5. A clear verdict on readiness for acceptance testing and production.

Do not call the project launch-ready based only on passing unit tests or a successful build.
