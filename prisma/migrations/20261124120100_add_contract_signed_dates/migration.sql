-- Unit 17: signed dates on contracts.
--
-- `clientSignedAt` is when the client signer finished signing and
-- `completedAt` is when the envelope completed (both signatures). Both come
-- from DocuSign from now on. Until this migration the boards showed
-- `updatedAt` as a stand-in for the signed date.
--
-- Additive: two nullable timestamps. The only row rewrite is the backfill
-- below, which fills the new columns and touches nothing else.

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN "clientSignedAt" TIMESTAMP(3),
ADD COLUMN "completedAt" TIMESTAMP(3);

-- Backfill: a contract that is already CLIENT_SIGNED has no stored signing
-- time. `updatedAt` is the closest stored value (the status write was the
-- last change to the row), so it becomes `clientSignedAt`.
UPDATE "contracts"
SET "clientSignedAt" = "updatedAt"
WHERE "status" = 'CLIENT_SIGNED';

-- Backfill: a COMPLETE contract's last write was its completion, so
-- `updatedAt` becomes `completedAt`. Its `clientSignedAt` stays NULL: when
-- the client signed an already completed contract was never stored, and no
-- value is invented for it.
UPDATE "contracts"
SET "completedAt" = "updatedAt"
WHERE "status" = 'COMPLETE';
