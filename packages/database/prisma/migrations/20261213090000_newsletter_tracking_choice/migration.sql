-- A newsletter subscriber can turn off the counting of their opens and clicks (DPDP: tracking tied to a person
-- must be a choice). Off by default means tracking continues as before for people who have not chosen. Nothing is removed.
ALTER TABLE "NewsletterSubscriber" ADD COLUMN IF NOT EXISTS "trackingOptOut" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "NewsletterSubscriber" ADD COLUMN IF NOT EXISTS "trackingOptOutAt" TIMESTAMP(3);
