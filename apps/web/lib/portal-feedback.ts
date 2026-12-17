import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import {
  FEEDBACK_DAILY_LIMIT, feedbackReference, validateFeedback,
  type FeedbackKind, type FeedbackPortal, type FeedbackStatus,
} from '@udyaibase/utils/portal-feedback';

/** The signed-in portal account sending or reading feedback. Each portal's route works this out its own way. */
export interface FeedbackSender { id: string; email: string; name: string }

/** A feedback entry as its sender sees it: never the team's private note, nor who replied. */
export interface MyFeedback {
  id: string; reference: string; kind: FeedbackKind; message: string; rating: number | null;
  status: FeedbackStatus; reply: string | null; repliedAt: string | null; createdAt: string;
}

const DAY = 24 * 60 * 60 * 1000;

/** GET: the sender's own feedback, newest first, with the status and any reply from the team. */
export async function listMyFeedback(portal: FeedbackPortal, sender: FeedbackSender) {
  try {
    const rows = await prisma.portalFeedback.findMany({
      where: { portal, accountId: sender.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, kind: true, message: true, rating: true, status: true, reply: true, repliedAt: true, createdAt: true },
    });
    const items: MyFeedback[] = rows.map((r) => ({
      id: r.id, reference: feedbackReference(r.id), kind: r.kind as FeedbackKind, message: r.message, rating: r.rating,
      status: r.status as FeedbackStatus, reply: r.reply, repliedAt: r.repliedAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString(),
    }));
    return NextResponse.json({ success: true, items });
  } catch (error) {
    console.error('portal feedback list error:', error);
    return NextResponse.json({ success: false, error: "Couldn't load your feedback. Try again." }, { status: 500 });
  }
}

/** POST: save one piece of feedback from a signed-in portal account. The route applies the rate limit first. */
export async function sendFeedback(request: NextRequest, portal: FeedbackPortal, sender: FeedbackSender) {
  try {
    const checked = validateFeedback(await request.json().catch(() => ({})), portal);
    if (!checked.ok) return NextResponse.json({ success: false, error: checked.error }, { status: 400 });

    // A daily cap that holds even where the rate limiter is not configured.
    const today = await prisma.portalFeedback.count({ where: { portal, accountId: sender.id, createdAt: { gte: new Date(Date.now() - DAY) } } });
    if (today >= FEEDBACK_DAILY_LIMIT) {
      return NextResponse.json({ success: false, error: `You've sent ${FEEDBACK_DAILY_LIMIT} today, which is the limit. Send more tomorrow.` }, { status: 429 });
    }
    // The same text sent twice in a row (a double click, a retry) is saved once.
    const last = await prisma.portalFeedback.findFirst({ where: { portal, accountId: sender.id }, orderBy: { createdAt: 'desc' }, select: { id: true, message: true, kind: true } });
    if (last && last.message === checked.data.message && last.kind === checked.data.kind) {
      return NextResponse.json({ success: true, reference: feedbackReference(last.id) });
    }

    const row = await prisma.portalFeedback.create({
      data: {
        portal, ...checked.data,
        accountId: sender.id, accountEmail: sender.email.slice(0, 254), accountName: (sender.name || sender.email).slice(0, 160),
      },
      select: { id: true },
    });
    return NextResponse.json({ success: true, reference: feedbackReference(row.id) });
  } catch (error) {
    console.error('portal feedback save error:', error);
    return NextResponse.json({ success: false, error: "Couldn't send that. Try again." }, { status: 500 });
  }
}
