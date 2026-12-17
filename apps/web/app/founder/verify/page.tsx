import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { prisma } from '@udyaibase/database';
import { getFounderSessionAnyAccess } from '@/lib/founder-auth';
import { accessDnsToken, accessDomainFor, grantFounderAccess, workEmailProblem } from '@/lib/founder/access-gate';
import { inviteGateDomain, openCofounderInvite } from '@/lib/founder/cofounder-invite';
import { founderAlreadyOwnsEmail } from '@/lib/startups/contact-email';
import { logFounderActivity } from '@/lib/founder/activity';
import { safeReturnPath } from '@/lib/safe-return';
import { emailMatchesDomain } from '@/lib/jobs/trust';
import AccessGateClient from './AccessGateClient';

export const metadata = { title: 'Verify your company' };

/**
 * The founder portal's access gate: the only portal screen a founder sees until they prove a company domain.
 * Per-request, like every portal page (the CSP nonce changes on each request).
 */
export default async function FounderVerifyPage(props: { searchParams: Promise<{ returnTo?: string }> }) {
  await connection();
  // Where they were going before the gate stopped them: a founder-portal address only, never another site.
  const wanted = safeReturnPath((await props.searchParams).returnTo, '');
  const returnTo = wanted.startsWith('/founder/') && !wanted.startsWith('/founder/verify') ? wanted : '/founder/dashboard';
  const session = await getFounderSessionAnyAccess();
  if (!session) redirect('/auth/login?returnTo=/founder/verify');
  if (session.accessProven) redirect(returnTo);

  // An invited co-founder whose confirmed sign-in email is on the startup's verified domain has already met the
  // gate's rule (a working email on the company domain), so they are not asked to type the website and prove it again.
  const inviteDomain = inviteGateDomain(await openCofounderInvite(session.email).catch(() => null), session.email);
  if (inviteDomain) {
    const checked = await accessDomainFor(inviteDomain);
    if (checked.ok && !(await workEmailProblem(session.email, checked.domain)) && (await founderAlreadyOwnsEmail(session.userId, session.email))) {
      await grantFounderAccess(session.userId, checked.domain, { method: 'EMAIL', email: session.email });
      await logFounderActivity(session.userId, 'access_verified', { metadata: { domain: checked.domain, method: 'email', via: 'co-founder invite' } }).catch(() => {});
      redirect(returnTo);
    }
  }

  const me = await prisma.founderUser.findUnique({ where: { id: session.userId }, select: { accessDomain: true } });
  const domain = me?.accessDomain ?? null;
  return (
    <AccessGateClient
      signedInAs={session.email}
      returnTo={returnTo}
      initialDomain={domain}
      initialDnsValue={domain ? `udyaibase-verify=${accessDnsToken(session.userId, domain)}` : null}
      initialEmailHint={domain && emailMatchesDomain(session.email, domain) ? session.email : null}
    />
  );
}
