-- Newsletter sending that can stop and carry on: one row per campaign and subscriber, marked when their copy went
-- out. A send that is cut short knows who is left, a second press of Send cannot email anyone twice, and the
-- "sent" number is a count of copies that were accepted. Only one new table and two new columns are added.
CREATE TABLE IF NOT EXISTS "NewsletterSend" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "campaignId" TEXT NOT NULL,
  "subscriberId" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3),
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NewsletterSend_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "NewsletterSend_campaignId_subscriberId_key" ON "NewsletterSend"("campaignId", "subscriberId");
CREATE INDEX IF NOT EXISTS "NewsletterSend_campaignId_sentAt_idx" ON "NewsletterSend"("campaignId", "sentAt");
CREATE INDEX IF NOT EXISTS "NewsletterSend_subscriberId_idx" ON "NewsletterSend"("subscriberId");
DO $$ BEGIN
  ALTER TABLE "NewsletterSend" ADD CONSTRAINT "NewsletterSend_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "NewsletterCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "NewsletterSend" ADD CONSTRAINT "NewsletterSend_subscriberId_fkey"
    FOREIGN KEY ("subscriberId") REFERENCES "NewsletterSubscriber"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- When sending first started (links in every copy are signed from this time, so a repeated batch is identical),
-- and until when one sender holds the campaign (so two people, or two presses, never send at the same time).
ALTER TABLE "NewsletterCampaign" ADD COLUMN IF NOT EXISTS "sendStartedAt" TIMESTAMP(3);
ALTER TABLE "NewsletterCampaign" ADD COLUMN IF NOT EXISTS "sendLockUntil" TIMESTAMP(3);
