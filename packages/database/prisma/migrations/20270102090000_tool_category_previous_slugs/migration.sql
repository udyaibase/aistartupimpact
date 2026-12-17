-- Old links of a tool category. When two categories that meant the same thing become one, or a category's link
-- is corrected, the old link is remembered here so /tools/category/<old link> can send visitors and search
-- engines to the category that replaced it. Only a new column is added; nothing existing is changed or removed.
ALTER TABLE "ToolCategory" ADD COLUMN IF NOT EXISTS "previousSlugs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE INDEX IF NOT EXISTS "ToolCategory_previousSlugs_idx" ON "ToolCategory" USING GIN ("previousSlugs");
