import { NextRequest, NextResponse } from 'next/server';
import { watchForProbe } from '@/lib/security/probe-watch';
import { prisma } from '@udyaibase/database';
import { verifyDNS } from '@udyaibase/utils/src/verification/dns';
import { founderApi, tooMany } from '@/lib/founder/api-session';
import { authRateLimit, dnsCheckRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { checkDomainCode, sendDomainCode } from '@/lib/startups/domain-otp';
import { logFounderActivity } from '@/lib/founder/activity';
import { founderAlreadyOwnsEmail } from '@/lib/startups/contact-email';
import { ACCESS_CODE_PURPOSE, accessDnsToken, accessDomainFor, grantFounderAccess, workEmailProblem } from '@/lib/founder/access-gate';
import { emailMatchesDomain } from '@/lib/jobs/trust';

export const dynamic = 'force-dynamic';

const err = (error: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ success: false, error, ...extra }, { status });

async function gateState(founderId: string) {
  return prisma.founderUser.findUnique({ where: { id: founderId }, select: { accessVerifiedAt: true, accessDomain: true } });
}

/** Where the founder is at the gate: proven or not, and the domain and DNS record they are working with. */
export async function GET() {
  const guard = await founderApi({ allowUnproven: true });
  if (guard.error) return guard.error;
  const { session } = guard;
  const me = await gateState(session.userId);
  const domain = me?.accessDomain ?? null;
  return NextResponse.json({
    success: true,
    proven: !!session.accessProven,
    domain,
    dnsRecord: domain && !session.accessProven ? { name: '@', type: 'TXT', value: `udyaibase-verify=${accessDnsToken(session.userId, domain)}` } : null,
  });
}

/**
 * The access gate's steps. Body:
 * - { step: 'start', website }      → sets the company domain to prove
 * - { step: 'send', email }         → emails a 6-digit code to a work email on that domain
 * - { step: 'verify', email, code } → checks the code; on success the portal opens
 * - { step: 'dns' }                 → checks the DNS TXT record instead; on success the portal opens
 */
export async function POST(request: NextRequest) {
  const guard = await founderApi({ allowUnproven: true });
  if (guard.error) return guard.error;
  const { session } = guard;
  const limited = await tooMany(authRateLimit, `founder-access:${getClientIdentifier(request)}`);
  if (limited) return limited;
  if (session.accessProven) return NextResponse.json({ success: true, proven: true, redirect: '/founder/dashboard' });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const step = String(body.step ?? '');

  if (step === 'start') {
    watchForProbe({ who: session.email, where: 'the founder access screen (company website)', texts: [typeof body.website === 'string' ? body.website : null] });
    const checked = await accessDomainFor(body.website);
    if (!checked.ok) return err(checked.error, 400, { field: 'website' });
    await prisma.founderUser.update({ where: { id: session.userId }, data: { accessDomain: checked.domain }, select: { id: true } });
    // Signed in with a work email on this very domain, already confirmed (by the sign-up code, or by Google): that
    // is the proof the next step would ask for, so the portal opens without a second code to the same mailbox.
    if (emailMatchesDomain(session.email, checked.domain) && !(await workEmailProblem(session.email, checked.domain)) && (await founderAlreadyOwnsEmail(session.userId, session.email))) {
      await grantFounderAccess(session.userId, checked.domain, { method: 'EMAIL', email: session.email.toLowerCase() });
      await logFounderActivity(session.userId, 'access_verified', { request, metadata: { domain: checked.domain, method: 'email', via: 'sign-in email' } });
      return NextResponse.json({ success: true, proven: true, redirect: '/founder/dashboard' });
    }
    return NextResponse.json({
      success: true,
      domain: checked.domain,
      // Offer their sign-in address when it is already on the domain.
      emailHint: emailMatchesDomain(session.email, checked.domain) ? session.email : null,
      dnsRecord: { name: '@', type: 'TXT', value: `udyaibase-verify=${accessDnsToken(session.userId, checked.domain)}` },
    });
  }

  const domain = (await gateState(session.userId))?.accessDomain;
  if (!domain) return err('Enter your company’s website first.', 400, { field: 'website' });

  if (step === 'send' || step === 'verify') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const problem = await workEmailProblem(email, domain);
    if (problem) return err(problem, 400, { field: 'email' });

    if (step === 'send') {
      const sent = await sendDomainCode({
        email, purpose: ACCESS_CODE_PURPOSE, startupName: domain, requester: session.email, account: `founder:${session.userId}`,
        copy: {
          subject: 'Your code to open the Udyaibase founder portal',
          heading: `Confirm you work at ${domain}`,
          intro: `Someone signed in to Udyaibase as ${session.email} asked to open a founder workspace for ${domain}. Enter this code to confirm this is your work email:`,
        },
      });
      if (!sent.ok) return err(sent.error, sent.status, sent.retryAfter ? { retryAfter: sent.retryAfter } : {});
      return NextResponse.json({ success: true, cooldown: sent.cooldown ?? 60 });
    }

    const code = String(body.code ?? '').replace(/\D/g, '');
    if (code.length !== 6) return err('Enter the 6-digit code from the email.', 400, { field: 'code' });
    const r = await checkDomainCode({ email, purpose: ACCESS_CODE_PURPOSE, code });
    if (!r.ok) return err(r.error, r.status, { field: 'code' });
    await grantFounderAccess(session.userId, domain, { method: 'EMAIL', email });
    await logFounderActivity(session.userId, 'access_verified', { request, metadata: { domain, method: 'email' } });
    return NextResponse.json({ success: true, proven: true, redirect: '/founder/dashboard' });
  }

  if (step === 'dns') {
    const dnsLimited = await tooMany(dnsCheckRateLimit, `dns:${session.userId}`);
    if (dnsLimited) return dnsLimited;
    const result = await verifyDNS(domain, accessDnsToken(session.userId, domain));
    if (!result.verified) return err(result.error || 'The DNS record was not found yet.', result.lookupFailed ? 503 : 400, { field: 'dns' });
    await grantFounderAccess(session.userId, domain, { method: 'DNS' });
    await logFounderActivity(session.userId, 'access_verified', { request, metadata: { domain, method: 'dns' } });
    return NextResponse.json({ success: true, proven: true, redirect: '/founder/dashboard' });
  }

  return err('Unknown step.');
}
