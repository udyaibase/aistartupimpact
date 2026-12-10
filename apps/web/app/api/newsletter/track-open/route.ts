import { dailyPseudonym } from '@/lib/privacy/pseudonym';
import { NextRequest, NextResponse } from "next/server";
import { clientIp } from '@/lib/client-ip';
import { prisma } from "@udyaibase/database";
import { newsletterLinkValid } from "@/lib/newsletter-link";

// A keyed code that changes daily (lib/privacy/pseudonym): it cannot be turned back into an IP address.
function hashIp(ip: string): string {
  return dailyPseudonym(ip);
}

export const dynamic = 'force-dynamic';

/** Thrown to skip recording for a subscriber who turned tracking off; the pixel or redirect still follows. */
class TrackingOff extends Error {}

// 1x1 transparent tracking pixel
const PIXEL = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const campaignId = searchParams.get("c");
  const email = searchParams.get("e");

  // Only pixels we signed when sending the campaign are counted; the image is returned either way.
  if (!campaignId || !email || !newsletterLinkValid(campaignId, email, "open", searchParams.get("s"))) {
    return new NextResponse(PIXEL, {
      status: 200,
      headers: {
        "Content-Type": "image/gif",
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        "Pragma": "no-cache",
        "Expires": "0",
      },
    });
  }

  try {
    const decodedEmail = email; // searchParams values are already decoded
    // The subscriber asked us not to count their opens and clicks (the /newsletter/tracking page): record nothing.
    const choice = await prisma.$queryRaw<{ off: boolean }[]>`SELECT "trackingOptOut" AS off FROM "NewsletterSubscriber" WHERE lower(email) = lower(${decodedEmail}) LIMIT 1`;
    if (choice[0]?.off) throw new TrackingOff();
    const rawIp = clientIp(request);
    const ipHashed = hashIp(rawIp);
    const userAgent = request.headers.get("user-agent") || "unknown";

    const existingOpen = await prisma.$queryRaw<any[]>`
      SELECT id FROM "NewsletterOpen"
      WHERE "campaignId" = ${campaignId} AND email = ${decodedEmail}
      LIMIT 1
    `;

    const isFirstOpen = existingOpen.length === 0;

    await prisma.$executeRaw`
      INSERT INTO "NewsletterOpen" (id, "campaignId", email, "ipAddress", "userAgent", "openedAt")
      VALUES (gen_random_uuid(), ${campaignId}, ${decodedEmail}, ${ipHashed}, ${userAgent}, NOW())
    `;

    // Update campaign stats
    if (isFirstOpen) {
      await prisma.$executeRaw`
        UPDATE "NewsletterCampaign"
        SET opens = opens + 1, "uniqueOpens" = "uniqueOpens" + 1, "updatedAt" = NOW()
        WHERE id = ${campaignId}
      `;
    } else {
      await prisma.$executeRaw`
        UPDATE "NewsletterCampaign"
        SET opens = opens + 1, "updatedAt" = NOW()
        WHERE id = ${campaignId}
      `;
    }

    // Update subscriber last opened
    await prisma.$executeRaw`
      UPDATE "NewsletterSubscriber"
      SET "lastOpenedAt" = NOW()
      WHERE email = ${decodedEmail}
    `;
  } catch (error) {
    if (!(error instanceof TrackingOff)) console.error("Track open error:", error);
  }

  return new NextResponse(PIXEL, {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
    },
  });
}
