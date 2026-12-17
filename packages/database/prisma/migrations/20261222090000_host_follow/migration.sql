-- Following an event host: people leave an email on an event page, confirm it, and get one email when that host
-- publishes a new public event. Only a new table and one new column are added.
CREATE TABLE IF NOT EXISTS "EventOrganizerFollower" (
  "id" TEXT NOT NULL,
  "organizerId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "confirmedAt" TIMESTAMP(3),
  "unsubscribedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EventOrganizerFollower_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "EventOrganizerFollower_organizerId_email_key" ON "EventOrganizerFollower"("organizerId", "email");
CREATE INDEX IF NOT EXISTS "EventOrganizerFollower_organizerId_idx" ON "EventOrganizerFollower"("organizerId");
DO $$ BEGIN
  ALTER TABLE "EventOrganizerFollower" ADD CONSTRAINT "EventOrganizerFollower_organizerId_fkey"
    FOREIGN KEY ("organizerId") REFERENCES "EventOrganizer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "hostAnnouncedAt" TIMESTAMP(3);
-- Events that already exist count as announced, so the first followers are only told about events published from now on.
UPDATE "Event" SET "hostAnnouncedAt" = CURRENT_TIMESTAMP WHERE "hostAnnouncedAt" IS NULL;
