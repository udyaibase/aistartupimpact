'use server';

import { neon } from '@neondatabase/serverless';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { eraseFounderRecords, findUnusedMedia, prisma } from '@udyaibase/database';
import { mediaVariantKeys, ownMediaKey } from '@udyaibase/utils';
import { requireActionAuth, twoFactorBlock } from '@/lib/api-auth';
import { sectionRoles } from '@/lib/section-access';
import { logAuditEvent, logPersonalDataView } from '@/lib/audit-log';
import { r2, R2_BUCKET } from '@/lib/media';
import { refreshPublic } from '@/lib/refresh-public';
import { publicError } from '@/lib/public-error';
import { setFounderPageHidden } from '@/lib/founder-page';

const sql = neon(process.env.DATABASE_URL!);

export async function getFounderByIdAction(founderId: string) {
  // A founder's profile holds personal details: only the roles that can open the Founders section may read it.
  const { error: authError } = await requireActionAuth(sectionRoles('/founders'));
  if (authError) return { success: false, error: authError };
  logPersonalDataView('Founder profile', founderId);
  try {
    // Get founder details
    const founders = await sql`
      SELECT 
        id,
        name,
        email,
        company,
        "companyDomain",
        role,
        phone,
        linkedin,
        twitter,
        website,
        "authProvider",
        "googleId",
        "emailVerified",
        status,
        "deactivatedAt"::text AS "deactivatedAt",
        handle, "profileHiddenAt"::text AS "profileHiddenAt", "profileHiddenReason",
        "accessVerifiedAt"::text AS "accessVerifiedAt", "accessMethod", "accessDomain",
        "onboardingCompleted",
        "onboardingStep",
        avatar,
        bio,
        "createdAt"::text AS "createdAt",
        "lastLoginAt"::text AS "lastLoginAt",
        "updatedAt"::text AS "updatedAt"
      FROM "FounderUser"
      WHERE id = ${founderId}
      LIMIT 1
    `;

    if (founders.length === 0) {
      return { success: false, error: 'Founder not found' };
    }

    const founder = founders[0];

    // Get founder's startups
    const startups = await sql`
      SELECT 
        id,
        name,
        slug,
        tagline,
        description,
        "logoUrl",
        "websiteUrl",
        "linkedinUrl",
        "twitterUrl",
        "foundedYear",
        "headquartersCity",
        stage,
        "employeeCount",
        category,
        "businessType",
        "foundersData",
        "claimStatus" AS status,
        "isApproved",
        "reviewStatus",
        "createdAt"::text AS "createdAt"
      FROM "Startup"
      WHERE "ownerId" = ${founderId} AND "deletedAt" IS NULL
      ORDER BY "createdAt" DESC
    `;

    // Fetch FAQs and Funding Rounds for each startup
    if (startups && startups.length > 0) {
      for (const startup of startups) {
        let faqs: any[] = [];
        try {
          faqs = await sql`
            SELECT id, question, answer, "order"
            FROM "StartupFAQ"
            WHERE "startupId" = ${startup.id}
            ORDER BY "order" ASC
          `;
        } catch (faqError) {
          console.error(`Error fetching FAQs for startup ${startup.id}:`, faqError);
        }

        let fundingRounds: any[] = [];
        try {
          fundingRounds = await sql`
            SELECT id, "roundType", "amountUsd", "amountInr", "announcedAt"::text AS "announcedAt", "leadInvestors", "allInvestors"
            FROM "FundingRound"
            WHERE "startupId" = ${startup.id}
            ORDER BY "announcedAt" DESC
          `;
        } catch (fundingError) {
          console.error(`Error fetching FundingRounds for startup ${startup.id}:`, fundingError);
        }

        startup.faqs = faqs || [];
        startup.fundingRounds = fundingRounds || [];
      }
    }

    // Get founder's tools
    const tools = await sql`
      SELECT 
        id,
        name,
        slug,
        tagline,
        status,
        "createdAt"::text AS "createdAt"
      FROM "AiTool"
      WHERE "ownerId" = ${founderId}
      ORDER BY "createdAt" DESC
    `;

    const result = {
      ...founder,
      startups: startups || [],
      tools: tools || [],
    };

    return { success: true, data: result };
  } catch (error: any) {
    console.error('Get founder by ID error:', error);
    return { success: false, error: publicError(error) };
  }
}

export async function deleteFounderAction(founderId: string) {
  try {
    const session: any = await getServerSession(authOptions);

    if (!session?.user || session.user.role !== 'SUPER_ADMIN') {
      return { success: false, error: 'Only Super Admins can delete founders' };
    }
    if (twoFactorBlock(session)) return { success: false, error: 'Complete two-factor verification first' };

    const founder = await prisma.founderUser.findUnique({ where: { id: founderId }, select: { name: true } });
    const erased = await eraseFounderRecords(founderId);
    if (!erased) return { success: false, error: 'Founder not found' };

    await prisma.founderActivityLog.create({ data: { founderId, action: 'account_deleted', metadata: { by: 'admin' } } })
      .catch(() => { /* the audit entry below still records it */ });
    await logAuditEvent({ action: 'DELETE', resourceType: 'USER', resourceId: founderId, resourceName: founder?.name ?? 'Founder' });

    // Files last, and never failing the delete: the records are already gone.
    const own = erased.mediaUrls.filter((u) => ownMediaKey(u));
    for (const url of await findUnusedMedia(own).catch(() => [] as string[])) {
      const key = ownMediaKey(url)!;
      try {
        for (const k of mediaVariantKeys(key)) await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: k }));
        await prisma.mediaAsset.deleteMany({ where: { key } });
      } catch (err) {
        console.error('[media] could not delete', key, err instanceof Error ? err.message : 'unknown error');
      }
    }

    await refreshPublic(['startups', 'tools', 'home']);
    return { success: true };
  } catch (error: any) {
    console.error('Delete founder error:', error instanceof Error ? error.message : 'unknown error');
    return { success: false, error: 'Failed to delete founder' };
  }
}

/** Take a founder's public page down, or put it back. The founder is told in their portal. */
export async function setFounderPageHiddenAction(founderId: string, hide: boolean, reason?: string) {
  const { error: authError } = await requireActionAuth(['SUPER_ADMIN', 'EDITOR_IN_CHIEF']);
  if (authError) return { success: false, error: authError };
  try {
    const handle = await setFounderPageHidden(founderId, hide, reason);
    if (handle === null) return { success: false, error: 'That founder no longer exists.' };
    await logAuditEvent({ action: 'UPDATE', resourceType: 'FOUNDER', resourceId: founderId, after: { publicPage: hide ? 'taken down' : 'restored' } });
    return { success: true };
  } catch (error: any) {
    console.error('Founder page visibility error:', error);
    return { success: false, error: publicError(error) || 'Couldn’t change the page.' };
  }
}

/**
 * Open or close the founder portal for one founder by hand. The portal normally opens only after the founder proves
 * a company domain (a code to a work email on it, or a DNS record); this is for a real founder who can do neither,
 * after our team has checked the company another way. Closing it puts them back at the proof screen.
 */
export async function setFounderAccessAction(founderId: string, grant: boolean) {
  const { error: authError } = await requireActionAuth(['SUPER_ADMIN', 'EDITOR_IN_CHIEF']);
  if (authError) return { success: false, error: authError };
  try {
    const rows = grant
      ? await sql`UPDATE "FounderUser" SET "accessVerifiedAt" = NOW(), "accessMethod" = 'ADMIN', "updatedAt" = NOW()
                  WHERE id = ${founderId} AND "accessVerifiedAt" IS NULL RETURNING id`
      : await sql`UPDATE "FounderUser" SET "accessVerifiedAt" = NULL, "accessMethod" = NULL, "updatedAt" = NOW()
                  WHERE id = ${founderId} AND "accessVerifiedAt" IS NOT NULL RETURNING id`;
    if (rows.length === 0) return { success: false, error: grant ? 'This founder already has portal access.' : 'This founder has no stamped access to remove.' };
    await logAuditEvent({ action: 'UPDATE', resourceType: 'FOUNDER', resourceId: founderId, after: { portalAccess: grant ? 'approved by hand' : 'removed' } });
    return { success: true };
  } catch (error: any) {
    console.error('Founder access error:', error);
    return { success: false, error: publicError(error) || 'Couldn’t change portal access.' };
  }
}

const FOUNDER_STATUSES = ['ACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION'];

export async function updateFounderStatusAction(founderId: string, newStatus: string) {
  try {
    const session: any = await getServerSession(authOptions);
    
    if (!session?.user || session.user.role !== 'SUPER_ADMIN') {
      return { success: false, error: 'Only Super Admins can update founder status' };
    }
    if (!FOUNDER_STATUSES.includes(newStatus)) return { success: false, error: 'Unknown status' };

    await sql`
      UPDATE "FounderUser"
      SET status = ${newStatus}, "updatedAt" = NOW()
      WHERE id = ${founderId}
    `;
    await logAuditEvent({ action: 'UPDATE', resourceType: 'FOUNDER', resourceId: founderId, after: { status: newStatus } });

    return { success: true };
  } catch (error: any) {
    console.error('Update founder status error:', error);
    return { success: false, error: publicError(error) || 'Failed to update status' };
  }
}
