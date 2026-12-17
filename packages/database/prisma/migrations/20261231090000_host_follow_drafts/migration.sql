-- Host follow, a correction.
--
-- 20261222090000_host_follow marked every existing event as "already announced to the host's followers", so that
-- turning the feature on would not email people about old events. That was right for events already public, but it
-- also covered events that were still drafts or waiting for review: when one of those is published later, its
-- followers were never told.
--
-- Events that have never been public go back to "not announced yet". Safe to run more than once.
UPDATE "Event"
SET "hostAnnouncedAt" = NULL
WHERE "hostAnnouncedAt" IS NOT NULL
  AND status IN ('DRAFT', 'PENDING_REVIEW')
  AND "publishedAt" IS NULL;
