-- Indexes for the busiest lists. Only indexes are added; no table or row changes.

-- The public jobs list: open, visible jobs, newest first. The existing indexes start with "isActive", which the
-- list does not filter by, so they could not be used for it.
CREATE INDEX IF NOT EXISTS "JobBoardListing_public_newest_idx" ON "JobBoardListing" ("publishedAt" DESC)
  WHERE status = 'OPEN' AND "deletedAt" IS NULL AND "moderationHold" = false AND "showOnJobsPage" = true;
CREATE INDEX IF NOT EXISTS "JobBoardListing_public_category_idx" ON "JobBoardListing" (category, "publishedAt" DESC)
  WHERE status = 'OPEN' AND "deletedAt" IS NULL AND "moderationHold" = false AND "showOnJobsPage" = true;

-- A host's registrations list: one event, by status, in order of sign-up.
CREATE INDEX IF NOT EXISTS "EventRegistration_eventId_status_registeredAt_idx" ON "EventRegistration" ("eventId", status, "registeredAt");

-- Startup list filtered by city (compared without regard to capitals).
CREATE INDEX IF NOT EXISTS "Startup_city_lower_idx" ON "Startup" (lower("headquartersCity")) WHERE "deletedAt" IS NULL AND "isApproved" = true;

-- The weekly follow email walks the follows that have emails on and are due.
CREATE INDEX IF NOT EXISTS "StartupFollow_email_due_idx" ON "StartupFollow" ("lastSentAt", id) WHERE "emailUpdates" = true AND "unsubscribedAt" IS NULL;

-- Job alerts are taken oldest first.
CREATE INDEX IF NOT EXISTS "JobAlertSubscription_due_idx" ON "JobAlertSubscription" ("lastSentAt" NULLS FIRST) WHERE "confirmedAt" IS NOT NULL AND "unsubscribedAt" IS NULL;
