import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { apiRateLimit, checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { bumpCounters, dailyField, jobField, safeId } from '@/lib/counters/buffer';

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp|pingdom|monitor/i;

export const dynamic = 'force-dynamic';

function classifySource(utmMedium?: string, utmSource?: string, referrer?: string): string {
  if (utmMedium) {
    const m = utmMedium.toLowerCase();
    if (['twitter', 'linkedin', 'whatsapp', 'social'].includes(m)) return 'SOCIAL';
    if (['email'].includes(m)) return 'EMAIL';
    if (['link', 'referral'].includes(m)) return 'REFERRAL';
  }
  if (utmSource) return 'REFERRAL';
  if (!referrer) return 'DIRECT';

  const ref = referrer.toLowerCase();
  if (ref.includes('google.') || ref.includes('bing.') || ref.includes('yahoo.') ||
      ref.includes('duckduckgo.') || ref.includes('baidu.')) return 'SEARCH';
  if (ref.includes('facebook.') || ref.includes('twitter.') || /(\.|\/\/)x\.com(\/|$)/.test(ref) ||
      ref.includes('linkedin.') || ref.includes('instagram.') || ref.includes('reddit.') ||
      ref.includes('youtube.') || ref.includes('tiktok.') || ref.includes('whatsapp.')) return 'SOCIAL';
  if (ref.includes('mail.') || ref.includes('email.') || ref.includes('newsletter')) return 'EMAIL';
  return 'REFERRAL';
}

export async function POST(request: NextRequest) {
  try {
    // Bots and scripts don't count as visitors. Answer normally so nothing retries.
    if (BOT.test(request.headers.get('user-agent') ?? '')) return NextResponse.json({ success: true });
    const { success: withinLimit } = await checkRateLimit(apiRateLimit, getClientIdentifier(request));
    if (!withinLimit) return NextResponse.json({ success: true });

    const body = await request.json();
    const { entityType, entityId, eventType, utmSource, utmMedium, utmCampaign, referrer } = body;

    if (!entityType || !entityId || !eventType) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    if (!['TOOL', 'STARTUP', 'JOB', 'EVENT', 'ARTICLE'].includes(entityType)) {
      return NextResponse.json({ success: false, error: 'Invalid entity type' }, { status: 400 });
    }

    if (!['VIEW', 'CLICK', 'SHARE', 'SAVE'].includes(eventType)) {
      return NextResponse.json({ success: false, error: 'Invalid event type' }, { status: 400 });
    }

    const source = classifySource(utmMedium, utmSource, referrer);
    const today = new Date().toISOString().split('T')[0];
    const view = eventType === 'VIEW' ? 1 : 0;
    const click = eventType === 'CLICK' ? 1 : 0;
    const share = eventType === 'SHARE' ? 1 : 0;
    const from = (s: string) => (view && source === s ? 1 : 0);

    // Normal path: add to counters in Redis; a scheduled job saves the totals every few minutes
    // (lib/counters/buffer.ts). So a view costs no database write, however busy the page is.
    if (safeId(entityId)) {
      const fields: string[] = [];
      if (entityType === 'JOB') {
        if (view) fields.push(jobField(entityId, 'viewsCount'));
        else if (click) fields.push(jobField(entityId, 'clicksCount'));
        else if (eventType === 'SAVE') fields.push(jobField(entityId, 'savedCount'));
      }
      if (view) {
        fields.push(dailyField(entityType, entityId, today, 'views'));
        const col = ({ DIRECT: 'directViews', SEARCH: 'searchViews', SOCIAL: 'socialViews', EMAIL: 'emailViews', REFERRAL: 'referralViews' } as const)[source as 'DIRECT'];
        if (col) fields.push(dailyField(entityType, entityId, today, col));
      } else if (click) fields.push(dailyField(entityType, entityId, today, 'clicks'));
      else if (share) fields.push(dailyField(entityType, entityId, today, 'shares'));
      if (!fields.length || (await bumpCounters(fields))) return NextResponse.json({ success: true });
    }

    // Without Redis (local development, or Redis is down): write straight to the database, as before.
    if (entityType === 'JOB') {
      if (eventType === 'VIEW') {
        await sql`UPDATE "JobBoardListing" SET "viewsCount" = "viewsCount" + 1 WHERE id = ${entityId}`.catch(() => {});
      } else if (eventType === 'CLICK') {
        await sql`UPDATE "JobBoardListing" SET "clicksCount" = "clicksCount" + 1 WHERE id = ${entityId}`.catch(() => {});
      } else if (eventType === 'SAVE') {
        await sql`UPDATE "JobBoardListing" SET "savedCount" = "savedCount" + 1 WHERE id = ${entityId}`.catch(() => {});
      }
    }

    {
      // One statement: add the row for today or add to it. Two first views at the same moment both count.
      if (view) {
        await sql`
          INSERT INTO "AnalyticsDaily" (
            id, "entityType", "entityId", date,
            views, clicks, shares,
            "directViews", "searchViews", "socialViews", "emailViews", "referralViews",
            "utmSource", "utmMedium", "utmCampaign",
            "createdAt", "updatedAt"
          ) VALUES (
            gen_random_uuid()::text, ${entityType}, ${entityId}, ${today},
            1, 0, 0,
            ${from('DIRECT')}, ${from('SEARCH')}, ${from('SOCIAL')}, ${from('EMAIL')}, ${from('REFERRAL')},
            ${utmSource || null}, ${utmMedium || null}, ${utmCampaign || null},
            NOW(), NOW()
          )
          ON CONFLICT ("entityType", "entityId", date) DO UPDATE SET
            views = "AnalyticsDaily".views + 1,
            "directViews" = "AnalyticsDaily"."directViews" + EXCLUDED."directViews",
            "searchViews" = "AnalyticsDaily"."searchViews" + EXCLUDED."searchViews",
            "socialViews" = "AnalyticsDaily"."socialViews" + EXCLUDED."socialViews",
            "emailViews" = "AnalyticsDaily"."emailViews" + EXCLUDED."emailViews",
            "referralViews" = "AnalyticsDaily"."referralViews" + EXCLUDED."referralViews",
            "updatedAt" = NOW()
        `.catch(() => {});
      } else if (click || share) {
        await sql`
          UPDATE "AnalyticsDaily" SET clicks = clicks + ${click}, shares = shares + ${share}, "updatedAt" = NOW()
          WHERE "entityType" = ${entityType} AND "entityId" = ${entityId} AND date = ${today}
        `.catch(() => {});
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error tracking event:', error);
    return NextResponse.json({ success: false, error: 'Failed to track event' }, { status: 500 });
  }
}
