import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const page = readFileSync(join(__dirname, '../../app/(public)/about/page.tsx'), 'utf8');

/**
 * The About page follows the founder's own "About" design (uploaded 16 December 2026), in the site's fonts and
 * body colours.
 */
describe('the About page follows the uploaded design', () => {
  it('uses the site’s own fonts and body colours, with only the red accent from the design', () => {
    expect(page).toContain('font-sora');
    expect(page).toContain('font-jakarta');
    expect(page).not.toMatch(/Instrument Serif|Georgia|font-serif|JetBrains/);
    for (const beige of ['#FCFBF9', '#F5F2ED', '#E5E0D8', '#C9C3B9']) expect(page, beige).not.toContain(beige);
    for (const c of ['#B4121D', '#A80F14', '#FBEBEC', '#E5E7EB', '#111827']) expect(page, c).toContain(c);
  });

  it('shows live numbers from the site, never the sample figures in the mockup', () => {
    expect(page).toContain('countPlus(counts.startups)');
    expect(page).toContain('countPlus(counts.tools)');
    expect(page).toContain('usdPlus(counts.fundingUsd)');
    expect(page).not.toMatch(/'15\+'|'24\+'|\$139M/);
  });

  it('uses the real DPIIT mark and the founder’s real portrait, not placeholders', () => {
    expect(page).toContain('src="/startup-india.png"');
    expect(page).toContain('src="/founder-venkatesh.png"');
    expect(page).not.toMatch(/DPIIT logo|Founder portrait/);
  });

  it('every product in the diagram opens its real page', () => {
    for (const href of ['/stories', '/tools', '/india-ai', '/jobs', '/funding', '/events']) expect(page, href).toContain(`href: '${href}'`);
    expect(page).not.toContain('href="#"');
  });

  it('describes verification as it works today: work email first, a DNS record as the other way', () => {
    expect(page).toContain('Confirm it with your work email, or one DNS record.');
  });

  it('keeps the page’s search-engine data', () => {
    expect(page).toContain("'@type': 'AboutPage'");
    expect(page).toContain('jsonLd(aboutSchema)');
  });
});
