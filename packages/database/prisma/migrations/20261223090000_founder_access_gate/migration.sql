-- Founder portal access gate: a founder must prove they control a company domain (a code sent to a work email on
-- it, or a DNS record) before any portal page, API or action works. Only new columns and one new table are added.
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "accessVerifiedAt" TIMESTAMP(3);
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "accessMethod" TEXT;
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "accessDomain" TEXT;

-- Founders who already own a verified startup have given this proof: they carry on as before.
UPDATE "FounderUser" f
SET "accessVerifiedAt" = NOW(), "accessMethod" = 'STARTUP',
    "accessDomain" = (SELECT s."verifiedDomain" FROM "Startup" s
                      WHERE s."ownerId" = f.id AND s."isVerified" = true AND s."deletedAt" IS NULL
                      ORDER BY s."createdAt" ASC LIMIT 1)
WHERE f."accessVerifiedAt" IS NULL
  AND EXISTS (SELECT 1 FROM "Startup" s WHERE s."ownerId" = f.id AND s."isVerified" = true AND s."deletedAt" IS NULL);

-- Email domains staff have blocked, on top of the built-in throwaway list.
CREATE TABLE IF NOT EXISTS "BlockedEmailDomain" (
  "domain" TEXT NOT NULL,
  "reason" TEXT,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BlockedEmailDomain_pkey" PRIMARY KEY ("domain")
);
INSERT INTO "BlockedEmailDomain" ("domain", "reason", "createdBy")
VALUES ('kruat.com', 'Throwaway mail domain used in the 14 Dec 2026 probing', 'migration')
ON CONFLICT ("domain") DO NOTHING;
