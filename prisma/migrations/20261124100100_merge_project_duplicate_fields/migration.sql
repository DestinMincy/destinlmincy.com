-- Merge the duplicate project columns into one each:
--   startsAt          -> startDate
--   clientDescription -> clientFacingDescription
--
-- Both pairs held the same fact. The admin form wrote the older column
-- (startsAt, clientDescription) while the admin and portal read pages showed
-- the newer one and fell back to the older.
--
-- Row rewrite: the kept column takes the value the read pages were already
-- showing, which is the newer column when it is set and the older one
-- otherwise. A blank client-facing description counts as not set. After
-- this, no project shows a different start date or description than before.
-- Where a row had two different values, the older column's value is dropped
-- with its column.
UPDATE "projects"
SET
  "startDate" = COALESCE("startDate", "startsAt"),
  "clientFacingDescription" = COALESCE(NULLIF(BTRIM("clientFacingDescription"), ''), "clientDescription");

ALTER TABLE "projects"
  DROP COLUMN "startsAt",
  DROP COLUMN "clientDescription";
