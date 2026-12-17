-- Feedback and feature requests sent from inside the founder, hiring and events portals, read by the team in
-- the admin. A new table only; nothing existing is changed.
CREATE TABLE IF NOT EXISTS "PortalFeedback" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "portal" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "rating" INTEGER,
  "fromPath" TEXT,
  "accountId" TEXT NOT NULL,
  "accountEmail" TEXT NOT NULL,
  "accountName" TEXT NOT NULL,
  "canContact" BOOLEAN NOT NULL DEFAULT true,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "staffNote" TEXT,
  "reply" TEXT,
  "repliedAt" TIMESTAMP(3),
  "repliedByEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PortalFeedback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PortalFeedback_status_createdAt_idx" ON "PortalFeedback"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "PortalFeedback_portal_accountId_createdAt_idx" ON "PortalFeedback"("portal", "accountId", "createdAt");
CREATE INDEX IF NOT EXISTS "PortalFeedback_accountEmail_idx" ON "PortalFeedback"("accountEmail");
