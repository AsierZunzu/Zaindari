-- AlterTable
ALTER TABLE "users" ADD COLUMN "push_enabled" BOOLEAN;

-- Anyone with a live subscription had switched reminders on. Everyone else
-- stays undecided (NULL) rather than off: their browser may still hold a
-- subscription whose server copy was dropped, and the client adopts it.
UPDATE "users" SET "push_enabled" = true
WHERE "id" IN (SELECT "user_id" FROM "push_subscriptions");
