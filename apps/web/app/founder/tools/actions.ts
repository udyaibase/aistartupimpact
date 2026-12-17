'use server';

import { checkLocation } from '@/lib/locations';
import { requireFounderAuth } from '@/lib/founder-auth';
import { sendAdminReviewAlert, sendSubmissionReceivedEmail } from '@/lib/founder-email';
import { prisma, saveListingEdit } from '@udyaibase/database';
import { revalidatePath } from 'next/cache';
import { validateInput } from '@/lib/validation';
import { toolSubmissionSchema, overFormLimit, ownLogoProblem, TOOL_TAGLINE_MAX, TOOL_DESCRIPTION_MAX } from '@/lib/founder/listing-validation';
import { listingFieldLabel } from '@udyaibase/utils';
import { listingAccess } from '@/lib/founder/listing-access';
import { refreshPublicListing } from '@/lib/founder/refresh-listing';
import { logFounderActivity } from '@/lib/founder/activity';
import { founderAtToolLimit, TOOL_LIMIT_MESSAGE } from '@/lib/founder/limits';
import { toolRequiredError, toolEditError, founderMustHaveError, withHttps } from '@udyaibase/utils/tool-required';
import { after } from 'next/server';
import { runToolAiCheck } from '@/lib/startups/ai-check';

/** Run something once the response has gone out. Outside a request (scripts, tests) there is no "after", so run it now. */
function later(work: () => Promise<unknown>) {
  try { after(work); } catch { void work().catch(() => {}); }
}

interface ToolSubmission {
  name: string;
  tagline: string;
  description: string;
  websiteUrl: string;
  affiliateUrl?: string;
  categoryId: string;
  pricingModel: string;
  pricingUrl?: string;
  startingPrice?: number;
  freeTrialDays?: number;
  demoVideoUrl?: string;
  hasApi: boolean;
  hasMobileApp: boolean;
  launchYear: number;
  founderNames?: string[];
  headquartersCountry?: string;
  headquartersCity?: string;
  features: string[];
  useCases: string[];
  logoUrl?: string;
  screenshotUrls: string[];
  faqs?: Array<{ question: string; answer: string; order: number }>;
  tagIds?: string[];
  pros?: string[];
  cons?: string[];
  twitterUrl?: string;
  linkedinUrl?: string;
  socialLinks?: Array<{ platform: string; url: string }>;
}

export async function submitToolAction(data: ToolSubmission) {
  try {
    const session = await requireFounderAuth();
    if (await founderAtToolLimit(session.userId)) return { success: false, error: TOOL_LIMIT_MESSAGE };
    const checked = validateInput(toolSubmissionSchema, data);
    if (!checked.success) return { success: false, error: checked.error };
    data = checked.data as unknown as ToolSubmission;
    if (data.linkedinUrl) data.linkedinUrl = withHttps(data.linkedinUrl); // typed without https:// is completed
    // A listing needs its logo, description, LinkedIn page, features, use cases, launch year and country.
    const incomplete = toolRequiredError(data);
    if (incomplete) return { success: false, error: incomplete };
    // Headquarters city and country only from the standard lists.
    if (data.headquartersCity || data.headquartersCountry) {
      const loc = await checkLocation({ city: data.headquartersCity ?? '', country: data.headquartersCountry ?? '' });
      if (!loc.ok) return { success: false, error: loc.error };
      data = { ...data, headquartersCity: loc.city ?? undefined, headquartersCountry: loc.country ?? undefined };
    }
    // Say so, rather than quietly cutting the text off.
    const limitProblem = overFormLimit('Tagline', data.tagline, TOOL_TAGLINE_MAX) ?? overFormLimit('Description', data.description, TOOL_DESCRIPTION_MAX) ?? ownLogoProblem(data.logoUrl);
    if (limitProblem) return { success: false, error: limitProblem };

    // Generate slug from name
    const slug = data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    // Check if tool with same name already exists for this founder
    const existingByName = await prisma.$queryRaw<any[]>`
      SELECT id FROM "AiTool"
      WHERE LOWER(name) = LOWER(${data.name})
        AND "ownerId" = ${session.userId}
        AND "deletedAt" IS NULL
      LIMIT 1
    `;

    if (existingByName.length > 0) {
      return {
        success: false,
        error: 'You have already submitted a tool with this name. View it in your dashboard.',
      };
    }

    // Check if slug already exists globally
    const existing = await prisma.$queryRaw<any[]>`
      SELECT id FROM "AiTool" WHERE slug = ${slug} AND "deletedAt" IS NULL LIMIT 1
    `;

    if (existing.length > 0) {
      return {
        success: false,
        error: 'A tool with this name already exists on the platform',
      };
    }

    // Get category ID from submission or use first available
    let categoryId = data.categoryId;
    
    if (!categoryId) {
      const categories = await prisma.$queryRaw<any[]>`
        SELECT id FROM "ToolCategory" LIMIT 1
      `;
      
      if (categories.length === 0) {
        // Create a default category if none exists
        const newCategories = await prisma.$queryRaw<any[]>`
          INSERT INTO "ToolCategory" (id, name, slug, description, "createdAt")
          VALUES (gen_random_uuid(), 'General', 'general', 'General AI tools', NOW())
          RETURNING id
        `;
        categoryId = newCategories[0].id;
      } else {
        categoryId = categories[0].id;
      }
    }

    // Convert starting price to paise (cents)
    const startingPricePaise = data.startingPrice 
      ? Math.round(data.startingPrice * 100) 
      : null;

    const socialLinksJson = data.socialLinks && data.socialLinks.length > 0
      ? JSON.stringify(data.socialLinks)
      : null;

    // Create tool using raw SQL to avoid date validation issues
    const tools = await prisma.$queryRaw<any[]>`
      INSERT INTO "AiTool" (
        id, name, slug, tagline, description, "websiteUrl", "affiliateUrl",
        "pricingModel", "pricingUrl", "startingPrice", "freeTrialDays", "demoVideoUrl", "hasApi", "hasMobileApp",
        "launchYear", "founderNames", "headquartersCountry", "headquartersCity", "logoUrl", "screenshotUrls",
        "twitterUrl", "linkedinUrl", "socialLinks",
        "categoryId", "ownerId", "claimStatus", status, "submittedBy", "createdAt", "updatedAt"
      ) VALUES (
        gen_random_uuid(), ${data.name}, ${slug}, ${data.tagline}, ${data.description},
        ${data.websiteUrl}, ${data.affiliateUrl || null},
        ${data.pricingModel}, ${data.pricingUrl || null}, ${startingPricePaise},
        ${data.freeTrialDays || null},
        ${data.demoVideoUrl || null},
        ${data.hasApi}, ${data.hasMobileApp}, ${data.launchYear},
        ${data.founderNames || []}::text[], ${data.headquartersCountry || null}, ${data.headquartersCity || null},
        ${data.logoUrl || null}, ${data.screenshotUrls}::text[],
        ${data.twitterUrl || null}, ${data.linkedinUrl || null}, ${socialLinksJson}::jsonb,
        ${categoryId}, ${session.userId}, 'PENDING', 'PENDING', ${session.userId},
        NOW(), NOW()
      )
      RETURNING id
    `;

    const toolId = tools[0].id;

    // Create features as ToolUseCase entries (zero-padded index for ORDER BY id)
    if (data.features.length > 0) {
      await prisma.toolUseCase.createMany({
        data: data.features.map((text, index) => ({
          id: `${String(index).padStart(4, '0')}_${crypto.randomUUID()}`,
          toolId: toolId,
          text,
          type: 'feature',
        })),
      });
    }

    // Create use cases
    if (data.useCases.length > 0) {
      await prisma.toolUseCase.createMany({
        data: data.useCases.map((text, index) => ({
          id: `${String(index).padStart(4, '0')}_${crypto.randomUUID()}`,
          toolId: toolId,
          text,
          type: 'use_case',
        })),
      });
    }

    // Create FAQs if provided
    if (data.faqs && data.faqs.length > 0) {
      for (const faq of data.faqs) {
        await prisma.$queryRaw`
          INSERT INTO "ToolFAQ" (id, "toolId", question, answer, "order", "createdAt", "updatedAt")
          VALUES (gen_random_uuid()::text, ${toolId}, ${faq.question}, ${faq.answer}, ${faq.order}, NOW(), NOW())
        `;
      }
    }

    // Create tag mappings if provided (max 30)
    if (data.tagIds && data.tagIds.length > 0) {
      const cappedTagIds = data.tagIds.slice(0, 30);
      for (const tagId of cappedTagIds) {
        await prisma.$queryRaw`
          INSERT INTO "ToolSystemTagMapping" (id, "toolId", "tagId", "addedBy", "createdAt")
          VALUES (gen_random_uuid(), ${toolId}, ${tagId}, 'founder', NOW())
          ON CONFLICT ("toolId", "tagId") DO NOTHING
        `;
      }
      // Increment tag counts
      await prisma.$queryRaw`
        UPDATE "ToolSystemTag"
        SET "tagCount" = "tagCount" + 1, "updatedAt" = NOW()
        WHERE id = ANY(${cappedTagIds}::text[])
      `;
    }

    // Create pros
    if (data.pros && data.pros.length > 0) {
      for (const text of data.pros) {
        if (text.trim()) {
          await prisma.$queryRaw`INSERT INTO "ToolPro" (id, "toolId", text) VALUES (gen_random_uuid(), ${toolId}, ${text.trim()})`;
        }
      }
    }

    // Create cons
    if (data.cons && data.cons.length > 0) {
      for (const text of data.cons) {
        if (text.trim()) {
          await prisma.$queryRaw`INSERT INTO "ToolCon" (id, "toolId", text) VALUES (gen_random_uuid(), ${toolId}, ${text.trim()})`;
        }
      }
    }

    // Confirm to the founder and alert the review team (fire-and-forget)
    const founderInfo = await prisma.$queryRaw<any[]>`
      SELECT email, name FROM "FounderUser" WHERE id = ${session.userId} LIMIT 1
    `;
    if (founderInfo.length > 0) {
      sendSubmissionReceivedEmail(founderInfo[0].email, founderInfo[0].name, 'tool', data.name)
        .catch(err => console.error('Submission email error:', err));
      sendAdminReviewAlert({ entityType: 'tool', entityName: data.name, founderEmail: founderInfo[0].email, reason: 'new' });
    }

    await logFounderActivity(session.userId, 'tool_submitted', { metadata: { name: data.name } });
    // The automatic first look for the reviewer, once the founder has their answer.
    await prisma.aiTool.update({ where: { id: toolId }, data: { reviewStatus: 'IN_REVIEW', submittedForReviewAt: new Date() }, select: { id: true } });
    later(() => runToolAiCheck(toolId));
    revalidatePath('/founder/tools');
    revalidatePath('/founder/dashboard');

    return { success: true };
  } catch (error: any) {
    console.error('Tool submission error:', error);
    return {
      success: false,
      error: error.message || 'Failed to submit tool',
    };
  }
}

export async function updateToolAction(id: string, data: ToolSubmission) {
  try {
    const session = await requireFounderAuth();
    const checked = validateInput(toolSubmissionSchema, data);
    if (!checked.success) return { success: false, error: checked.error };
    data = checked.data as unknown as ToolSubmission;
    if (data.linkedinUrl) data.linkedinUrl = withHttps(data.linkedinUrl); // typed without https:// is completed
    // Headquarters city and country only from the standard lists.
    if (data.headquartersCity || data.headquartersCountry) {
      const loc = await checkLocation({ city: data.headquartersCity ?? '', country: data.headquartersCountry ?? '' });
      if (!loc.ok) return { success: false, error: loc.error };
      data = { ...data, headquartersCity: loc.city ?? undefined, headquartersCountry: loc.country ?? undefined };
    }

    // Owner, or a teammate who can edit. Viewers and strangers can't, whatever the screen shows.
    const access = await listingAccess(session, 'tool', id);
    if (!access?.canEdit) {
      return { success: false, error: 'Tool not found or you do not have permission to edit it' };
    }

    // The form's limits apply to what the founder changes; longer text already on the listing may stay.
    const stored = await prisma.aiTool.findUnique({
      where: { id },
      select: { tagline: true, description: true, logoUrl: true, linkedinUrl: true, launchYear: true, headquartersCountry: true },
    });
    // A tool listed before these details became required can still be edited; a detail it already has can't be removed.
    const lines = await prisma.$queryRaw<Array<{ type: string; text: string }>>`SELECT type, text FROM "ToolUseCase" WHERE "toolId" = ${id}`;
    const incomplete = toolEditError(data, {
      ...stored,
      features: lines.filter((l) => l.type === 'feature').map((l) => l.text),
      useCases: lines.filter((l) => l.type === 'use_case').map((l) => l.text),
    });
    if (incomplete) return { success: false, error: incomplete };
    // In the founder portal the LinkedIn page and the headquarters are asked for on every save, old tools included.
    const mustHave = founderMustHaveError({ linkedinUrl: data.linkedinUrl, headquarters: data.headquartersCountry });
    if (mustHave) return { success: false, error: mustHave };
    const limitProblem = overFormLimit('Tagline', data.tagline, TOOL_TAGLINE_MAX, stored?.tagline ?? null)
      ?? overFormLimit('Description', data.description, TOOL_DESCRIPTION_MAX, stored?.description ?? null)
      ?? ownLogoProblem(data.logoUrl, stored?.logoUrl ?? '');
    if (limitProblem) return { success: false, error: limitProblem };

    const result = await saveListingEdit('tool', id, {
      name: data.name,
      tagline: data.tagline,
      description: data.description,
      websiteUrl: data.websiteUrl,
      affiliateUrl: data.affiliateUrl ?? null,
      categoryId: data.categoryId,
      pricingModel: data.pricingModel,
      pricingUrl: data.pricingUrl ?? null,
      // Stored in paise.
      startingPrice: data.startingPrice ? Math.round(data.startingPrice * 100) : null,
      hasApi: data.hasApi,
      hasMobileApp: data.hasMobileApp,
      launchYear: data.launchYear,
      founderNames: data.founderNames ?? [],
      headquartersCountry: data.headquartersCountry ?? null,
      headquartersCity: data.headquartersCity ?? null,
      logoUrl: data.logoUrl ?? null,
      screenshotUrls: data.screenshotUrls,
      twitterUrl: data.twitterUrl ?? null,
      linkedinUrl: data.linkedinUrl ?? null,
      socialLinks: data.socialLinks ?? [],
      demoVideoUrl: data.demoVideoUrl ?? null,
      freeTrialDays: data.freeTrialDays ?? null,
      features: data.features,
      useCases: data.useCases,
      faqs: data.faqs ?? [],
      pros: data.pros,
      cons: data.cons,
      tagIds: data.tagIds,
    }, { type: 'FOUNDER', id: session.userId, label: session.name });
    if (!result) return { success: false, error: 'Tool not found or you do not have permission to edit it' };

    // On the owner's log whoever did it, and on the teammate's too.
    const by: Record<string, string> = access.role === 'OWNER' ? {} : { by: session.name };
    if (result.published.length) {
      await refreshPublicListing('tool', id);
      await logFounderActivity(access.ownerId, 'tool_updated', { metadata: { name: data.name, ...by } });
      if (access.role !== 'OWNER') await logFounderActivity(session.userId, 'tool_updated', { metadata: { name: data.name } });
    }
    if (result.pending.length) {
      const fields = result.pending.map(listingFieldLabel).join(', ');
      await logFounderActivity(access.ownerId, 'edit_submitted', { metadata: { fields, ...by } });
      if (access.role !== 'OWNER') await logFounderActivity(session.userId, 'edit_submitted', { metadata: { fields } });
      sendAdminReviewAlert({ entityType: 'tool', entityName: access.name, founderEmail: session.email, reason: 'edited' });
    }
    // Sent for another review: look again, and let fast approval judge it afresh.
    if (result.published.length > 0 || result.resubmitted) {
      // Same rule as startups: a waiting tool that changed is judged afresh.
      const waiting = await prisma.aiTool.updateMany({ where: { id, status: 'PENDING' }, data: { aiCheckLabel: null, aiCheckReason: null, aiCheckedAt: null, autoApproveAt: null } });
      if (waiting.count) later(() => runToolAiCheck(id));
    }
    if (result.resubmitted) sendAdminReviewAlert({ entityType: 'tool', entityName: data.name, founderEmail: session.email, reason: 'resubmitted' });

    revalidatePath('/founder/tools');
    revalidatePath(`/founder/tools/${id}`);
    revalidatePath('/founder/dashboard');

    return { success: true, published: result.published.map(listingFieldLabel), pending: result.pending.map(listingFieldLabel), resubmitted: result.resubmitted };
  } catch (error: any) {
    console.error('Tool update error:', error);
    return {
      success: false,
      error: error.message || 'Failed to update tool',
    };
  }
}

// ─── Tag System Actions (Founder) ───────────────────────────────────────────

export async function getTagGroupsForFounderAction() {
  try {
    const groups = await prisma.$queryRaw<any[]>`
      SELECT id, name, slug, icon, description, "sortOrder", "displayMode", "maxVisibleDefault", "isAdminOnly", "isActive"
      FROM "ToolTagGroup"
      WHERE "isActive" = true AND "isAdminOnly" = false
      ORDER BY "sortOrder" ASC
    `;

    const tags = await prisma.$queryRaw<any[]>`
      SELECT id, name, slug, emoji, "groupId", "sortOrder", "isActive", "tagCount"
      FROM "ToolSystemTag"
      WHERE "isActive" = true
      ORDER BY "sortOrder" ASC, name ASC
    `;

    // Group tags by groupId
    const tagsByGroup: Record<string, any[]> = {};
    for (const tag of tags) {
      const gid = tag.groupId;
      if (!tagsByGroup[gid]) tagsByGroup[gid] = [];
      tagsByGroup[gid].push(tag);
    }

    return groups.map((g: any) => ({
      ...g,
      tags: tagsByGroup[g.id] || [],
    }));
  } catch (error) {
    console.error('getTagGroupsForFounderAction error:', error);
    return [];
  }
}

export async function getToolTagIdsAction(toolId: string) {
  try {
    const session = await requireFounderAuth();

    // Verify ownership
    const tools = await prisma.$queryRaw<any[]>`
      SELECT id FROM "AiTool" WHERE id = ${toolId} AND "ownerId" = ${session.userId} LIMIT 1
    `;
    if (tools.length === 0) return [];

    const mappings = await prisma.$queryRaw<any[]>`
      SELECT "tagId" FROM "ToolSystemTagMapping" WHERE "toolId" = ${toolId}
    `;
    return mappings.map((m: any) => m.tagId);
  } catch (error) {
    console.error('getToolTagIdsAction error:', error);
    return [];
  }
}

// ─── Review Responses ───────────────────────────────────────────────────────

export async function respondToReviewAction(reviewId: string, body: string) {
  try {
    const session = await requireFounderAuth();

    if (!body.trim() || body.length > 1000) {
      return { success: false, error: 'Response must be 1-1000 characters' };
    }

    // Verify the review exists and the founder owns the tool
    const reviews = await prisma.$queryRaw<any[]>`
      SELECT r.id, r."toolId", t."ownerId"
      FROM "ToolReview" r
      JOIN "AiTool" t ON t.id = r."toolId"
      WHERE r.id = ${reviewId}
      LIMIT 1
    `;

    if (reviews.length === 0) return { success: false, error: 'Review not found' };
    if (reviews[0].ownerId !== session.userId) return { success: false, error: 'Not authorized' };

    // Check if response already exists
    const existing = await prisma.$queryRaw<any[]>`
      SELECT id FROM "ToolReviewResponse" WHERE "reviewId" = ${reviewId} LIMIT 1
    `;
    if (existing.length > 0) return { success: false, error: 'Already responded to this review' };

    // Insert response
    await prisma.$queryRaw`
      INSERT INTO "ToolReviewResponse" (id, "reviewId", "founderId", body, "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${reviewId}, ${session.userId}, ${body.trim()}, NOW(), NOW())
    `;

    return { success: true };
  } catch (error: any) {
    console.error('respondToReviewAction error:', error);
    return { success: false, error: error.message || 'Failed to respond' };
  }
}

export async function getReviewResponsesAction(toolId: string) {
  try {
    const responses = await prisma.$queryRaw<any[]>`
      SELECT rr.id, rr."reviewId", rr.body, rr."createdAt",
             fu.name AS "founderName"
      FROM "ToolReviewResponse" rr
      JOIN "FounderUser" fu ON fu.id = rr."founderId"
      JOIN "ToolReview" tr ON tr.id = rr."reviewId"
      WHERE tr."toolId" = ${toolId}
    `;
    return responses;
  } catch (error) {
    console.error('getReviewResponsesAction error:', error);
    return [];
  }
}

// ─── Referral System ────────────────────────────────────────────────────────

export async function getFounderReferralCodeAction() {
  try {
    const session = await requireFounderAuth();

    // Check if founder has any tools with referral codes
    const tools = await prisma.$queryRaw<any[]>`
      SELECT id, name, "referralCode"
      FROM "AiTool"
      WHERE "ownerId" = ${session.userId} AND "deletedAt" IS NULL AND "referralCode" IS NOT NULL
      LIMIT 1
    `;

    if (tools.length > 0) {
      return { code: tools[0].referralCode, toolName: tools[0].name };
    }

    // Generate a referral code for the founder's first tool
    const allTools = await prisma.$queryRaw<any[]>`
      SELECT id, name FROM "AiTool"
      WHERE "ownerId" = ${session.userId} AND "deletedAt" IS NULL
      ORDER BY "createdAt" ASC LIMIT 1
    `;

    if (allTools.length === 0) return { code: null };

    const code = 'REF_' + session.userId.substring(0, 6).toUpperCase() + '_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    await prisma.$queryRaw`
      UPDATE "AiTool" SET "referralCode" = ${code} WHERE id = ${allTools[0].id}
    `;

    return { code, toolName: allTools[0].name };
  } catch (error) {
    console.error('getFounderReferralCodeAction error:', error);
    return { code: null };
  }
}

export async function getReferralStatsAction() {
  try {
    const session = await requireFounderAuth();

    const referred = await prisma.$queryRaw<any[]>`
      SELECT COUNT(*)::int AS count
      FROM "AiTool"
      WHERE "referredBy" = ${session.userId} AND "deletedAt" IS NULL
    `;

    return { referredCount: referred[0]?.count || 0 };
  } catch (error) {
    return { referredCount: 0 };
  }
}
