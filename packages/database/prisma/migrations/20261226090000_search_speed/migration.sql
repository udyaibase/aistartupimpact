-- Faster search and cheaper view counting. Nothing is removed from any table; only indexes and triggers change.

-- 1. "Contains" search (name ILIKE '%text%') can use an index instead of reading every row.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS "Startup_name_trgm_idx" ON "Startup" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "AiTool_name_trgm_idx" ON "AiTool" USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "AiTool_tagline_trgm_idx" ON "AiTool" USING GIN (tagline gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "JobBoardListing_title_trgm_idx" ON "JobBoardListing" USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "JobBoardEmployer_companyName_trgm_idx" ON "JobBoardEmployer" USING GIN ("companyName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Event_title_trgm_idx" ON "Event" USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "FounderUser_name_trgm_idx" ON "FounderUser" USING GIN (name gin_trgm_ops);

-- 2. Job search uses the job's search data. Skills are added to it, and it is rebuilt only when the words change,
--    not on every view or click of the job (those only change a counter).
CREATE OR REPLACE FUNCTION jobboard_listing_search_trigger() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('english', COALESCE(NEW.title, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(array_to_string(NEW.skills, ' '), '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(NEW."shortDescription", '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(NEW.description, '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS jobboard_listing_search_update ON "JobBoardListing";
CREATE TRIGGER jobboard_listing_search_update
  BEFORE INSERT OR UPDATE OF title, "shortDescription", description, skills ON "JobBoardListing"
  FOR EACH ROW EXECUTE FUNCTION jobboard_listing_search_trigger();

UPDATE "JobBoardListing" SET "searchVector" =
  setweight(to_tsvector('english', COALESCE(title, '')), 'A') ||
  setweight(to_tsvector('english', COALESCE(array_to_string(skills, ' '), '')), 'B') ||
  setweight(to_tsvector('english', COALESCE("shortDescription", '')), 'B') ||
  setweight(to_tsvector('english', COALESCE(description, '')), 'C');

-- 3. The same for articles and startups: a view (viewCount + 1) no longer rebuilds the search data.
DROP TRIGGER IF EXISTS article_search_vector_trigger ON "Article";
CREATE TRIGGER article_search_vector_trigger
  BEFORE INSERT OR UPDATE OF title, excerpt, "contentText", "seoDescription" ON "Article"
  FOR EACH ROW EXECUTE FUNCTION article_search_vector_update();

DROP TRIGGER IF EXISTS startup_search_vector_trigger ON "Startup";
CREATE TRIGGER startup_search_vector_trigger
  BEFORE INSERT OR UPDATE OF name, tagline, description ON "Startup"
  FOR EACH ROW EXECUTE FUNCTION startup_search_vector_update();

-- Some databases have a second, identical startup trigger that was added by hand (same words, other name). Where it
-- exists it gets the same limit, so it does not go on rebuilding the search data on every change.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid WHERE tg.tgname = 'startup_search_vector_update' AND c.relname = 'Startup') THEN
    DROP TRIGGER startup_search_vector_update ON "Startup";
    CREATE TRIGGER startup_search_vector_update
      BEFORE INSERT OR UPDATE OF name, tagline, description ON "Startup"
      FOR EACH ROW EXECUTE FUNCTION update_startup_search_vector();
  END IF;
END $$;

-- AI tools had two triggers. The older one ran on every change (an upvote too) and wrote the search data without
-- founder names, undoing the newer one. The newer one (tool_search_vector_update, only when the words change) stays.
DROP TRIGGER IF EXISTS tool_search_vector_trigger ON "AiTool";
UPDATE "AiTool" SET "searchVector" =
  setweight(to_tsvector('english', COALESCE(name, '')), 'A') ||
  setweight(to_tsvector('english', COALESCE(tagline, '')), 'B') ||
  setweight(to_tsvector('english', COALESCE(description, '')), 'C') ||
  setweight(to_tsvector('english', COALESCE(array_to_string("founderNames", ' '), '')), 'D')
WHERE "deletedAt" IS NULL;

-- 4. Lookups that had no index: a startup's or tool's articles (weekly follow email, profile pages), a tag's articles.
CREATE INDEX IF NOT EXISTS "Article_startupId_idx" ON "Article"("startupId");
CREATE INDEX IF NOT EXISTS "Article_toolId_idx" ON "Article"("toolId");
CREATE INDEX IF NOT EXISTS "ArticleTag_tagId_idx" ON "ArticleTag"("tagId");
