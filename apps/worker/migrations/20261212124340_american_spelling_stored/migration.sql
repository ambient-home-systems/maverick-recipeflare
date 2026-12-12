-- The app's words are American English. This migration renames the rest of
-- what was stored with British spelling. The column `member_recipes.favourite`
-- was renamed `favorite` by the migration before this one.
--
-- A migration is applied before the new code goes live, so the code still
-- live must keep working until then. It reads `favourite` whenever a recipe
-- opens, so `favourite` stays for now as a read-only copy of `favorite`.
-- Writes are not affected: the only code that writes marks is new code, and
-- new code writes `favorite`. The next release drops the copy, once this one
-- is live everywhere.
--
-- Hand-written: drizzle-kit does not model a column the schema does not have.

ALTER TABLE member_recipes ADD COLUMN favourite integer GENERATED ALWAYS AS (favorite) VIRTUAL;
--> statement-breakpoint

-- A cookbook keeps its search as JSON. A search for favorites said so as
-- `favourites`.
UPDATE cookbooks
SET search = json_remove(
  json_set(search, '$.favorites', json(CASE WHEN json_extract(search, '$.favourites') THEN 'true' ELSE 'false' END)),
  '$.favourites'
)
WHERE json_type(search, '$.favourites') IS NOT NULL;
--> statement-breakpoint

-- An import job's status. Nothing sets it to this, but a row could have it.
UPDATE import_jobs SET status = 'canceled' WHERE status = 'cancelled';
