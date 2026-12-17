-- Requests sent from the public "Partner with us" and "Feature your story" forms, read by the team in the admin.
-- A new table only; nothing existing is changed.
CREATE TABLE IF NOT EXISTS "Lead" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT,
  "role" TEXT,
  "company" TEXT NOT NULL,
  "website" TEXT,
  "message" TEXT NOT NULL,
  "details" JSONB NOT NULL DEFAULT '{}',
  "canContact" BOOLEAN NOT NULL DEFAULT true,
  "staffNote" TEXT,
  "assignedToEmail" TEXT,
  "resubmissions" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Lead_kind_status_createdAt_idx" ON "Lead"("kind", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "Lead_email_kind_createdAt_idx" ON "Lead"("email", "kind", "createdAt");
