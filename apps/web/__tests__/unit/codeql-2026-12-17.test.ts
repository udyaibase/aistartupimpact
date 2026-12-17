import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { sanitizeText } from '@/lib/validation';
import { toHandle } from '@/lib/founder/handle';
import { probeSigns } from '@/lib/security/probe-watch';
import { looksLikeEmail } from '@/lib/support/inbound';

const src = (p: string) => readFileSync(join(__dirname, '../../../..', p), 'utf8');
const fast = (fn: () => unknown, ms = 250) => { const t = Date.now(); fn(); expect(Date.now() - t).toBeLessThan(ms); };

/** The 12 code scanning alerts on the pull request of 17 December 2026. */
describe('patterns that a crafted input could make slow', () => {
  it('removing tags from text gives the same results as before, and stays fast on a long run of "<"', () => {
    expect(sanitizeText('<script>alert(1)</script>hi')).toBe('alert(1)hi');
    expect(sanitizeText('<img src=x onerror=alert(1)>')).toBe('');
    expect(sanitizeText('<scr<script>ipt>alert(1)</script>')).not.toContain('<script');
    expect(sanitizeText('<<script>script>alert(1)<</script>/script>')).not.toMatch(/<[^>]*>/);
    expect(sanitizeText('  plain text  ')).toBe('plain text');
    expect(sanitizeText('a < b')).toBe('a < b');
    fast(() => sanitizeText('<'.repeat(200_000)));
    fast(() => sanitizeText('<a'.repeat(100_000)));
  });

  it('a profile address is made the same way as before, and stays fast on a long run of hyphens', () => {
    expect(toHandle('Asha Rao!')).toBe('asha-rao');
    expect(toHandle('--Ravi   Kumar--')).toBe('ravi-kumar');
    expect(toHandle('José Álvarez')).toBe('jose-alvarez');
    expect(toHandle('---')).toBe('');
    expect(toHandle('a'.repeat(100)).endsWith('-')).toBe(false);
    fast(() => toHandle('-'.repeat(200_000) + 'a'));
    fast(() => toHandle('a' + '-!'.repeat(100_000)));
  });

  it('the sign-up email check uses no pattern', () => {
    const r = src('apps/web/app/api/user/auth/signup/route.ts');
    expect(r).toContain('if (!looksLikeEmail(email)) {');
    expect(r).not.toContain('emailRegex');
    expect(looksLikeEmail('asha@example.com')).toBe(true);
    for (const bad of ['', 'asha', 'asha@', '@example.com', 'a@b', 'a b@example.com', 'a@@example.com', 'a@example.']) expect(looksLikeEmail(bad), bad).toBe(false);
    fast(() => looksLikeEmail('!@!.' + '!.'.repeat(100_000)));
  });

  it('the lead form removes tags with no pattern', () => {
    const r = src('apps/web/app/api/leads/route.ts');
    const fn = r.slice(r.indexOf('function stripTags'), r.indexOf('export async function POST'));
    expect(fn).not.toContain('.replace(/<');
  });
});

describe('escaping and logs', () => {
  it('the request-catcher check still works, with host names fully escaped', () => {
    expect(probeSigns('see https://abc.webhook.site/x')).toContain('a request-catcher address');
    expect(probeSigns('our site is mywebhookXsite.example')).not.toContain('a request-catcher address');
    expect(src('apps/web/lib/security/probe-watch.ts')).toContain("v.replace(/[\\\\^$.*+?()[\\]{}|]/g, '\\\\$&')");
  });

  it('log lines use a fixed text, with every outside value put on one line at the call', () => {
    const one = String.raw`.replace(/[\n\r]/g, '')`;
    for (const f of ['apps/web/lib/cache.ts', 'apps/web/lib/billing/razorpay-fee.ts', 'apps/web/lib/events/tickets.ts', 'apps/web/app/api/webhooks/razorpay-advertise/route.ts', 'apps/web/lib/security/probe-watch.ts']) {
      expect(src(f), f).toContain(one);
    }
    expect(src('apps/web/lib/cache.ts')).toContain("console.error('[cache] background rebuild failed %s: %s',");
    const send = src('apps/web/lib/email/send.ts');
    expect(send).toContain("'[email:test-inbox] to=%s type=%s\\n  subject: %s\\n  %s',");
    expect(send).toContain("String(opts.subject)" + one);
  });

  it('the load test refuses production by the whole host name', () => {
    const re = /^https?:\/\/(www\.)?udyaibase\.com(?:[:/?#]|$)/i;
    expect(src('scripts/load-test.js')).toContain(re.source);
    expect(re.test('https://udyaibase.com')).toBe(true);
    expect(re.test('https://www.udyaibase.com/jobs')).toBe(true);
    expect(re.test('https://udyaibase.com.staging.example.com')).toBe(false);
  });
});
