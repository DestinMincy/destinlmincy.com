-- Unit 17: a stored paid date for payment gates.
--
-- Until now a PAID gate showed "updatedAt" as its paid date, which moves on
-- any later edit. "paidAt" is written when a gate moves to PAID and cleared
-- when it leaves PAID.
--
-- Additive: one new nullable column. No existing column is changed.

-- AlterTable
ALTER TABLE "payment_gates" ADD COLUMN "paidAt" TIMESTAMP(3);

-- Backfill (row rewrite): every gate that is already PAID gets
-- "paidAt" = "updatedAt", the date the app has been showing as its paid date,
-- so nothing a client or the admin sees changes. Only the new column is
-- written, and only on PAID rows; "updatedAt" itself is left as it was. Gates
-- in any other status keep NULL.
UPDATE "payment_gates"
SET "paidAt" = "updatedAt"
WHERE "status" = 'PAID';
