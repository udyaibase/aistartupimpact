-- A co-founder link remembers which person of that name in the Founders list it belongs to, so two founders
-- with the same name can each be linked. One new column with a default; nothing existing is changed.
ALTER TABLE "StartupCofounder" ADD COLUMN IF NOT EXISTS "nameIndex" INTEGER NOT NULL DEFAULT 0;
