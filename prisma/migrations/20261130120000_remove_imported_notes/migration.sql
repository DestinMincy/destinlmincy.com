-- The owner chose to launch Notes with no posts. Removes the two posts that
-- 20261122140000_add_notes imported from content/blog, matched by their fixed
-- import ids, so notes written in the admin are never touched. Their text stays
-- in that earlier migration (tests/visual/seed.ts still replays it for the
-- M08/M09 screenshots).
DELETE FROM "notes"
WHERE "id" IN ('note_agents_as_a_service_explained', 'note_introducing_elatum');
