import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/** Found while testing the live site in a browser on 17 December 2026. */
describe('search results page', () => {
  it('finds jobs and events too, like the search box on the home page that links to it', () => {
    const api = src('app/api/search/route.ts');
    expect(api).toContain("'job' AS result_type");
    expect(api).toContain("'event' AS result_type");
    expect(api).toContain('const [articles, tools, startups, jobs, events] = await Promise.all(searchPromises);');
    const page = src('app/(public)/search/page.tsx');
    expect(page).toContain("{ label: 'Jobs', value: 'jobs', icon: Briefcase }");
    expect(page).toContain("{ label: 'Events', value: 'events', icon: Calendar }");
    expect(page).toContain('? `/jobs/${result.slug}`');
    expect(page).toContain('? `/events/${result.slug}`');
  });
  it('shows only open, public jobs and upcoming public events', () => {
    const api = src('app/api/search/route.ts');
    expect(api).toContain(`jl.status = 'OPEN' AND jl."moderationHold" = false AND jl."deletedAt" IS NULL`);
    expect(api).toContain(`ev.status = 'PUBLISHED' AND ev."deletedAt" IS NULL AND ev."endAt" > NOW() AND ev.visibility = 'PUBLIC'`);
  });
});

describe('sitemaps list only pages that open', () => {
  it('no "general application" entry in the jobs sitemap', () => {
    expect(src('app/(public)/jobs/sitemap.ts')).toContain('AND "isGeneral" = false');
  });
  it('no inactive author, and no address the author page treats as a founder\'s old one', () => {
    const s = src('app/(public)/authors/sitemap.ts');
    expect(s).toContain(`u."isActive" = true AND u.slug NOT LIKE 'founder-%'`);
  });
});

describe('the organizer dashboard greeting', () => {
  it('uses the time in India, like the founder dashboard', () => {
    expect(src('app/organizer/page.tsx')).toContain("timeZone: 'Asia/Kolkata'");
  });
});

describe('job lists never show a company\'s "General application" entry (it has no page: the link was a 404)', () => {
  it('the jobs page, home page, both searches and the startups hub all leave it out', () => {
    for (const f of ['lib/jobs/search.ts', 'lib/home.ts', 'app/api/home/search/route.ts', 'app/api/search/route.ts', 'lib/startups/hub.ts']) {
      expect(src(f), f).toContain('jl."isGeneral" = false');
    }
  });
});

describe('readers can post comments (the database refused every one: the author link pointed at the staff table)', () => {
  const root = join(__dirname, '../../../..');
  it('the comment author is a website account, in the schema and in the database', () => {
    const schema = readFileSync(join(root, 'packages/database/prisma/schema.prisma'), 'utf8');
    const model = schema.slice(schema.indexOf('model Comment {'), schema.indexOf('}', schema.indexOf('model Comment {')));
    expect(model).toContain('WebUser?      @relation(fields: [userId], references: [id], onDelete: SetNull)');
    expect(model).not.toMatch(/\n\s+User\s+User\?/);
    const sql = readFileSync(join(root, 'packages/database/prisma/migrations/20270101090000_comment_author_is_web_user/migration.sql'), 'utf8');
    expect(sql).toContain('REFERENCES "WebUser"(id) ON DELETE SET NULL');
    expect(sql).toContain('DROP CONSTRAINT IF EXISTS "Comment_userId_fkey"');
  });
  it('the route saves the signed-in website user as the author', () => {
    expect(src('app/api/articles/[slug]/comments/route.ts')).toContain('${session.id}, ${session.name.slice(0, 100)}');
  });
});

describe('filter sidebars scroll up and down only (the AI tools one also scrolled sideways on the live site)', () => {
  it('neither sidebar can scroll sideways, and filter groups may shrink to the sidebar\'s width', () => {
    const tools = src('components/ToolsListWithComparison.tsx');
    expect(tools).toContain('sticky overflow-y-auto overflow-x-hidden overscroll-contain');
    const aside = tools.slice(tools.indexOf('sticky overflow-y-auto overflow-x-hidden'), tools.indexOf('</aside>', tools.indexOf('sticky overflow-y-auto overflow-x-hidden')));
    const groups = aside.match(/<fieldset className="[^"]*"/g) ?? [];
    expect(groups.length).toBeGreaterThanOrEqual(2);
    for (const g of groups) expect(g).toContain('min-w-0');
    expect(src('components/startups/StartupFilterSidebar.tsx')).toContain('sticky self-start overflow-y-auto overflow-x-hidden overscroll-contain');
  });
});
