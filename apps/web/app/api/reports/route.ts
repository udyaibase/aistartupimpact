import { NextRequest, NextResponse } from "next/server";
import { humanCheckFailed } from '@/lib/turnstile';
import { prisma } from "@udyaibase/database";
import { checkRateLimit, getClientIdentifier } from "@/lib/rate-limit";
import { strictRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/reports — Submit a content report (public, rate-limited)
 */
export async function POST(request: NextRequest) {
  const identifier = getClientIdentifier(request);
  const { success } = await checkRateLimit(strictRateLimit, identifier);
  if (!success) {
    return NextResponse.json({ success: false, error: "Too many reports. Please wait." }, { status: 429 });
  }

  try {
    const { entityType, entityId, entityName, entitySlug, reportType, description, reporterEmail, turnstileToken } = await request.json();
    const notHuman = await humanCheckFailed(turnstileToken);
    if (notHuman) return notHuman;

    if (!entityType || !entityId || !reportType || !description) {
      return NextResponse.json({ success: false, error: "Missing required fields." }, { status: 400 });
    }
    // Plain text of a sensible length, whatever was sent.
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const kind = text(entityType, 20).toUpperCase();
    if (!["STARTUP", "TOOL", "EVENT", "JOB", "FOUNDER"].includes(kind) || !text(entityId, 100) || !text(description, 2000)) {
      return NextResponse.json({ success: false, error: "Missing required fields." }, { status: 400 });
    }
    let name = text(entityName, 200), slug = text(entitySlug, 200);
    // A report about a person names a real founder page; the name and address shown to our team come from our
    // records, not from the request.
    if (kind === "FOUNDER") {
      const founder = await prisma.founderUser.findFirst({ where: { id: text(entityId, 100), deletedAt: null, handle: { not: null } }, select: { name: true, handle: true } });
      if (!founder) return NextResponse.json({ success: false, error: "That profile can’t be reported." }, { status: 404 });
      name = founder.name; slug = founder.handle ?? "";
    }
    const email = text(reporterEmail, 254);

    await prisma.contentReport.create({
      data: {
        entityType: kind,
        entityId: text(entityId, 100),
        entityName: name,
        entitySlug: slug,
        reportType: text(reportType, 40),
        description: text(description, 2000),
        reporterEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Report submission error:", error);
    return NextResponse.json({ success: false, error: "Failed to submit." }, { status: 500 });
  }
}
