-- Collapse ProjectStatus to the five values Unit 05 names:
-- PLANNED, IN_PROGRESS, PAUSED, COMPLETED, ARCHIVED.
--
-- The enum had three synonym pairs (ACTIVE/IN_PROGRESS, ON_HOLD/PAUSED,
-- COMPLETE/COMPLETED). The admin form offered both halves of each pair, and
-- the required-payment check had to list ACTIVE and IN_PROGRESS together.
--
-- Row rewrite: every project on a retired value moves to its spec synonym.
--   ACTIVE   -> IN_PROGRESS
--   ON_HOLD  -> PAUSED
--   COMPLETE -> COMPLETED
-- Rows on PLANNED, IN_PROGRESS, PAUSED, COMPLETED or ARCHIVED are unchanged.
-- No row is deleted and no other column is touched.
--
-- Postgres cannot drop an enum label, so the column is moved to a new type
-- and the old type is dropped.
CREATE TYPE "ProjectStatus_new" AS ENUM ('PLANNED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'ARCHIVED');

ALTER TABLE "projects" ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "projects"
  ALTER COLUMN "status" TYPE "ProjectStatus_new"
  USING (
    CASE "status"::text
      WHEN 'ACTIVE' THEN 'IN_PROGRESS'
      WHEN 'ON_HOLD' THEN 'PAUSED'
      WHEN 'COMPLETE' THEN 'COMPLETED'
      ELSE "status"::text
    END
  )::"ProjectStatus_new";

ALTER TYPE "ProjectStatus" RENAME TO "ProjectStatus_old";
ALTER TYPE "ProjectStatus_new" RENAME TO "ProjectStatus";
DROP TYPE "ProjectStatus_old";

ALTER TABLE "projects" ALTER COLUMN "status" SET DEFAULT 'PLANNED';
