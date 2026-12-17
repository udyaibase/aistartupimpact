import { prisma } from '@udyaibase/database';
import { normalizeEmail } from '@/lib/startups/contact-email';
import { emailMatchesDomain } from '@/lib/jobs/trust';

/**
 * A co-founder who was invited by a startup's owner should not have to start from zero. The open invite for
 * their email tells us which startup they belong to, so the portal can skip what it already knows:
 * the company gate (when their confirmed email is on that startup's verified domain) and the startup name
 * on the welcome screen. It never widens access: the email-on-the-domain rule is the gate's own rule.
 */
export type CofounderInvite = { startupName: string; domain: string | null };

export async function openCofounderInvite(email: string, now: Date = new Date()): Promise<CofounderInvite | null> {
  const link = await prisma.startupCofounder.findFirst({
    where: { toEmail: normalizeEmail(email), status: 'PENDING', expiresAt: { gt: now }, Startup: { deletedAt: null } },
    orderBy: { createdAt: 'desc' },
    select: { invitedById: true, Startup: { select: { name: true, ownerId: true, isVerified: true, verifiedDomain: true } } },
  });
  // Same rule as the invite page: only an invite sent by the startup's current owner counts.
  if (!link || link.Startup.ownerId !== link.invitedById) return null;
  return { startupName: link.Startup.name, domain: link.Startup.isVerified ? (link.Startup.verifiedDomain ?? null) : null };
}

/** The domain the gate can open on by itself: the invite's verified startup domain, when the email is on it. */
export function inviteGateDomain(invite: CofounderInvite | null, email: string): string | null {
  return invite?.domain && emailMatchesDomain(email, invite.domain) ? invite.domain : null;
}
