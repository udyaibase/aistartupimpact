import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * The mail-server check: a throwaway-mail service adds new domains faster than any list, but they all hand their
 * mail to the same few servers. kruat.com (14 Dec 2026) handed its mail to mail.wabblywabble.com.
 */
const resolveMx = vi.fn();
vi.mock('node:dns/promises', () => ({ Resolver: class { resolveMx(d: string) { return resolveMx(d); } } }));
const findFirst = vi.fn();
vi.mock('@udyaibase/database', () => ({ prisma: { blockedEmailDomain: { findFirst: (a: unknown) => findFirst(a) } } }));

const mx = (...hosts: string[]) => hosts.map((exchange, i) => ({ exchange, priority: i }));
const dnsError = (code: string) => Object.assign(new Error(code), { code });
// Each test uses its own domain: answers are remembered for ten minutes.
let n = 0;
const fresh = (tld = 'example') => `brand-new-${++n}.${tld}`;

beforeEach(() => { vi.clearAllMocks(); findFirst.mockResolvedValue(null); });

describe('isBlockedEmail: where the mail goes', () => {
  it('blocks a domain no list knows when its mail goes to the servers kruat.com used', async () => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    resolveMx.mockResolvedValue(mx('mail.wabblywabble.com', 'mail.wallywatts.com'));
    expect(await isBlockedEmail(`someone@${fresh()}`)).toBe(true);
  });

  it('blocks a domain whose mail goes to a service on the throwaway list', async () => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    resolveMx.mockResolvedValue(mx('MX1.Mailinator.com.'));
    expect(await isBlockedEmail(`someone@${fresh()}`)).toBe(true);
  });

  it('blocks a domain whose mail goes to a server staff blocked', async () => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    resolveMx.mockResolvedValue(mx('in.shadymail.example'));
    findFirst.mockImplementation(({ where }: { where: { domain: { in: string[] } } }) => Promise.resolve(where.domain.in.includes('shadymail.example') ? { domain: 'shadymail.example' } : null));
    expect(await isBlockedEmail(`someone@${fresh()}`)).toBe(true);
  });

  it.each([
    ['Google Workspace', ['smtp.google.com']],
    ['Zoho', ['mx.zoho.in', 'mx2.zoho.in']],
    ['Microsoft 365', ['acme-ai.mail.protection.outlook.com']],
    ['its own server', ['mail.acme-own.example']],
  ])('lets a company on %s through', async (_name, hosts) => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    resolveMx.mockResolvedValue(mx(...hosts));
    expect(await isBlockedEmail(`ceo@${fresh()}`)).toBe(false);
  });

  it.each(['ETIMEOUT', 'ESERVFAIL', 'ECONNREFUSED'])('does not block a real person when DNS cannot be asked (%s)', async (code) => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    resolveMx.mockRejectedValue(dnsError(code));
    expect(await isBlockedEmail(`ceo@${fresh()}`)).toBe(false);
  });

  it('still blocks a listed domain without asking DNS at all', async () => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    resolveMx.mockRejectedValue(dnsError('ETIMEOUT'));
    expect(await isBlockedEmail('vogab77057@kruat.com')).toBe(true);
    expect(await isBlockedEmail('a@mailinator.com')).toBe(true);
    expect(resolveMx).not.toHaveBeenCalled();
  });

  it('asks DNS once per domain, then remembers', async () => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    resolveMx.mockResolvedValue(mx('smtp.google.com'));
    const d = fresh();
    await isBlockedEmail(`a@${d}`); await isBlockedEmail(`b@${d}`); await isBlockedEmail(`c@${d}`);
    expect(resolveMx).toHaveBeenCalledTimes(1);
  });

  it('never sends odd text to DNS', async () => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    expect(await isBlockedEmail('a@bad domain.example\r\nBcc: x')).toBe(false);
    expect(await isBlockedEmail('not-an-email')).toBe(false);
    expect(resolveMx).not.toHaveBeenCalled();
  });
});
