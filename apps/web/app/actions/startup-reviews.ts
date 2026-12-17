"use server";

import { getUserSession } from "@/lib/user-session";
import { watchForProbe } from '@/lib/security/probe-watch';
import { checkReview, reviewStatusFor } from "@/lib/reviews/submission";
import { sql } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { claimHelpfulVote } from "@/lib/review-helpful";

export async function submitStartupReview(data: {
  startupSlug: string;
  rating: number;
  title: string;
  body: string;
  proofImageUrl?: string;
}) {
  const session = await getUserSession();
  
  if (!session?.id) {
    return { success: false, error: "Authentication required" };
  }
  const userId = session.id;

  try {
    const startups = await sql`
      SELECT id FROM "Startup" 
      WHERE slug = ${data.startupSlug} AND "deletedAt" IS NULL
      LIMIT 1
    `;

    if (startups.length === 0) {
      return { success: false, error: "Startup not found" };
    }
    const startupId = startups[0].id;

    const existingReviews = await sql`
      SELECT id FROM "StartupReview"
      WHERE "startupId" = ${startupId} AND "userId" = ${userId}
      LIMIT 1
    `;

    if (existingReviews.length > 0) {
      return { success: false, error: "You have already reviewed this startup." };
    }

    // Length, plain-text and proof-picture rules (the form's own limits don't bind a direct call).
    const checked = checkReview(data);
    if (!checked.ok) return { success: false, error: checked.error };
    const { rating, title, body, proofImageUrl } = checked;

    // Velocity Rate Limiting
    const recentReviews = await sql`
      SELECT COUNT(id) as count FROM "StartupReview"
      WHERE "userId" = ${userId} AND "createdAt" > NOW() - INTERVAL '24 hours'
    `;
    if (Number(recentReviews[0].count) >= 3) {
      return { success: false, error: "You have reached your review limit for today." };
    }

    // Live at once only for someone with a review our team already approved; otherwise it waits for review.
    // Text that looks like a test for holes always waits for a person, and the team is told.
    const signs = watchForProbe({ who: session.email || userId, where: 'a startup review', texts: [title, body] });
    const finalStatus = signs.length > 0 ? 'PENDING' : await reviewStatusFor(userId);

    await sql`
      INSERT INTO "StartupReview" (
        id, "startupId", "userId", rating, title, body, "proofImageUrl", status, "aiSpamScore", "helpfulCount", "createdAt", "publishedAt"
      ) VALUES (
        gen_random_uuid(), ${startupId}, ${userId}, ${rating}, ${title}, ${body}, ${proofImageUrl}, ${finalStatus}, 0, 0, NOW(), NOW()
      )
    `;

    revalidatePath(`/startups/${data.startupSlug}`);

    return { success: true };
  } catch (err: any) {
    console.error("Submit startup review error:", err);
    return { success: false, error: "Failed to submit review. Please try again later." };
  }
}

export async function incrementStartupReviewHelpful(reviewId: string, _startupSlug?: string) {
  try {
    // One vote per visitor per review; a repeat is accepted quietly without counting again.
    if (!(await claimHelpfulVote('startup', reviewId))) return { success: true };
    // The page to refresh comes from the review itself, never from the caller.
    const rows = await sql`
      UPDATE "StartupReview" r
      SET "helpfulCount" = r."helpfulCount" + 1
      FROM "Startup" s
      WHERE r.id = ${reviewId} AND s.id = r."startupId"
      RETURNING s.slug
    `;
    if (rows[0]?.slug) revalidatePath(`/startups/${rows[0].slug}`);
    return { success: true };
  } catch (err) {
    console.error("Helpful upvote failed", err);
    return { success: false };
  }
}
