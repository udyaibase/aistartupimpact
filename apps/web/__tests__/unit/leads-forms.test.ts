import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { LEAD_LIMITS, cleanLead, leadReference, withScheme } from '@udyaibase/utils/leads';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

const partner = (over: Record<string, unknown> = {}) => ({
  kind: 'PARTNER', name: 'Ravi Kumar', email: 'ravi@acme.example', phone: '', role: 'Marketing lead', company: 'Acme AI', website: 'acme.example',
  partnerType: 'SPONSORSHIP', budget: '25K_1L', timeline: 'THIS_MONTH', message: 'We would like to sponsor the weekly newsletter for a month.', canContact: true, ...over,
});
const story = (over: Record<string, unknown> = {}) => ({
  kind: 'STORY', name: 'Asha Rao', email: 'asha@krishi.example', phone: '+91 98765 43210', role: 'Founder', company: 'Krishi Mitra', website: 'krishi.example',
  city: 'Pune', stage: 'EARLY', channel: 'BOTH', headline: 'How we got our first thousand farmers on WhatsApp',
  story: 'We answer farmers’ questions about crops, weather and prices over WhatsApp, in Marathi and Hindi. It started with one village.',
  traction: '1,000 farmers', links: 'krishi.example/demo\nhttps://example.com/press', canContact: true, confirmTrue: true, ...over,
});

/**
 * The public "Partner with us" and "Feature your story" forms (16 December 2026). What they send becomes a lead
 * the team reads in the admin. One set of checks is shared by the form and the server.
 */
describe('what a lead form may send', () => {
  it('accepts a complete partnership request and tidies it', () => {
    const r = cleanLead(partner({ name: '  Ravi   Kumar ', email: 'Ravi@Acme.Example' }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lead.name).toBe('Ravi Kumar');
    expect(r.lead.email).toBe('ravi@acme.example');
    expect(r.lead.website).toBe('https://acme.example');
    expect(r.lead.details).toEqual({ partnerType: 'SPONSORSHIP', budget: '25K_1L', timeline: 'THIS_MONTH' });
  });

  it('accepts a complete story, with up to three links', () => {
    const r = cleanLead(story());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lead.details.links).toEqual(['https://krishi.example/demo', 'https://example.com/press']);
    expect(r.lead.details.headline).toBe('How we got our first thousand farmers on WhatsApp');
    expect(cleanLead(story({ links: 'a.example b.example c.example d.example' }))).toMatchObject({ ok: false, field: 'links' });
  });

  it('names the field that is wrong, so the form can point at it', () => {
    expect(cleanLead(partner({ name: 'R' }))).toMatchObject({ ok: false, field: 'name' });
    expect(cleanLead(partner({ email: 'not-an-email' }))).toMatchObject({ ok: false, field: 'email' });
    expect(cleanLead(partner({ email: 'a@b' }))).toMatchObject({ ok: false, field: 'email' });
    expect(cleanLead(partner({ phone: 'call me' }))).toMatchObject({ ok: false, field: 'phone' });
    expect(cleanLead(partner({ company: '' }))).toMatchObject({ ok: false, field: 'company' });
    expect(cleanLead(partner({ message: 'too short' }))).toMatchObject({ ok: false, field: 'message' });
    expect(cleanLead(story({ website: '' }))).toMatchObject({ ok: false, field: 'website' });
    expect(cleanLead(story({ story: 'short' }))).toMatchObject({ ok: false, field: 'story' });
  });

  it('only takes choices that are on the form', () => {
    expect(cleanLead(partner({ partnerType: 'FREE_MONEY' }))).toMatchObject({ ok: false, field: 'partnerType' });
    expect(cleanLead(partner({ budget: '1 crore' }))).toMatchObject({ ok: false, field: 'budget' });
    expect(cleanLead(story({ stage: 'UNICORN' }))).toMatchObject({ ok: false, field: 'stage' });
    expect(cleanLead({ ...partner(), kind: 'ADMIN' })).toMatchObject({ ok: false, field: 'kind' });
  });

  it('cannot be sent without consent, and a story not without saying it is true', () => {
    expect(cleanLead(partner({ canContact: false }))).toMatchObject({ ok: false, field: 'canContact' });
    expect(cleanLead(partner({ canContact: 'yes' }))).toMatchObject({ ok: false, field: 'canContact' });
    expect(cleanLead(story({ confirmTrue: false }))).toMatchObject({ ok: false, field: 'confirmTrue' });
  });

  it('holds every text to its limit and survives rubbish', () => {
    expect(cleanLead(partner({ message: 'x'.repeat(LEAD_LIMITS.message[1] + 1) }))).toMatchObject({ ok: false, field: 'message' });
    expect(cleanLead(partner({ name: 'x'.repeat(LEAD_LIMITS.name[1] + 5) }))).toMatchObject({ ok: false, field: 'name' });
    for (const junk of [null, undefined, 'text', 42, [], { kind: 'PARTNER' }]) expect(cleanLead(junk).ok).toBe(false);
  });

  it('an object or a list in a text field is treated as empty, never a crash', () => {
    expect(cleanLead(partner({ company: { toString: 1 } }))).toMatchObject({ ok: false, field: 'company' });
    expect(cleanLead(partner({ name: ['Ravi', 'Kumar'] }))).toMatchObject({ ok: false, field: 'name' });
    expect(cleanLead(partner({ message: { length: 50 } }))).toMatchObject({ ok: false, field: 'message' });
    expect(cleanLead(story({ links: [{ a: 1 }, null, 'krishi.example'] }))).toMatchObject({ ok: true });
  });

  it('a one-line field can never carry a line break (it goes into an email subject)', () => {
    const r = cleanLead(partner({ name: 'Ravi\r\nBcc: x@y.example', company: 'Acme\nAI' }));
    expect(r.ok && r.lead.name).toBe('Ravi Bcc: x@y.example');
    expect(r.ok && r.lead.company).toBe('Acme AI');
    const m = cleanLead(partner({ message: 'First line of the request.\r\nSecond line of it.' }));
    expect(m.ok && m.lead.message).toBe('First line of the request.\nSecond line of it.');
  });

  it('gives a short reference and completes a bare web address', () => {
    expect(leadReference('1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d')).toBe('LD-1A2B3C4D');
    expect(withScheme('acme.example')).toBe('https://acme.example');
    expect(withScheme('http://acme.example')).toBe('http://acme.example');
    expect(withScheme('')).toBe('');
  });
});

describe('the submit route protects itself, in this order', () => {
  const route = src('app/api/leads/route.ts');
  const at = (needle: string) => { const i = route.indexOf(needle); expect(i, needle).toBeGreaterThan(-1); return i; };

  it('rate limit, size cap, trap field, human check, field checks, then saving', () => {
    const order = [
      at('checkRateLimit(authRateLimit'), at('raw.length > MAX_BODY_BYTES'), at('body.company_website'), at('humanCheckFailed(body.turnstileToken)'),
      at('cleanLead(body)'), at('isBlockedEmailDomain('), at('isPublicWebUrl(lead.website)'), at('prisma.lead.create('),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('a bot that fills the hidden field is told all went well and nothing is saved', () => {
    const i = route.indexOf('body.company_website');
    const block = route.slice(i, i + 260);
    expect(block).toContain("reference: 'LD-RECEIVED'");
    expect(block).not.toContain('prisma');
  });

  it('stores what people type as plain text, and never trusts a web address they give', () => {
    expect(route).toContain('stripTags(lead.message)');
    expect(route).toContain('links.some((l) => !isPublicWebUrl(l))');
  });

  it('a second send never changes the first: the same request is only counted, and one address is capped per day', () => {
    expect(route).toContain("data: { resubmissions: { increment: 1 } }");
    expect(route).not.toMatch(/lead\.update\([^)]*\.\.\.data/);
    expect(route).toContain('recent.length >= MAX_PER_WINDOW');
  });

  it('the receipt goes out once per saved request, never for a repeat', () => {
    expect(route).toContain('if (!resent) sendEmailFireAndForget({\n    to: lead.email');
  });

  it('emails escape what was typed, and the team alert holds no message text', () => {
    expect(route).toContain('esc(data.name)');
    const alert = route.slice(route.indexOf("type: 'admin_lead_alert'"));
    expect(alert).not.toMatch(/data\.message|lead\.message|data\.email|data\.phone/);
  });
});

describe('the form and where it is linked', () => {
  const form = src('components/leads/LeadForm.tsx');
  it('runs the shared checks before sending, and has the trap field out of sight and out of the tab order', () => {
    expect(form).toContain('const checked = cleanLead(payload);');
    expect(form).toContain('name="company_website" tabIndex={-1} autoComplete="off"');
    expect(form).toContain('aria-hidden="true"');
  });
  it('is reachable from the footer and the About page', () => {
    const footer = src('components/layout/Footer.tsx');
    expect(footer).toContain("href: '/partner'");
    expect(footer).toContain("href: '/feature-your-story'");
    const about = src('app/(public)/about/page.tsx');
    expect(about).toContain('<Link href="/partner"');
    expect(about).toContain("href: '/feature-your-story'");
  });
});
