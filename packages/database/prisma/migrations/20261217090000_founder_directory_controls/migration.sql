-- Founder pages, part three: our team can take a founder's public page down, and a startup's owner can link
-- co-founders to their own founder accounts. Two new columns and one new table; nothing existing is changed.
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "profileHiddenAt" TIMESTAMP(3);
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "profileHiddenReason" TEXT;

CREATE TABLE IF NOT EXISTS "StartupCofounder" (
  "id" TEXT NOT NULL,
  "startupId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "toEmail" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "invitedById" TEXT NOT NULL,
  "founderId" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "respondedAt" TIMESTAMP(3),
  CONSTRAINT "StartupCofounder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StartupCofounder_tokenHash_key" ON "StartupCofounder"("tokenHash");
CREATE INDEX IF NOT EXISTS "StartupCofounder_startupId_status_idx" ON "StartupCofounder"("startupId", "status");
CREATE INDEX IF NOT EXISTS "StartupCofounder_founderId_status_idx" ON "StartupCofounder"("founderId", "status");

DO $$ BEGIN
  ALTER TABLE "StartupCofounder" ADD CONSTRAINT "StartupCofounder_startupId_fkey"
    FOREIGN KEY ("startupId") REFERENCES "Startup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "StartupCofounder" ADD CONSTRAINT "StartupCofounder_founderId_fkey"
    FOREIGN KEY ("founderId") REFERENCES "FounderUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
