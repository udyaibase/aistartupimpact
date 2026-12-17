import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const db = readFileSync(join(__dirname, '../../lib/db.ts'), 'utf8');

/**
 * 17 December 2026: a tool's card showed its rating (4.0) while the tool's own page said "No reviews yet".
 * Reviews are written by website accounts (WebUser), but the page joined the staff table ("User"), which never
 * matched, so every real review was dropped from the page.
 */
describe('a tool page shows the reviews its rating comes from', () => {
  const start = db.indexOf('FROM "ToolReview" r');
  const query = db.slice(start - 400, start + 300);
  it('reads the reviewer from the website accounts table', () => {
    expect(query).toContain('LEFT JOIN "WebUser" u ON u.id = r."userId"');
    expect(query).not.toContain('JOIN "User" u');
  });
  it('keeps a review whose writer has gone (LEFT JOIN), and still only approved ones', () => {
    expect(query).toMatch(/LEFT JOIN "WebUser"/);
    expect(query).toContain("r.status = 'APPROVED'");
  });
});
