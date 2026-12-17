-- Three optional parts of the public event page that the host fills in: "What you'll get", "Who should attend"
-- and FAQs. Only new columns are added; nothing existing is changed or removed. Existing events get empty lists
-- and no FAQs, so their pages look the same as before.
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "highlights" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "audience" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "faqs" JSONB;
