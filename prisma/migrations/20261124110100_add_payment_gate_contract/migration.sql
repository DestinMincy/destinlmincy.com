-- Unit 17 (Unit 09 gap, progress tracker open decision 2): a payment gate can
-- name the contract whose payment terms it belongs to.
--
-- Additive: one new nullable column, its index and its foreign key. No
-- existing row is rewritten; every existing gate keeps "contractId" NULL and
-- its relationship and project scopes are untouched.
--
-- The foreign key is the relationship-scoped compound key the other relations
-- use, so a gate can only point at a contract in its own relationship.
-- "contracts_id_clientRelationshipId_key" already exists.

-- AlterTable
ALTER TABLE "payment_gates" ADD COLUMN "contractId" TEXT;

-- CreateIndex
CREATE INDEX "payment_gates_contractId_idx" ON "payment_gates"("contractId");

-- AddForeignKey
ALTER TABLE "payment_gates" ADD CONSTRAINT "payment_gates_contractId_clientRelationshipId_fkey" FOREIGN KEY ("contractId", "clientRelationshipId") REFERENCES "contracts"("id", "clientRelationshipId") ON DELETE RESTRICT ON UPDATE CASCADE;
