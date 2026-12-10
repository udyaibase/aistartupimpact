-- Court-ready audit trail.
-- 1. The staff audit log becomes tamper-evident: every entry carries a number and a hash of itself plus the hash
--    of the entry before it. Editing an entry, or removing one from the middle, breaks the chain and shows up in
--    the admin's integrity check. Entries cannot be edited at all. The daily job may still remove the oldest ones.
-- 2. Legal holds: while one is active, the daily job stops deleting logs.
-- Nothing is removed by this migration.

ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "seq" INTEGER;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "prevHash" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "hash" TEXT;

-- What an entry's hash covers. Explicit columns, so adding a column later never changes old hashes.
CREATE OR REPLACE FUNCTION audit_log_digest(prev TEXT, r "AuditLog") RETURNS TEXT AS $$
  SELECT encode(sha256(convert_to(
    coalesce(prev, '') || jsonb_build_array(
      r."seq", r."id", r."userId", r."action", r."resourceType", r."resourceId", r."before", r."after", r."ipAddress",
      (extract(epoch FROM r."createdAt") * 1000)::bigint
    )::text, 'UTF8')), 'hex');
$$ LANGUAGE sql IMMUTABLE;

-- Existing entries: number them oldest first, then chain them.
WITH numbered AS (SELECT id, row_number() OVER (ORDER BY "createdAt", id) AS n FROM "AuditLog" WHERE "seq" IS NULL)
UPDATE "AuditLog" a SET "seq" = n.n + coalesce((SELECT max("seq") FROM "AuditLog"), 0) FROM numbered n WHERE a.id = n.id;

DO $$
DECLARE rec "AuditLog"; prev TEXT := NULL; h TEXT;
BEGIN
  FOR rec IN SELECT * FROM "AuditLog" ORDER BY "seq" LOOP
    IF rec."hash" IS NULL THEN
      rec."prevHash" := prev;
      h := audit_log_digest(prev, rec);
      UPDATE "AuditLog" SET "prevHash" = prev, "hash" = h WHERE id = rec.id;
      prev := h;
    ELSE
      prev := rec."hash";
    END IF;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "AuditLog_seq_key" ON "AuditLog"("seq");
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- New entries: numbered and chained by the database itself, one at a time, whoever writes them.
CREATE OR REPLACE FUNCTION audit_log_chain() RETURNS trigger AS $$
DECLARE last_seq INTEGER; last_hash TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(778201);
  SELECT "seq", "hash" INTO last_seq, last_hash FROM "AuditLog" ORDER BY "seq" DESC NULLS LAST LIMIT 1;
  NEW."seq" := coalesce(last_seq, 0) + 1;
  NEW."prevHash" := last_hash;
  NEW."hash" := audit_log_digest(last_hash, NEW);
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_chain_insert ON "AuditLog";
CREATE TRIGGER audit_log_chain_insert BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION audit_log_chain();

-- Entries are append-only.
CREATE OR REPLACE FUNCTION audit_log_no_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Audit log entries cannot be changed';
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_block_update ON "AuditLog";
CREATE TRIGGER audit_log_block_update BEFORE UPDATE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION audit_log_no_update();

CREATE TABLE IF NOT EXISTS "LegalHold" (
  "id" TEXT NOT NULL,
  "caseRef" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "createdByEmail" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "releasedAt" TIMESTAMP(3),
  "releasedByEmail" TEXT,
  "releaseNote" TEXT,
  CONSTRAINT "LegalHold_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "LegalHold_releasedAt_idx" ON "LegalHold"("releasedAt");
