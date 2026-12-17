/**
 * The impact score formula lives in one place for both apps: packages/database/impact-score-formula.ts.
 * This file only passes it on, so existing imports keep working. To refresh a stored score from the database, use
 * refreshImpactScores from '@udyaibase/database/impact-score'.
 */
export * from '@udyaibase/database/impact-score-formula';
