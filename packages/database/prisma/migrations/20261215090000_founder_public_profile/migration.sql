-- Public founder pages (/founders/<handle>): a handle, a headline, a city and areas of expertise on the founder's
-- account, and a record of old handles so a changed address keeps redirecting. New columns and one new table;
-- nothing existing is changed or removed.
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "handle" TEXT;
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "headline" TEXT;
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "city" TEXT;
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "expertise" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE UNIQUE INDEX IF NOT EXISTS "FounderUser_handle_key" ON "FounderUser"("handle");

CREATE TABLE IF NOT EXISTS "FounderHandleHistory" (
  "handle" TEXT NOT NULL,
  "founderId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FounderHandleHistory_pkey" PRIMARY KEY ("handle")
);
CREATE INDEX IF NOT EXISTS "FounderHandleHistory_founderId_idx" ON "FounderHandleHistory"("founderId");

-- Give every existing founder a handle made from their name ("Asha Rao" -> asha-rao). A name already taken gets
-- a number on the end (asha-rao-2). Names with no usable letters, or too short, become "founder", "founder-2"...
-- One founder at a time, oldest first, so the result is the same however often this runs.
DO $$
DECLARE
  r RECORD;
  base TEXT;
  candidate TEXT;
  n INT;
BEGIN
  FOR r IN SELECT "id", "name" FROM "FounderUser" WHERE "handle" IS NULL ORDER BY "createdAt", "id" LOOP
    base := left(trim(both '-' from regexp_replace(lower(coalesce(r."name", '')), '[^a-z0-9]+', '-', 'g')), 30);
    base := trim(both '-' from base);
    IF base IS NULL OR length(base) < 3 OR base IN ('admin', 'api', 'new', 'edit', 'founder', 'founders', 'settings', 'sitemap', 'udyaibase', 'support', 'help', 'about', 'null', 'undefined') THEN
      base := 'founder';
    END IF;
    candidate := base;
    n := 1;
    WHILE candidate = 'founder' OR EXISTS (SELECT 1 FROM "FounderUser" WHERE "handle" = candidate) LOOP
      n := n + 1;
      candidate := base || '-' || n;
    END LOOP;
    UPDATE "FounderUser" SET "handle" = candidate WHERE "id" = r."id";
  END LOOP;
END $$;
