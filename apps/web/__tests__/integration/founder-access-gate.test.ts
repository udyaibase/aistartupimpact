import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

/**
 * The founder portal's access gate (14 Dec 2026 probing): a throwaway account opened a founder workspace with no
 * proof of any company. Now nothing in the portal works until the founder proves a company domain by a code sent to
 * a work email on it, or by a DNS record.
 */

const cookieGet = vi.fn();
const jwtVerify = vi.fn();
const db = {
  founderUser: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(() => Promise.resolve({ count: 1 })) },
  founderSession: { findFirst: vi.fn() },
  webUserSession: { findFirst: vi.fn() },
  startup: { findFirst: vi.fn(), findMany: vi.fn(() => Promise.resolve([])) },
  founderTeamMember: { findFirst: vi.fn() },
  startupCofounder: { findFirst: vi.fn() },
  blockedEmailDomain: { findFirst: vi.fn() },
};
const sendDomainCode = vi.fn();
const checkDomainCode = vi.fn();
const verifyDNS = vi.fn();

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => ({ get: (n: string) => cookieGet(n), set: vi.fn(), delete: vi.fn(), has: () => false })),
  headers: vi.fn(() => new Map()),
}));
vi.mock('react', async (orig) => ({ ...(await orig<typeof import('react')>()), cache: <T,>(fn: T) => fn }));
vi.mock('jose', () => ({
  jwtVerify: (...a: unknown[]) => jwtVerify(...a),
  SignJWT: vi.fn(),
}));
vi.mock('@udyaibase/database', () => ({ prisma: db }));
vi.mock('@/lib/unified-auth', () => ({ getUnifiedSession: vi.fn(() => Promise.resolve(null)) }));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn(() => Promise.resolve({ success: true, reset: 0 })),
  getClientIdentifier: vi.fn(() => 'test-ip'),
  rateLimitMessage: () => 'Too many requests.',
  retryAfterHeaders: () => ({}),
  authRateLimit: {}, dnsCheckRateLimit: {}, emailCodeRateLimit: {}, strictRateLimit: {},
}));
vi.mock('@/lib/startups/domain-otp', () => ({
  sendDomainCode: (...a: unknown[]) => sendDomainCode(...a),
  checkDomainCode: (...a: unknown[]) => checkDomainCode(...a),
}));
vi.mock('@udyaibase/utils/src/verification/dns', () => ({ verifyDNS: (...a: unknown[]) => verifyDNS(...a) }));
// No real DNS in tests: every domain here has ordinary mail servers unless a test says otherwise.
vi.mock('node:dns/promises', () => ({ Resolver: class { resolveMx() { return Promise.resolve([{ exchange: 'smtp.google.com', priority: 1 }]); } } }));
vi.mock('@/lib/founder/activity', () => ({ logFounderActivity: vi.fn(() => Promise.resolve()) }));

const FOUNDER = { id: 'f1', email: 'someone@kruat.com', name: 'Test', onboardingCompleted: true, status: 'ACTIVE', deactivatedAt: null, deletedAt: null, sessionsValidAfter: null };

/** Signed in with the founder cookie; `row` is what the database holds for them. */
function signedIn(row: Record<string, unknown>) {
  cookieGet.mockImplementation((n: string) => (n === 'founder-token' ? { value: 't' } : undefined));
  jwtVerify.mockResolvedValue({ payload: { userId: 'f1', email: FOUNDER.email, name: 'Test', onboardingCompleted: true, sid: 's1', iat: 1 } });
  db.founderSession.findFirst.mockResolvedValue({ id: 's1' });
  db.founderUser.findUnique.mockImplementation(() => Promise.resolve({ ...FOUNDER, ...row }));
}

function post(body: unknown) {
  return new NextRequest('http://localhost:3000/api/founder/access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.FOUNDER_JWT_SECRET = 'test-founder-secret';
  db.startup.findFirst.mockResolvedValue(null);
  db.founderTeamMember.findFirst.mockResolvedValue(null);
  db.startupCofounder.findFirst.mockResolvedValue(null);
  db.blockedEmailDomain.findFirst.mockResolvedValue(null);
  db.founderUser.update.mockResolvedValue({ id: 'f1' });
});

describe('founder session: no portal without domain proof', () => {
  it('treats a founder with no proof as not signed in to the portal', async () => {
    signedIn({ accessVerifiedAt: null });
    const { getFounderSession, getFounderSessionAnyAccess } = await import('@/lib/founder-auth');
    expect(await getFounderSession()).toBeNull();
    expect((await getFounderSessionAnyAccess())?.accessProven).toBe(false);
  });

  it('lets a founder with stamped proof in', async () => {
    signedIn({ accessVerifiedAt: new Date() });
    const { getFounderSession } = await import('@/lib/founder-auth');
    expect((await getFounderSession())?.userId).toBe('f1');
  });

  it('lets the owner of a verified startup in and stamps the proof', async () => {
    signedIn({ accessVerifiedAt: null });
    db.startup.findFirst.mockResolvedValue({ verifiedDomain: 'acme.ai' });
    const { getFounderSession } = await import('@/lib/founder-auth');
    expect((await getFounderSession())?.userId).toBe('f1');
    expect(db.founderUser.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ accessMethod: 'STARTUP', accessDomain: 'acme.ai' }) }));
  });

  it('lets an active team member of another founder in', async () => {
    signedIn({ accessVerifiedAt: null });
    db.founderTeamMember.findFirst.mockResolvedValue({ id: 'm1' });
    const { getFounderSession } = await import('@/lib/founder-auth');
    expect(await getFounderSession()).not.toBeNull();
  });
});

describe('founder API guard', () => {
  it('answers 403 with a code for a founder without proof', async () => {
    signedIn({ accessVerifiedAt: null });
    const { founderApi } = await import('@/lib/founder/api-session');
    const guard = await founderApi();
    expect(guard.error?.status).toBe(403);
    expect((await guard.error!.json()).code).toBe('domain_proof_required');
  });

  it('lets the gate itself through with allowUnproven', async () => {
    signedIn({ accessVerifiedAt: null });
    const { founderApi } = await import('@/lib/founder/api-session');
    expect((await founderApi({ allowUnproven: true })).session?.userId).toBe('f1');
  });
});

describe('POST /api/founder/access', () => {
  it.each([
    ['https://www.linkedin.com/company/acme', 'shared platform'],
    ['https://acme.vercel.app', 'shared platform'],
    ['gmail.com', 'email provider'],
    ['javascript:alert(1)', 'web address'],
    ['http://169.254.169.254/latest', 'web address'],
    ['', 'website'],
  ])('refuses %s as a company website', async (website, hint) => {
    signedIn({ accessVerifiedAt: null, accessDomain: null });
    const { POST } = await import('@/app/api/founder/access/route');
    const res = await POST(post({ step: 'start', website }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain(hint);
    expect(db.founderUser.update).not.toHaveBeenCalled();
  });

  it('refuses a domain staff have blocked', async () => {
    signedIn({ accessVerifiedAt: null, accessDomain: null });
    db.blockedEmailDomain.findFirst.mockResolvedValue({ domain: 'badco.in' });
    const { POST } = await import('@/app/api/founder/access/route');
    expect((await POST(post({ step: 'start', website: 'https://badco.in' }))).status).toBe(400);
  });

  it('accepts a company domain and returns the DNS record for it', async () => {
    signedIn({ accessVerifiedAt: null, accessDomain: null });
    const { POST } = await import('@/app/api/founder/access/route');
    const res = await POST(post({ step: 'start', website: 'www.acme.ai/about' }));
    const body = await res.json();
    expect(body).toMatchObject({ success: true, domain: 'acme.ai' });
    expect(body.dnsRecord.value).toMatch(/^udyaibase-verify=ub_[0-9a-f]{32}$/);
    expect(db.founderUser.update).toHaveBeenCalledWith(expect.objectContaining({ data: { accessDomain: 'acme.ai' } }));
  });

  it.each(['someone@kruat.com', 'ceo@gmail.com', 'ceo@other.ai', 'ceo@acme.ai\r\nBcc: x@evil.com', 'not-an-email'])(
    'sends no code to %s when the domain is acme.ai', async (email) => {
      signedIn({ accessVerifiedAt: null, accessDomain: 'acme.ai' });
      const { POST } = await import('@/app/api/founder/access/route');
      const res = await POST(post({ step: 'send', email }));
      expect(res.status).toBe(400);
      expect(sendDomainCode).not.toHaveBeenCalled();
    });

  it('sends the code to a work email on the domain', async () => {
    signedIn({ accessVerifiedAt: null, accessDomain: 'acme.ai' });
    sendDomainCode.mockResolvedValue({ ok: true, cooldown: 60 });
    const { POST } = await import('@/app/api/founder/access/route');
    expect((await (await POST(post({ step: 'send', email: 'CEO@acme.ai' }))).json()).success).toBe(true);
    expect(sendDomainCode).toHaveBeenCalledWith(expect.objectContaining({ email: 'ceo@acme.ai', purpose: 'founder_access' }));
  });

  it('never accepts a code for an address off the current domain', async () => {
    signedIn({ accessVerifiedAt: null, accessDomain: 'acme.ai' });
    checkDomainCode.mockResolvedValue({ ok: true });
    const { POST } = await import('@/app/api/founder/access/route');
    expect((await POST(post({ step: 'verify', email: 'me@other.ai', code: '123456' }))).status).toBe(400);
    expect(checkDomainCode).not.toHaveBeenCalled();
    expect(db.founderUser.update).not.toHaveBeenCalled();
  });

  it('opens nothing on a wrong code', async () => {
    signedIn({ accessVerifiedAt: null, accessDomain: 'acme.ai' });
    checkDomainCode.mockResolvedValue({ ok: false, status: 400, error: 'Invalid code. 2 attempts remaining.' });
    const { POST } = await import('@/app/api/founder/access/route');
    expect((await POST(post({ step: 'verify', email: 'ceo@acme.ai', code: '000000' }))).status).toBe(400);
    expect(db.founderUser.update).not.toHaveBeenCalled();
  });

  it('stamps the proof on the right code', async () => {
    signedIn({ accessVerifiedAt: null, accessDomain: 'acme.ai' });
    checkDomainCode.mockResolvedValue({ ok: true });
    const { POST } = await import('@/app/api/founder/access/route');
    const body = await (await POST(post({ step: 'verify', email: 'ceo@acme.ai', code: '123456' }))).json();
    expect(body).toMatchObject({ success: true, proven: true });
    expect(db.founderUser.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ accessMethod: 'EMAIL', accessDomain: 'acme.ai', companyEmail: 'ceo@acme.ai', companyEmailVerified: true }),
    }));
  });

  it('DNS: opens only when the record is on the domain', async () => {
    signedIn({ accessVerifiedAt: null, accessDomain: 'acme.ai' });
    const { POST } = await import('@/app/api/founder/access/route');
    verifyDNS.mockResolvedValue({ verified: false, error: 'not yet' });
    expect((await POST(post({ step: 'dns' }))).status).toBe(400);
    expect(db.founderUser.update).not.toHaveBeenCalled();
    verifyDNS.mockResolvedValue({ verified: true });
    expect((await (await POST(post({ step: 'dns' }))).json()).proven).toBe(true);
    expect(verifyDNS).toHaveBeenLastCalledWith('acme.ai', expect.stringMatching(/^ub_[0-9a-f]{32}$/));
    expect(db.founderUser.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ accessMethod: 'DNS' }) }));
  });

  it('asks for the website before any code or DNS check', async () => {
    signedIn({ accessVerifiedAt: null, accessDomain: null });
    const { POST } = await import('@/app/api/founder/access/route');
    expect((await POST(post({ step: 'send', email: 'ceo@acme.ai' }))).status).toBe(400);
    expect((await POST(post({ step: 'dns' }))).status).toBe(400);
    expect(sendDomainCode).not.toHaveBeenCalled();
    expect(verifyDNS).not.toHaveBeenCalled();
  });
});

describe('throwaway and blocked email domains', () => {
  it('knows the domain used in the probing, and leaves real providers alone', async () => {
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    expect(await isBlockedEmail('vogab77057@kruat.com')).toBe(true);
    expect(await isBlockedEmail('a@mailinator.com')).toBe(true);
    expect(await isBlockedEmail('a@gmail.com')).toBe(false);
    expect(await isBlockedEmail('ceo@acme.ai')).toBe(false);
  });

  it('blocks a domain staff added, and its subdomains', async () => {
    db.blockedEmailDomain.findFirst.mockImplementation(({ where }: any) => Promise.resolve(where.domain.in.includes('badco.in') ? { domain: 'badco.in' } : null));
    const { isBlockedEmail } = await import('@/lib/security/email-domains');
    expect(await isBlockedEmail('x@badco.in')).toBe(true);
    expect(await isBlockedEmail('x@mail.badco.in')).toBe(true);
    expect(await isBlockedEmail('x@goodco.in')).toBe(false);
  });
});
