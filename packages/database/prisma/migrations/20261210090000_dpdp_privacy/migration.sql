-- DPDP: records of acceptance and age confirmation at sign-up, and a tracked list of privacy requests
-- (access, correction, erasure, grievance, nomination). Additive only: new columns and one new table.

ALTER TABLE "WebUser" ADD COLUMN IF NOT EXISTS "ageConfirmedAt" TIMESTAMP(3);

ALTER TABLE "EventOrganizer" ADD COLUMN IF NOT EXISTS "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "EventOrganizer" ADD COLUMN IF NOT EXISTS "termsVersion" TEXT;
ALTER TABLE "EventOrganizer" ADD COLUMN IF NOT EXISTS "ageConfirmedAt" TIMESTAMP(3);

ALTER TABLE "JobBoardEmployer" ADD COLUMN IF NOT EXISTS "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "JobBoardEmployer" ADD COLUMN IF NOT EXISTS "termsVersion" TEXT;
ALTER TABLE "JobBoardEmployer" ADD COLUMN IF NOT EXISTS "ageConfirmedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "PrivacyRequest" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "portal" TEXT,
    "details" TEXT,
    "nomineeName" TEXT,
    "nomineeEmail" TEXT,
    "nomineeRelation" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByEmail" TEXT,
    "resolutionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrivacyRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PrivacyRequest_status_dueAt_idx" ON "PrivacyRequest"("status", "dueAt");
CREATE INDEX IF NOT EXISTS "PrivacyRequest_email_idx" ON "PrivacyRequest"("email");
