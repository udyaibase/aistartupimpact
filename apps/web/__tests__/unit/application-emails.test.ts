import { describe, it, expect, vi, beforeEach } from 'vitest';

const sent = vi.hoisted(() => [] as any[]);
vi.mock('@/lib/email/send', async (orig) => ({ ...(await orig<typeof import('@/lib/email/send')>()), sendEmail: vi.fn(async (o: any) => { sent.push(o); return { success: true }; }) }));

import { sendApplicationReceived, sendNewApplicationAlert } from '@/lib/jobs/apply-emails';
import { emailLogText } from '@/lib/email/send';

// The readable text of an email, the same way the dev email log shows it (no tag-stripping regex of our own).
const text = (html: string) => emailLogText(html);
// Copy rules for these emails: no dashes as punctuation, no emojis.
const DASHES = /[‒–—―]| - /;
const EMOJI = /\p{Extended_Pictographic}/u;

beforeEach(() => { sent.length = 0; });

describe('application received email', () => {
  it('guest: tracking link to the private status page, and a way to keep it in an account', async () => {
    await sendApplicationReceived({ to: 'asha@example.com', name: 'Asha Rao', jobTitle: 'ML Engineer', company: 'Acme', statusToken: 'tok123', applicationId: 'a1', inAccount: false });
    const m = sent[0];
    expect(m.subject).toBe('Application received: ML Engineer at Acme');
    expect(m.html).toContain('/applications/tok123');
    expect(m.html).toContain('/my-applications"');
    expect(text(m.html)).toContain('Keep all your applications in one place');
    expect(text(m.html)).toContain('What happens next');
    expect(text(m.html)).toMatch(/Role\s+ML Engineer/);
  });

  it('signed in: the button opens the application in My applications', async () => {
    await sendApplicationReceived({ to: 'asha@example.com', name: 'Asha Rao', jobTitle: 'ML Engineer', company: 'Acme', statusToken: 'tok123', applicationId: 'a1', inAccount: true });
    const m = sent[0];
    expect(m.html).toContain('/my-applications/a1');
    expect(m.html).not.toContain('/applications/tok123');
    expect(text(m.html)).toContain('saved in your Udyaibase account');
  });

  it('escapes what the candidate and employer typed', async () => {
    await sendApplicationReceived({ to: 'x@example.com', name: '<b>Eve</b>', jobTitle: 'Dev <script>', company: 'A&B', statusToken: 't' });
    expect(sent[0].html).not.toContain('<script>');
    expect(sent[0].html).toContain('A&amp;B');
  });
});

describe('copy rules', () => {
  it('neither email uses dashes as punctuation or emojis', async () => {
    await sendApplicationReceived({ to: 'a@example.com', name: 'Asha Rao', jobTitle: 'ML Engineer', company: 'Acme', statusToken: 't', inAccount: false });
    await sendApplicationReceived({ to: 'a@example.com', name: 'Asha Rao', jobTitle: 'ML Engineer', company: 'Acme', statusToken: 't', applicationId: 'a1', inAccount: true });
    await sendNewApplicationAlert({ to: 'hr@acme.ai', candidateName: 'Asha Rao', jobTitle: 'ML Engineer', jobId: 'j1', matched: 3, total: 5, source: 'Udyaibase AI Jobs' });
    for (const m of sent) {
      expect(text(m.html)).not.toMatch(DASHES);
      expect(m.subject).not.toMatch(DASHES);
      expect(m.html + m.subject).not.toMatch(EMOJI);
    }
    expect(text(sent[2].html)).toMatch(/Skills match\s+3 of 5/);
  });
});
