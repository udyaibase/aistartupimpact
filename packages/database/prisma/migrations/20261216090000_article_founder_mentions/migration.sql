-- Founders @-tagged in an article, kept the same way startup and tool tags already are. A new table only; nothing
-- existing is changed.
CREATE TABLE IF NOT EXISTS "ArticleFounderMention" (
  "articleId" TEXT NOT NULL,
  "founderId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notifiedAt" TIMESTAMP(3),
  "removedAt" TIMESTAMP(3),
  CONSTRAINT "ArticleFounderMention_pkey" PRIMARY KEY ("articleId", "founderId")
);
CREATE INDEX IF NOT EXISTS "ArticleFounderMention_founderId_idx" ON "ArticleFounderMention"("founderId");

DO $$ BEGIN
  ALTER TABLE "ArticleFounderMention" ADD CONSTRAINT "ArticleFounderMention_articleId_fkey"
    FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ArticleFounderMention" ADD CONSTRAINT "ArticleFounderMention_founderId_fkey"
    FOREIGN KEY ("founderId") REFERENCES "FounderUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
