-- Unit 17, data change 1: contract templates become global.
--
-- Templates were scoped to one client relationship. They are now shared by
-- every client. Contracts keep their reference to the exact
-- ContractTemplateVersion they were generated from, and published versions
-- stay immutable, so no generated or signed contract changes.
--
-- Name collisions: where two templates share a name, both are kept. The
-- oldest keeps its name; each newer one is suffixed with its relationship
-- name, e.g. "Project agreement (Laurel Bakery)". Content is never merged.
-- Every rename is reported as a NOTICE so it can be copied into
-- context/progress-tracker.md for the owner to merge by hand. After deploy,
-- the renamed rows can also be listed with:
--   SELECT id, name FROM contract_templates WHERE name LIKE '% (%)';

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    WITH ranked AS (
      SELECT t.id,
             t.name,
             rel.name AS relationship_name,
             row_number() OVER (PARTITION BY t.name ORDER BY t."createdAt", t.id) AS rn
      FROM "contract_templates" t
      JOIN "client_relationships" rel ON rel.id = t."clientRelationshipId"
    )
    SELECT id, name, relationship_name FROM ranked WHERE rn > 1
  LOOP
    UPDATE "contract_templates"
    SET name = r.name || ' (' || r.relationship_name || ')'
    WHERE id = r.id;
    RAISE NOTICE 'Template % renamed: "%" -> "% (%)"', r.id, r.name, r.name, r.relationship_name;
  END LOOP;
END $$;

-- DropForeignKey
ALTER TABLE "contract_templates" DROP CONSTRAINT "contract_templates_clientRelationshipId_fkey";

-- DropIndex
DROP INDEX "contract_templates_clientRelationshipId_idx";

-- AlterTable
ALTER TABLE "contract_templates" DROP COLUMN "clientRelationshipId";
