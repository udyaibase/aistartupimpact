import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { understandStartupQuery, understandToolQuery } from '@/lib/search/understand';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const route = src('app/api/home/search/route.ts');
const box = src('components/home/HomeSearch.tsx');

/** The home hero search reads a normal sentence (17 December 2026). No AI service is called. */
describe('home hero search reads sentences', () => {
  it('a sentence about a tool is read for its price and its topic', () => {
    const q = understandToolQuery('I need a free tool to write blog posts');
    expect(q.chips.map((c) => c.label)).toContain('Free');
    expect(q.groups.flat()).toEqual(expect.arrayContaining(['write', 'blog']));
  });

  it('a sentence about startups is read for city, funding and sector', () => {
    const q = understandStartupQuery('funded fintech startups in bengaluru');
    expect(q.city).toBe('Bengaluru');
    expect(q.funding).toBe('funded');
    expect(q.chips.map((c) => c.label)).toContain('FinTech');
  });

  it('tools are found with the same search as the AI tools page, which reads tags', () => {
    expect(route).toContain('searchToolsDirectory(parseToolSearch(');
    expect(route).toContain('searchDirectory(parseDirectoryQuery(');
  });

  it('a name still comes first, and typing a name asks nothing extra', () => {
    expect(route).toContain('jobs: fill(byName.jobs, smartJobs)');
    expect(route).toContain('byName.tools.length < PER_GROUP ?');
    expect(route).toContain('sentence && byName.startups.length < PER_GROUP ?');
  });

  it('one stray word is not a match for jobs and events', () => {
    expect(route).toContain('const need = patterns.length >= 3 ? Math.ceil(patterns.length / 2) : 1;');
    expect(route.match(/WHERE q\.hits >= \$\{need\}/g)?.length).toBe(2);
  });

  it('an event is never matched on its private address', () => {
    const events = route.slice(route.indexOf('// Events: the topic words'));
    expect(events).not.toMatch(/e\.address|e\."venueName"|venueMapUrl/);
  });

  it('a visitor\'s % and _ stay plain characters in the topic words', () => {
    expect(route).toContain('.map((w) => `%${likeSafe(w)}%`)');
  });

  it('the box takes a full sentence and says what it understood', () => {
    expect(box).toContain('maxLength={120}');
    expect(route).toContain(".slice(0, 120)");
    expect(box).toContain('Understood as');
  });

  it('Enter on a sentence opens the list that understands it, not the name-only search page', () => {
    expect(box).toContain("scope === 'tools' ? `/tools/all?q=${text}`");
    expect(box).toContain('resultsHref(bestScope(scope, text, hits), text)');
  });
});
