-- Two more optional fields for the public founder page: a GitHub link, and what the founder is open to (hiring,
-- fundraising, partnerships, speaking, mentoring). New columns only; nothing existing is changed.
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "github" TEXT;
ALTER TABLE "FounderUser" ADD COLUMN IF NOT EXISTS "openTo" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
