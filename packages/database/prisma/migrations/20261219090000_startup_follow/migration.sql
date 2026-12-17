-- Following a startup. A new table; nothing existing is changed or removed. Startups people saved before are
-- copied in as follows with email updates off (saving never asked for email), so nobody loses their list and nobody
-- gets an email they didn't ask for. The old SavedStartup rows are left in place.
CREATE TABLE IF NOT EXISTS "StartupFollow" (
  "id" TEXT NOT NULL,
  "startupId" TEXT NOT NULL,
  "userId" TEXT,
  "email" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'FOLLOW',
  "emailUpdates" BOOLEAN NOT NULL DEFAULT true,
  "consentText" TEXT,
  "consentAt" TIMESTAMP(3),
  "confirmedAt" TIMESTAMP(3),
  "unsubscribedAt" TIMESTAMP(3),
  "lastSentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StartupFollow_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StartupFollow_startupId_email_key" ON "StartupFollow"("startupId", "email");
CREATE INDEX IF NOT EXISTS "StartupFollow_startupId_confirmedAt_unsubscribedAt_idx" ON "StartupFollow"("startupId", "confirmedAt", "unsubscribedAt");
CREATE INDEX IF NOT EXISTS "StartupFollow_userId_idx" ON "StartupFollow"("userId");
CREATE INDEX IF NOT EXISTS "StartupFollow_email_idx" ON "StartupFollow"("email");

DO $$ BEGIN
  ALTER TABLE "StartupFollow" ADD CONSTRAINT "StartupFollow_startupId_fkey"
    FOREIGN KEY ("startupId") REFERENCES "Startup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "StartupFollow" ADD CONSTRAINT "StartupFollow_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "WebUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Older saves become follows (confirmed: they were signed in; no email updates until they opt in).
INSERT INTO "StartupFollow" ("id", "startupId", "userId", "email", "source", "emailUpdates", "confirmedAt", "createdAt")
SELECT gen_random_uuid()::text, s."id", ss."userId", lower(w."email"), 'SAVED', false, ss."createdAt", ss."createdAt"
FROM "SavedStartup" ss
JOIN "Startup" s ON s."slug" = ss."startupSlug"
JOIN "WebUser" w ON w."id" = ss."userId"
ON CONFLICT ("startupId", "email") DO NOTHING;
