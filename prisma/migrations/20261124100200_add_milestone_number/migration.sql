-- Give each milestone a stored number within its project ("Milestone 3").
-- Until now the number was the row's position in a sorted list, so it shifted
-- when a milestone was added or removed.
--
-- Row rewrite: every existing milestone gets a number. Within each project
-- they are numbered 1, 2, 3 by createdAt, then id to break ties. That is the
-- order the portal already listed them in. No other column is touched.
--
-- New milestones take the project's highest number plus one. Numbers are
-- never reassigned, so deleting a milestone leaves a gap.
ALTER TABLE "milestones" ADD COLUMN "number" INTEGER;

UPDATE "milestones" AS m
SET "number" = ranked.position
FROM (
  SELECT
    "id",
    ROW_NUMBER() OVER (PARTITION BY "projectId" ORDER BY "createdAt", "id") AS position
  FROM "milestones"
) AS ranked
WHERE m."id" = ranked."id";

ALTER TABLE "milestones" ALTER COLUMN "number" SET NOT NULL;

CREATE UNIQUE INDEX "milestones_projectId_number_key" ON "milestones"("projectId", "number");
