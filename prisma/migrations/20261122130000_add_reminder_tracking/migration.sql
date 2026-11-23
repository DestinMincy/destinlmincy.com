-- Unit 17, data change 2: reminder tracking for the admin Today
-- "Waiting on clients" rule (elapsed wait since first sent; resends never
-- reset it; one resend per 24 hours, enforced on the server).
--
-- Additive: new nullable timestamps and counters defaulting to 0. The only
-- writes are backfills of the new columns from the best timestamp already
-- stored, so existing waits keep a sensible age. Nothing else is rewritten.

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN "sentAt" TIMESTAMP(3),
ADD COLUMN "lastReminderAt" TIMESTAMP(3),
ADD COLUMN "reminderCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "payment_gates" ADD COLUMN "firstRequestedAt" TIMESTAMP(3),
ADD COLUMN "lastReminderAt" TIMESTAMP(3),
ADD COLUMN "reminderCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "milestones" ADD COLUMN "readyForReviewAt" TIMESTAMP(3),
ADD COLUMN "lastReminderAt" TIMESTAMP(3),
ADD COLUMN "reminderCount" INTEGER NOT NULL DEFAULT 0;

-- Backfill: a contract already sent has no stored send time; updatedAt is
-- the closest stored value.
UPDATE "contracts"
SET "sentAt" = "updatedAt"
WHERE "docusignEnvelopeId" IS NOT NULL
  AND "docusignEnvelopeId" NOT LIKE 'pending:%';

-- Backfill: an attached or paid gate was requested no earlier than it was
-- created.
UPDATE "payment_gates"
SET "firstRequestedAt" = "createdAt"
WHERE "status" IN ('ATTACHED', 'PAID') AND "stripeUrl" IS NOT NULL;

-- Backfill: a milestone waiting on review entered that state no later than
-- its last update.
UPDATE "milestones"
SET "readyForReviewAt" = "updatedAt"
WHERE "status" = 'READY_FOR_REVIEW';
