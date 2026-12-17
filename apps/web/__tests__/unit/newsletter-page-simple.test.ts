import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const page = src('app/(public)/newsletter/page.tsx');
const view = src('app/(public)/newsletter/NewsletterClient.tsx');

/**
 * The newsletter page follows the founder's own "Newsletter v2" design (17 files uploaded 16 December 2026):
 * one rounded panel, the offer centred on top, "Inside every issue" in a band below, light and dark.
 */
describe('the newsletter page follows the uploaded design', () => {
  it('sits on the site’s own body colours, with only the red accent from the design', () => {
    // No beige page of its own: the site's body shows around the white panel.
    expect(view).toContain('md:bg-transparent');
    for (const beige of ['#EFEBE4', '#FCFBF9', '#F5F2ED', '#E5E0D8']) expect(view, beige).not.toContain(beige);
    for (const c of ['#FFFFFF', '#E5E7EB', '#111827', '#B4121D', '#A80F14', '#FF5A63', '#E11D2A']) expect(view, c).toContain(c);
  });

  it('uses the site’s own fonts, not the design’s serif', () => {
    expect(view).toContain('font-sora');
    expect(view).toContain('font-jakarta');
    expect(view).not.toMatch(/Instrument Serif|Georgia|font-serif/);
  });

  it('fills the screen, and on phones the button sits under the box at full width', () => {
    expect(view).toContain('min-h-[calc(100dvh-7.5rem)]');
    expect(view).toContain('flex w-full flex-col gap-2.5 md:flex-row');
  });

  it('shows real funding rounds from the site, never the sample names in the mockup', () => {
    expect(page).toContain('getFundingRounds().catch(() => [])');
    expect(page).toContain('.slice(0, 2)');
    expect(view).not.toMatch(/Kavach|ArogyaScan|50\.8|329/);
    // With no rounds the small box is left out.
    expect(view).toContain('{i === 0 && rounds.length > 0 && (');
  });

  it('shows a real founder story from the site under "Founder stories and interviews"', () => {
    expect(page).toContain("listArticles('stories', {}, { limit: 1 })");
    expect(view).toContain("title: 'Founder stories and interviews'");
    expect(view).toContain('<a href={story.href}');
    // With no story yet, the plain line stands in.
    expect(view).toContain('The story behind the startup, in the founder’s own words.');
  });

  it('offers "Read a past issue" only when there is a real one to open', () => {
    expect(view).toContain('{pastIssue && (');
    expect(view).not.toContain('href="#"');
  });

  it('makes no reading-time promise and names no companies as readers', () => {
    expect(view).not.toMatch(/five minutes|Google|Flipkart|Zerodha/);
  });

  it('shows problems on the page, never in a browser alert box, and never blocks scrolling', () => {
    expect(view).not.toContain('alert(');
    expect(view).toContain('role="alert"');
    expect(view).not.toContain("style.overflow = 'hidden'");
  });

  it('still subscribes through the same address, with the human check', () => {
    expect(view).toContain("fetch('/api/newsletter/subscribe'");
    expect(view).toContain("source: 'newsletter_page'");
    expect(view.match(/<TurnstileWidget/g)?.length).toBe(1);
  });
});

describe('the footer around the newsletter', () => {
  const footer = src('components/layout/Footer.tsx');
  const form = src('components/SubscribeForm.tsx');

  it('leaves its own sign-up card out on the newsletter page, where it would repeat the form above it', () => {
    expect(footer).toContain("const onNewsletterPage = pathname === '/newsletter' || pathname.startsWith('/newsletter/');");
    expect(footer).toContain('{!onNewsletterPage && (');
  });

  it('says how to unsubscribe truthfully, and no longer links the word to the Privacy page', () => {
    // The unsubscribe page only works from the link in an email; Privacy is linked as Privacy.
    expect(form).toContain('Unsubscribe at any time with the link in every email.');
    expect(form).not.toMatch(/>unsubscribe<\/Link>/);
    expect(form).toMatch(/href="\/privacy"[^>]*>Privacy<\/Link>/);
  });
});
