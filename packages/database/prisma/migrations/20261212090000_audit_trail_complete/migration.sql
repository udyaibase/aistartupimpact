-- Audit trail, completed. Nothing is removed.
-- 1. Website user accounts get an activity log, like founders, employers and hosts already have. It has no link
--    to the account row on purpose, so the record of an account being deleted survives the deletion. The email is
--    kept only as a keyed fingerprint.
-- 2. Daily checkpoints of the staff audit log: the latest entry number and hash, and whether the chain was intact.
-- 3. A staff audit entry may have no staff member: a sign-in attempt by someone who is not staff.

CREATE TABLE IF NOT EXISTS "WebUserActivityLog" (
  "id" TEXT NOT NULL,
  "webUserId" TEXT,
  "emailHash" TEXT,
  "action" TEXT NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WebUserActivityLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "WebUserActivityLog_webUserId_createdAt_idx" ON "WebUserActivityLog"("webUserId", "createdAt");
CREATE INDEX IF NOT EXISTS "WebUserActivityLog_emailHash_idx" ON "WebUserActivityLog"("emailHash");
CREATE INDEX IF NOT EXISTS "WebUserActivityLog_createdAt_idx" ON "WebUserActivityLog"("createdAt");

CREATE TABLE IF NOT EXISTS "AuditCheckpoint" (
  "id" TEXT NOT NULL,
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ok" BOOLEAN NOT NULL,
  "entries" INTEGER NOT NULL,
  "firstSeq" INTEGER,
  "lastSeq" INTEGER,
  "headHash" TEXT,
  "problem" TEXT,
  "alertSentAt" TIMESTAMP(3),
  CONSTRAINT "AuditCheckpoint_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AuditCheckpoint_checkedAt_idx" ON "AuditCheckpoint"("checkedAt");

ALTER TABLE "AuditLog" ALTER COLUMN "userId" DROP NOT NULL;
