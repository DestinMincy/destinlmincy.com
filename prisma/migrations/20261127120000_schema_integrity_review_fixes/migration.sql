-- Code review 2026-11-27: database integrity fixes (schema findings 14, 15,
-- 16 and the low-severity schema items).
--
-- Effect on existing rows:
--   * One cleanup only: a milestone whose "paymentDependencyId" names a
--     payment gate that no longer exists has that pointer set to NULL (the
--     gate is gone, so nothing is lost; the count is reported as a NOTICE).
--   * Everything else is checked first. If any existing row breaks one of the
--     new rules, the preflight below raises an exception naming the rule and
--     the row count, and the whole migration rolls back. No row is rewritten
--     or deleted to make a constraint fit.
--   * New subscription rows default to AWAITING_PAYMENT; existing rows keep
--     their status.
--
-- Not in this migration: dropping "contracts"."projectId" and
-- "contracts"."signerClerkUserId" (dead columns; code may still select them
-- until the review branches are merged).

-- ─── Cleanup: pointers to payment gates that no longer exist ───────────────
DO $$
DECLARE
  cleared integer;
BEGIN
  UPDATE "milestones" m
     SET "paymentDependencyId" = NULL
   WHERE m."paymentDependencyId" IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM "payment_gates" g WHERE g."id" = m."paymentDependencyId"
     );
  GET DIAGNOSTICS cleared = ROW_COUNT;
  IF cleared > 0 THEN
    RAISE NOTICE 'Cleared % milestone payment dependencies that named a deleted payment gate.', cleared;
  END IF;
END $$;

-- ─── Preflight: refuse to continue over rows that break a new rule ─────────
DO $$
DECLARE
  bad integer;
BEGIN
  SELECT count(*) INTO bad FROM (
    SELECT "docusignEnvelopeId" FROM "contracts"
     WHERE "docusignEnvelopeId" IS NOT NULL
     GROUP BY 1 HAVING count(*) > 1
  ) d;
  IF bad > 0 THEN
    RAISE EXCEPTION 'Migration stopped: % DocuSign envelope id(s) are held by more than one contract. Resolve the duplicates in "contracts"."docusignEnvelopeId" first.', bad;
  END IF;

  SELECT count(*) INTO bad
    FROM "milestones" m
    JOIN "payment_gates" g ON g."id" = m."paymentDependencyId"
   WHERE g."clientRelationshipId" <> m."clientRelationshipId";
  IF bad > 0 THEN
    RAISE EXCEPTION 'Migration stopped: % milestone(s) depend on a payment gate in another client relationship ("milestones"."paymentDependencyId"). Clear or correct them first.', bad;
  END IF;

  SELECT count(*) INTO bad FROM "payment_gates" WHERE "amount" < 0;
  IF bad > 0 THEN
    RAISE EXCEPTION 'Migration stopped: % payment gate(s) have a negative amount.', bad;
  END IF;

  SELECT count(*) INTO bad FROM "payment_gates"
   WHERE "paidAt" IS NOT NULL AND "status" <> 'PAID';
  IF bad > 0 THEN
    RAISE EXCEPTION 'Migration stopped: % payment gate(s) have "paidAt" set while not PAID.', bad;
  END IF;

  SELECT count(*) INTO bad FROM "subscription_references"
   WHERE ("amountCents" IS NULL) <> ("billingInterval" IS NULL);
  IF bad > 0 THEN
    RAISE EXCEPTION 'Migration stopped: % subscription(s) have an amount without an interval, or an interval without an amount.', bad;
  END IF;

  SELECT count(*) INTO bad FROM "subscription_references"
   WHERE "stripeSubscriptionId" IS NOT NULL AND "amountCents" IS NULL;
  IF bad > 0 THEN
    RAISE EXCEPTION 'Migration stopped: % subscription(s) have a Stripe subscription id but no amount.', bad;
  END IF;

  SELECT count(*) INTO bad FROM (
    SELECT 1 FROM "client_users"
     WHERE "status" = 'INVITED'
     GROUP BY "clientRelationshipId", lower("email") HAVING count(*) > 1
  ) d;
  IF bad > 0 THEN
    RAISE EXCEPTION 'Migration stopped: % email(s) have more than one open invite in the same client relationship ("client_users", status INVITED). Remove the duplicates first.', bad;
  END IF;
END $$;

-- ─── Contracts ─────────────────────────────────────────────────────────────
-- Deleting a template version must not blank the version link on the
-- contracts generated from it (was ON DELETE SET NULL).
ALTER TABLE "contracts" DROP CONSTRAINT "contracts_contractTemplateVersionId_fkey";
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_contractTemplateVersionId_fkey" FOREIGN KEY ("contractTemplateVersionId") REFERENCES "contract_template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One contract per envelope; also the index the DocuSign webhook looks up by.
CREATE UNIQUE INDEX "contracts_docusignEnvelopeId_key" ON "contracts"("docusignEnvelopeId");

-- ─── Milestone payment dependency: relationship-scoped compound key ────────
CREATE UNIQUE INDEX "payment_gates_id_clientRelationshipId_key" ON "payment_gates"("id", "clientRelationshipId");

CREATE INDEX "milestones_paymentDependencyId_idx" ON "milestones"("paymentDependencyId");

ALTER TABLE "milestones" ADD CONSTRAINT "milestones_paymentDependencyId_clientRelationshipId_fkey" FOREIGN KEY ("paymentDependencyId", "clientRelationshipId") REFERENCES "payment_gates"("id", "clientRelationshipId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Redundant: "milestones_projectId_number_key" (projectId, number) covers it.
DROP INDEX "milestones_projectId_idx";

-- ─── Payment gates ─────────────────────────────────────────────────────────
ALTER TABLE "payment_gates"
  ADD CONSTRAINT "payment_gates_amount_non_negative"
  CHECK ("amount" IS NULL OR "amount" >= 0);

ALTER TABLE "payment_gates"
  ADD CONSTRAINT "payment_gates_paid_at_only_when_paid"
  CHECK ("paidAt" IS NULL OR "status" = 'PAID');

-- ─── Subscriptions ─────────────────────────────────────────────────────────
ALTER TABLE "subscription_references" ALTER COLUMN "status" SET DEFAULT 'AWAITING_PAYMENT';

ALTER TABLE "subscription_references"
  ADD CONSTRAINT "subscription_references_amount_interval_together"
  CHECK (("amountCents" IS NULL) = ("billingInterval" IS NULL));

ALTER TABLE "subscription_references"
  ADD CONSTRAINT "subscription_references_stripe_requires_amount"
  CHECK ("stripeSubscriptionId" IS NULL OR "amountCents" IS NOT NULL);

-- ─── Client users: one open invite per email in a relationship ─────────────
-- Partial expression index; Prisma cannot model it (see the schema comment).
CREATE UNIQUE INDEX "client_users_open_invite_key"
  ON "client_users"("clientRelationshipId", lower("email"))
  WHERE "status" = 'INVITED';
