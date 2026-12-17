import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { generateToolFAQs, trimToSentence } from '../../lib/seo-utils';
import { similarToolsSubtitle } from '../../components/tools/SimilarToolsCarousel';

const base = {
  name: 'TestGenie',
  slug: 'testgenie',
  tagline: 'Writes unit tests from your existing code',
  description: 'TestGenie writes unit tests from your existing code.',
  websiteUrl: 'https://testgenie.example.com',
  pricingModel: 'OPEN_SOURCE',
};

describe('tool FAQ', () => {
  it('never claims user reviews the page does not have', () => {
    // A stored editor score with no published reviews: no review answer at all.
    const faqs = generateToolFAQs({ ...base, avgRating: null, reviewCount: 0 });
    expect(faqs.some((f) => /users think/i.test(f.question))).toBe(false);
  });

  it('states the real review count and average', () => {
    const faqs = generateToolFAQs({ ...base, avgRating: 4.25, reviewCount: 3 });
    const a = faqs.find((f) => /users think/i.test(f.question))!.answer;
    expect(a).toContain('4.3 out of 5 from 3 user reviews');
    expect(a).not.toMatch(/appreciate/);
  });

  it('does not tell people to pick a plan for an open source tool', () => {
    const faqs = generateToolFAQs(base);
    const start = faqs.find((f) => /get started/i.test(f.question))!.answer;
    expect(start).toMatch(/open source/);
    expect(start).not.toMatch(/choose a plan/i);
    const cost = faqs.find((f) => /cost/i.test(f.question))!.answer;
    expect(cost).not.toMatch(/pricing page at https?:/);
  });

  it('joins founders and use cases as plain English', () => {
    const faqs = generateToolFAQs({
      ...base,
      founderNames: ['Ananya Rao', 'Vikram Shah'],
      useCases: [{ id: '1', text: '• Unit tests.' }, { id: '2', text: 'Test coverage' }],
    });
    expect(faqs.find((f) => /created/i.test(f.question))!.answer).toContain('Ananya Rao and Vikram Shah');
    expect(faqs.find((f) => /use .* for/i.test(f.question))!.answer).toBe('People use TestGenie for Unit tests and Test coverage.');
  });
});

describe('trimToSentence', () => {
  it('leaves short text alone', () => {
    expect(trimToSentence('Short one.', 50)).toBe('Short one.');
  });
  it('ends on a word with an ellipsis, never mid-word', () => {
    const out = trimToSentence('It works in English and regional languages across India', 40);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toMatch(/lan…$/);
  });
  it('prefers a full sentence when one fits', () => {
    expect(trimToSentence('First sentence here. Second sentence that runs on and on.', 36)).toBe('First sentence here.');
  });
});

describe('similar tools subtitle', () => {
  it('only promises the category when every card is in it', () => {
    expect(similarToolsSubtitle([{ matchType: 'same-category' }], 'Coding')).toBe('More Coding tools you might like');
    expect(similarToolsSubtitle([{ matchType: 'same-category' }, { matchType: 'top-rated' }], 'Coding')).toMatch(/then other popular picks/);
    expect(similarToolsSubtitle([{ matchType: 'top-rated' }], 'Coding')).toBe('Popular tools you might like');
  });
});

describe('tool pages in source', () => {
  const page = readFileSync(join(__dirname, '../../app/(public)/tools/[slug]/page.tsx'), 'utf8');
  const hub = readFileSync(join(__dirname, '../../app/(public)/tools/page.tsx'), 'utf8');
  const db = readFileSync(join(__dirname, '../../lib/db.ts'), 'utf8');

  it('shows no score of our own: zero stars until real reviews, and an Editor’s pick chip for tools our team added', () => {
    expect(page).not.toContain('Editor rating');
    expect(page).toContain('0 reviews');
    expect(page).toContain('{!tool.submittedBy && (');
    expect(page).toContain('Editor’s pick');
    expect(page).toContain('<ToolSchema tool={{ ...tool, ...reviewFacts }} />');
    expect(page).toContain('generateToolFAQs({ ...tool, ...reviewFacts })');
  });

  it('has a sidebar card so the column is never empty', () => {
    // The action card (visit, follow, upvote) is always drawn in the side column on a computer, whatever the tool has.
    const aside = page.slice(page.indexOf('<aside'));
    expect(aside).toMatch(/<div className="card hidden p-4 lg:block">/);
    expect(aside).toMatch(/Visit \{tool\.name\}/);
    // The facts the old "At a glance" list held are in the quick facts strip, which phones get too.
    expect(page).toContain('Works with');
  });

  it('hub: no hand-typed tool count, and no "Read the review" without a review', () => {
    expect(hub).not.toContain('1,400+');
    expect(hub).toContain('toolCountLabel(tools.length)');
    expect(hub).not.toContain('Read the review');
  });

  it('never invents a rating for an unrated tool', () => {
    expect(db).not.toContain("parseFloat(t.avgRating || '4.0')");
  });
});

describe('AI Tools home', () => {
  const hub = readFileSync(join(__dirname, '../../app/(public)/tools/page.tsx'), 'utf8');
  const search = readFileSync(join(__dirname, '../../components/tools/ToolsHeroSearch.tsx'), 'utf8');

  it('shows the launch board, and the maker banner last, above the footer', () => {
    expect(hub).toContain('id="tools-launches"');
    expect(hub).toContain('id="tools-submit"');
    expect(hub.indexOf('id="tools-submit"')).toBeGreaterThan(hub.indexOf('id="tools-all"'));
  });

  it('lists categories with the tools that lead each one, without decoration', () => {
    expect(hub).toContain('featuredCategories.map');
    expect(hub).toContain('cat.top.map((t: MiniTool, i: number)');
    expect(hub).not.toMatch(/blur-3xl|bg-gradient-to-r from-brand/);
  });

  it('asks the server for the best matches, once typing pauses, without downloading the whole directory', () => {
    expect(search).toContain('fetch(`/api/tools/search?${searchKey}`)');
    expect(search).not.toContain('/api/tools/directory');
    // A short wait so typing sends one request, not one per letter; an answer for an older search is dropped.
    expect(search).toContain('}, 180);');
    expect(search).toContain('return () => { stale = true; clearTimeout(timer); };');
  });
});
