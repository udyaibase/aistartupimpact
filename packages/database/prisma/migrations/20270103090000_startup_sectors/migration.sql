-- Startup sectors: a real category structure for startups, in place of one free-text value.
--
-- "StartupSector" holds the sectors (level 0) and their sub-sectors (level 1), each with a link (slug) that never
-- changes and the links it had before, so a merged or corrected one can redirect.
-- A startup points at its sub-sector ("sectorId") and says what it builds ("aiRole").
--
-- Only additions: a new table and two new, empty columns. "Startup".category is kept and stays the name of the
-- main sector, so every page, filter and search that reads it keeps working.
CREATE TABLE IF NOT EXISTS "StartupSector" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "previousSlugs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "description" TEXT,
  "parentId" TEXT,
  "level" INTEGER NOT NULL DEFAULT 0,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StartupSector_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StartupSector_slug_key" ON "StartupSector" ("slug");
CREATE INDEX IF NOT EXISTS "StartupSector_parentId_idx" ON "StartupSector" ("parentId");
CREATE INDEX IF NOT EXISTS "StartupSector_level_sortOrder_idx" ON "StartupSector" ("level", "sortOrder");
CREATE INDEX IF NOT EXISTS "StartupSector_previousSlugs_idx" ON "StartupSector" USING GIN ("previousSlugs");

DO $$ BEGIN
  ALTER TABLE "StartupSector" ADD CONSTRAINT "StartupSector_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "StartupSector" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Startup" ADD COLUMN IF NOT EXISTS "sectorId" TEXT;
ALTER TABLE "Startup" ADD COLUMN IF NOT EXISTS "aiRole" VARCHAR(60);
CREATE INDEX IF NOT EXISTS "Startup_sectorId_idx" ON "Startup" ("sectorId");
CREATE INDEX IF NOT EXISTS "Startup_aiRole_idx" ON "Startup" ("aiRole");

DO $$ BEGIN
  ALTER TABLE "Startup" ADD CONSTRAINT "Startup_sectorId_fkey" FOREIGN KEY ("sectorId") REFERENCES "StartupSector" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
