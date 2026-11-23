-- Unit 17: contracts get their own title (boards A15, A19, A25, P06).
--
-- Until now the template's name stood in for the contract's name, so
-- renaming a template renamed every contract made from it. The title is set
-- at generation, where it defaults to the template's name.
--
-- Additive: one NOT NULL column with the default 'Contract'. The only row
-- rewrite is the backfill below.

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN "title" TEXT NOT NULL DEFAULT 'Contract';

-- Backfill: every existing contract takes the name of the template it was
-- generated from, which is what the boards showed for it until now. A
-- contract with no template version keeps the default 'Contract'.
UPDATE "contracts" AS c
SET "title" = t."name"
FROM "contract_template_versions" AS v
JOIN "contract_templates" AS t ON t."id" = v."contractTemplateId"
WHERE v."id" = c."contractTemplateVersionId";
