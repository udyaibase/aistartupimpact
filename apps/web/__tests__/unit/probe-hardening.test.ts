import { describe, it, expect, vi } from 'vitest';

/**
 * The three probes from 14 Dec 2026, replayed: an email-header name, script code in reviews, and a request-catcher
 * address. Each is refused or made harmless at the door, so a later change can't quietly reopen them.
 */

vi.mock('@/lib/db', () => ({ sql: vi.fn(() => Promise.resolve([])) }));

import { personNameProblem, cleanPersonName, personNameOr, nameFromEmail } from '@/lib/security/person-name';
import { checkReview, reviewStatusFor } from '@/lib/reviews/submission';
import { ownLogoProblem } from '@/lib/founder/listing-validation';
import { headerSafe } from '@/lib/email/send';
import { signupSchema } from '@/lib/validation';
import { founderTeamInviteHtml, teamInviteHtml, submissionReceivedHtml, startupRejectionHtml, registrationRejectedHtml } from '@udyaibase/utils';
import { sql } from '@/lib/db';

const PROBE_NAME = 'Test Bcc: attacker@evil.com Subject: Hacked';
const XSS = ['"><img src=x onerror=alert(1)>', '<svg onload=alert(1)>', '<script>alert(document.domain)</script>'];

describe('names', () => {
  it.each([
    PROBE_NAME, 'Ravi\r\nBcc: x@evil.com', 'Ravi\nKumar', 'Ravi\tKumar', ...XSS, 'a', '1234', 'https://evil.com', 'Ravi <b>', 'x'.repeat(81), '', '   ',
  ])('refuses %j', (name) => { expect(personNameProblem(name)).toBeTruthy(); });

  it.each(['Ravi Kumar', 'Lahori Venkatesh', "Seán O'Brien", 'Anne-Marie D.', 'रवि कुमार', 'வெங்கடேஷ்', 'Dr. A. P. J. Abdul Kalam', 'Tata & Sons', '李小龙'])(
    'accepts %j', (name) => { expect(personNameProblem(name)).toBeNull(); });

  it('is not a value at all when it is not text', () => {
    expect(personNameProblem(undefined)).toBeTruthy();
    expect(personNameProblem({ toString: () => 'Ravi' })).toBeTruthy();
  });

  it('tidies spaces and falls back for names we are handed', () => {
    expect(cleanPersonName('  Ravi   Kumar ')).toBe('Ravi Kumar');
    expect(personNameOr(PROBE_NAME, 'Member')).toBe('Member');
    expect(personNameOr('Ravi Kumar', 'Member')).toBe('Ravi Kumar');
    expect(nameFromEmail('ravi.kumar+x@acme.ai')).toBe('ravi.kumar x');
    expect(nameFromEmail('<<>>@acme.ai')).toBe('Member');
  });

  it('applies at site sign-up', () => {
    const base = { email: 'a@acme.ai', password: 'Abcdef12' };
    expect(signupSchema.safeParse({ ...base, name: PROBE_NAME }).success).toBe(false);
    expect(signupSchema.safeParse({ ...base, name: ' Ravi  Kumar ' })).toMatchObject({ success: true, data: { name: 'Ravi Kumar' } });
  });
});

describe('emails', () => {
  it('keeps a subject to one line and drops a reply-to that is not one address', () => {
    expect(headerSafe({ subject: 'Hello\r\nBcc: x@evil.com\u2028Subject: Hacked' }).subject).toBe('Hello Bcc: x@evil.com Subject: Hacked');
    expect(headerSafe({ subject: 'x'.repeat(400) }).subject.length).toBe(250);
    expect(headerSafe({ subject: 's', replyTo: 'a@acme.ai\r\nBcc: x@evil.com' }).replyTo).toBeUndefined();
    expect(headerSafe({ subject: 's', replyTo: 'a@acme.ai, b@evil.com' }).replyTo).toBeUndefined();
    expect(headerSafe({ subject: 's', replyTo: 'host@acme.ai' }).replyTo).toBe('host@acme.ai');
  });

  it.each(XSS)('shows %j as plain text in emails that go to other people', (probe) => {
    const link = '<a href="https://evil.example">Click to verify</a>';
    for (const html of [
      founderTeamInviteHtml(probe + link, 'Editor', 'https://udyaibase.com/x'),
      teamInviteHtml(probe + link, 'Editor', 'https://udyaibase.com/x'),
      submissionReceivedHtml(probe, 'startup', probe + link),
      registrationRejectedHtml(probe, probe + link, '1 Jan', probe),
      startupRejectionHtml(probe, probe, probe, { tagline: probe, description: probe + link, websiteUrl: 'javascript:alert(1)' }),
    ]) {
      expect(html).not.toContain('<img src=x');
      expect(html).not.toContain('<svg onload');
      expect(html).not.toContain('<script>alert');
      expect(html).not.toContain('evil.example">');
      expect(html).not.toContain('javascript:');
    }
  });
});

describe('reviews', () => {
  const ok = { rating: 5, title: 'Great for drafts', body: 'Saves me an hour a day on first drafts.' };

  it('accepts an ordinary review', () => {
    expect(checkReview(ok)).toMatchObject({ ok: true, rating: 5, proofImageUrl: null });
  });

  it('keeps probe text only as plain, short text', () => {
    // Angle brackets are allowed (people write "<3" and "a > b"); the pages show reviews as text, never as HTML.
    const r = checkReview({ ...ok, title: XSS[1], body: XSS[2] });
    expect(r.ok && r.title).toBe(XSS[1]);
  });

  it.each([
    [{ ...ok, title: 'x'.repeat(81) }, 'title'],
    [{ ...ok, body: 'x'.repeat(501) }, 'review'],
    [{ ...ok, body: 'short' }, 'more'],
    [{ ...ok, title: 'Line one\nBcc: x' }, 'characters'],
    [{ ...ok, body: 'Has a null \u0000 byte in the middle' }, 'characters'],
    [{ ...ok, rating: 9 }, 'rating'],
    [{ ...ok, rating: '5; DROP' }, 'rating'],
    [{ ...ok, title: 5 }, 'title'],
    [{ ...ok, proofImageUrl: 'https://webhook.site/12167e66/proof.png' }, 'Upload'],
    [{ ...ok, proofImageUrl: 'javascript:alert(1)' }, 'Upload'],
  ])('refuses %j', (data, hint) => {
    const r = checkReview(data as never);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain(hint);
  });

  it('accepts a proof picture only from our own media storage', () => {
    expect(checkReview({ ...ok, proofImageUrl: 'https://media.udyaibase.com/reviews/a.png' })).toMatchObject({ ok: true, proofImageUrl: 'https://media.udyaibase.com/reviews/a.png' });
  });

  it('holds a review for approval unless the person already has an approved one, whatever the account age', async () => {
    vi.mocked(sql).mockResolvedValueOnce([] as never);
    expect(await reviewStatusFor('u1')).toBe('PENDING');
    vi.mocked(sql).mockResolvedValueOnce([{ '?column?': 1 }] as never);
    expect(await reviewStatusFor('u1')).toBe('APPROVED');
  });
});

describe('logos', () => {
  it('must be uploaded here, not linked from another server', () => {
    expect(ownLogoProblem('https://webhook.site/12167e66-477b-417f-9a49-02efb37a1a52/logo.png')).toBeTruthy();
    expect(ownLogoProblem('http://169.254.169.254/latest/meta-data')).toBeTruthy();
    expect(ownLogoProblem('https://media.udyaibase.com/logos/a.png')).toBeNull();
    expect(ownLogoProblem('')).toBeNull();
  });

  it('lets a logo already on the listing stay when it was not changed', () => {
    expect(ownLogoProblem('https://logo.example.com/acme.png', 'https://logo.example.com/acme.png')).toBeNull();
    expect(ownLogoProblem('https://logo.example.com/other.png', 'https://logo.example.com/acme.png')).toBeTruthy();
  });
});

describe('the open startup form is closed', () => {
  it('answers 410 and stores nothing', async () => {
    const { POST } = await import('@/app/api/startups/submit/route');
    const res = await POST();
    expect(res.status).toBe(410);
    expect(sql).not.toHaveBeenCalledWith(expect.arrayContaining([expect.stringContaining('INSERT INTO "Startup"')]));
  });
});
