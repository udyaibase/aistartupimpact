-- Following an AI tool. A saved tool is now also how someone follows it, so the saved-tool row gains the email
-- setting. Only new columns are added; nothing existing is changed or removed. Every existing save keeps emails off
-- (saving never asked for email), so nobody gets an email they didn't ask for.
ALTER TABLE "SavedTool" ADD COLUMN IF NOT EXISTS "emailUpdates" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SavedTool" ADD COLUMN IF NOT EXISTS "consentText" TEXT;
ALTER TABLE "SavedTool" ADD COLUMN IF NOT EXISTS "consentAt" TIMESTAMP(3);
ALTER TABLE "SavedTool" ADD COLUMN IF NOT EXISTS "lastSentAt" TIMESTAMP(3);
