-- Unit 18: Stripe subscriptions replace Clerk Billing (owner decision,
-- 2026-11-26). Additive except for the two Clerk columns, which nothing
-- reads after this unit. Existing rows keep their status and period and
-- read as legacy (no amount, no Stripe side).

-- New status for a subscription the client has not set up payment for yet.
ALTER TYPE "SubscriptionReferenceStatus" ADD VALUE IF NOT EXISTS 'AWAITING_PAYMENT' BEFORE 'ACTIVE';

-- Verified Stripe webhook deliveries, for the Today signals.
ALTER TYPE "IntegrationEventSource" ADD VALUE IF NOT EXISTS 'STRIPE_WEBHOOK';

CREATE TYPE "SubscriptionInterval" AS ENUM ('MONTH', 'YEAR');

-- One Stripe Customer per relationship.
ALTER TABLE "client_relationships" ADD COLUMN "stripeCustomerId" TEXT;
CREATE UNIQUE INDEX "client_relationships_stripeCustomerId_key" ON "client_relationships"("stripeCustomerId");

DROP INDEX IF EXISTS "subscription_references_clerkSubscriptionId_idx";

ALTER TABLE "subscription_references"
  DROP COLUMN "clerkSubscriptionId",
  DROP COLUMN "entitlementKey",
  ADD COLUMN "description" TEXT,
  ADD COLUMN "amountCents" INTEGER,
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN "billingInterval" "SubscriptionInterval",
  ADD COLUMN "stripeSubscriptionId" TEXT,
  ADD COLUMN "stripeCheckoutSessionId" TEXT,
  ADD COLUMN "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "stripeSyncedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "subscription_references_stripeSubscriptionId_key" ON "subscription_references"("stripeSubscriptionId");

-- A Stripe-backed record always has a positive amount and an interval.
ALTER TABLE "subscription_references"
  ADD CONSTRAINT "subscription_references_amount_positive"
  CHECK ("amountCents" IS NULL OR "amountCents" > 0);
