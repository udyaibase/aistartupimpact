-- Comments are written by website accounts ("WebUser"), but the comment's author link pointed at the staff table
-- ("User"). Every comment a reader posted was refused by the database, and the site answered "Failed to submit
-- comment" (found on the live site, 17 December 2026). The link now points at website accounts.
-- Safe to run more than once.
ALTER TABLE "Comment" DROP CONSTRAINT IF EXISTS "Comment_userId_fkey";

-- An author id that is not a website account (an old staff id) cannot be linked: keep the comment and its name.
UPDATE "Comment" c SET "userId" = NULL
WHERE c."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "WebUser" w WHERE w.id = c."userId");

ALTER TABLE "Comment" ADD CONSTRAINT "Comment_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "WebUser"(id) ON DELETE SET NULL ON UPDATE CASCADE;
