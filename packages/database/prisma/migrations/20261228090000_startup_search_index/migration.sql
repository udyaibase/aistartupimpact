-- Startup search reads only the startups that can match, instead of every startup.

-- The near-miss name match ("perfois" finds Perfios) and "name contains" can use this index.
CREATE INDEX IF NOT EXISTS "Startup_name_lower_trgm_idx" ON "Startup" USING GIN (lower(name) gin_trgm_ops);
-- A category word in the search ("fintech") can use this one.
CREATE INDEX IF NOT EXISTS "Startup_category_trgm_idx" ON "Startup" USING GIN (category gin_trgm_ops);

-- The index-backed near-miss match uses the database's own similarity limit. The search's exact rule accepts a
-- name from 0.45 (for words of five letters or more), so the limit is lowered from the default 0.6 to 0.45. The
-- website checks this value and only uses the faster path when it is in place. Nothing else uses this limit.
DO $$ BEGIN
  EXECUTE format('ALTER DATABASE %I SET pg_trgm.word_similarity_threshold = 0.45', current_database());
END $$;
