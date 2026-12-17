import { prisma } from '@udyaibase/database';
import { sendEmailBatch } from '@/lib/email/send';
import { JOB_BUDGET_MS, batchKey, deadlineIn, inGroups, readJobState, writeJobState } from '@/lib/email/bulk';
import { startupFollowToken, toolFollowToken } from '@/lib/events/after-event';
import { stopToolFollowUrl } from '@/lib/tools/follow';
import { publicListingWhere } from '@/lib/jobs/public';
import { roundLabel, usdLabel, inrLabel } from '@/lib/funding/format';
import { articlePath } from '@/lib/founder/public-profile';
import { ACTIVE_FOLLOW, stopFollowUrl } from '@/lib/startups/follow';

/**
 * The weekly email to people who follow startups: one email per person, listing what each startup they follow did
 * since their last email. Nothing is sent in a week with no news.
 *
 * What counts as news: the startup's own posts and stories, articles of ours that are about it or tag it, new job
 * openings, a new funding round, and a new public milestone. All of it is already public on the startup's page.
 *
 * Only follows that are confirmed, not stopped and have emails on are included (older saves that were turned into
 * follows have emails off until the person turns them on).
 *
 * Followed AI tools (SavedTool with emails on, lib/tools/follow.ts) are in the same email: for a tool, news is an
 * article or story of ours that is about it or tags it.
 */

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://udyaibase.com').replace(/\/$/, '');
const DAY = 864e5;
/** Never reach further back than this, however long ago the last email was. */
const MAX_LOOKBACK_DAYS = 14;
const ITEMS_PER_STARTUP = 5;
const STARTUPS_PER_EMAIL = 10;
/** A startup's employer account counts as theirs only when the link between the two was proven. */
const PROVEN_CLAIM = ['DOMAIN_OTP', 'DNS_TXT', 'ADMIN', 'FOUNDER'];

export type DigestKind = 'post' | 'news' | 'job' | 'funding' | 'milestone';
export interface DigestItem { kind: DigestKind; title: string; href: string; at: Date }
export interface DigestSection { followId: string; name: string; slug: string; items: DigestItem[]; more: number; /** A followed AI tool rather than a startup. */ tool?: boolean }

const KIND_LABEL: Record<DigestKind, string> = { post: 'Posted', news: 'In the news', job: 'Hiring', funding: 'Funding', milestone: 'Milestone' };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
const tracked = (path: string) => `${SITE}${path}${path.includes('?') ? '&' : '?'}utm_source=startup_follow&utm_medium=email`;

/** "Stop all these emails": signs one of the person's follows; the page and route stop every follow of that address. */
const stopAllQuery = (s: { followId: string; tool?: boolean }) => (s.tool ? `k=tool&a=all&t=${encodeURIComponent(toolFollowToken(s.followId, 'stop-all'))}` : `a=all&t=${encodeURIComponent(startupFollowToken(s.followId, 'stop-all'))}`);
export const stopAllFollowsUrl = (s: { followId: string; tool?: boolean }) => `${SITE}/startups/unfollow?${stopAllQuery(s)}`;
const oneClickStopAll = (s: { followId: string; tool?: boolean }) => `${SITE}/api/startups/follow/stop?${stopAllQuery(s)}`;

/** Published articles and stories about these AI tools (linked to one, or tagging it) after `since`, by tool id. */
export async function newsForTools(toolIds: string[], since: Date, now = new Date()): Promise<Map<string, DigestItem[]>> {
  const out = new Map<string, DigestItem[]>();
  if (!toolIds.length) return out;
  const ids = new Set(toolIds);
  const articles = await prisma.article.findMany({
    where: { status: 'PUBLISHED', deletedAt: null, publishedAt: { gt: since, lte: now }, OR: [{ toolId: { in: toolIds } }, { ToolMentions: { some: { toolId: { in: toolIds } } } }] },
    orderBy: { publishedAt: 'desc' },
    take: 500,
    select: { title: true, slug: true, type: true, publishedAt: true, toolId: true, ToolMentions: { where: { toolId: { in: toolIds } }, select: { toolId: true } } },
  });
  for (const a of articles) {
    if (!a.publishedAt) continue;
    const about = new Set<string>([...(a.toolId ? [a.toolId] : []), ...a.ToolMentions.map((m) => m.toolId)]);
    for (const toolId of about) {
      if (!ids.has(toolId)) continue;
      const item: DigestItem = { kind: 'news', title: a.title, href: articlePath(a.type, a.slug), at: a.publishedAt };
      const l = out.get(toolId); if (l) l.push(item); else out.set(toolId, [item]);
    }
  }
  return out;
}

/** Everything public that happened at these startups after `since`, by startup, newest first. */
export async function newsForStartups(startupIds: string[], since: Date, now = new Date()): Promise<Map<string, DigestItem[]>> {
  const out = new Map<string, DigestItem[]>();
  if (!startupIds.length) return out;
  const add = (startupId: string, item: DigestItem) => { const l = out.get(startupId); if (l) l.push(item); else out.set(startupId, [item]); };
  const ids = new Set(startupIds);
  const window = { gt: since, lte: now };

  const [articles, jobs, rounds, milestones] = await Promise.all([
    prisma.article.findMany({
      where: { status: 'PUBLISHED', deletedAt: null, publishedAt: window, OR: [{ startupId: { in: startupIds } }, { StartupMentions: { some: { startupId: { in: startupIds } } } }] },
      orderBy: { publishedAt: 'desc' },
      take: 500,
      select: { title: true, slug: true, type: true, publishedAt: true, startupId: true, StartupMentions: { where: { startupId: { in: startupIds } }, select: { startupId: true } } },
    }),
    prisma.jobBoardListing.findMany({
      where: { ...publicListingWhere(now), isGeneral: false, showOnProfile: true, publishedAt: window, Employer: { startupId: { in: startupIds }, startupClaimMethod: { in: PROVEN_CLAIM as never } } },
      orderBy: { publishedAt: 'desc' },
      take: 500,
      select: { title: true, slug: true, publishedAt: true, Employer: { select: { startupId: true } } },
    }),
    prisma.fundingRound.findMany({
      // Added to the site this week, and announced recently: an old round being back-filled isn't news.
      where: { startupId: { in: startupIds }, createdAt: window, announcedAt: { gt: new Date(now.getTime() - 60 * DAY) } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { startupId: true, slug: true, roundType: true, amountUsd: true, amountInr: true, createdAt: true },
    }),
    prisma.founderMilestone.findMany({
      where: { startupId: { in: startupIds }, status: 'ACTIVE', isPublic: true, createdAt: window },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { startupId: true, title: true, createdAt: true, startup: { select: { slug: true } } },
    }),
  ]);

  for (const a of articles) {
    if (!a.publishedAt) continue;
    const own = a.type === 'STARTUP_UPDATE' || a.type === 'FOUNDER_STORY';
    const about = new Set<string>([...(a.startupId ? [a.startupId] : []), ...a.StartupMentions.map((m) => m.startupId)]);
    for (const startupId of about) {
      if (!ids.has(startupId)) continue;
      // Their own post is a "post" only for the startup it belongs to; for anyone else it tags, it is a mention.
      add(startupId, { kind: own && a.startupId === startupId ? 'post' : 'news', title: a.title, href: articlePath(a.type, a.slug), at: a.publishedAt });
    }
  }
  for (const j of jobs) {
    if (j.publishedAt && j.Employer?.startupId) add(j.Employer.startupId, { kind: 'job', title: j.title, href: `/jobs/${j.slug}`, at: j.publishedAt });
  }
  for (const r of rounds) {
    const amount = usdLabel(r.amountUsd) ?? inrLabel(r.amountInr);
    add(r.startupId, { kind: 'funding', title: `${roundLabel(r.roundType)} round${amount ? `: ${amount}` : ''}`, href: r.slug ? `/funding/${r.slug}` : '', at: r.createdAt });
  }
  for (const m of milestones) add(m.startupId, { kind: 'milestone', title: m.title, href: `/startups/${m.startup.slug}`, at: m.createdAt });

  for (const list of out.values()) list.sort((a, b) => b.at.getTime() - a.at.getTime());
  return out;
}

/** From when a follow's news counts: after its last email, else after it was confirmed; never older than two weeks. */
export function newsSince(f: { lastSentAt: Date | null; confirmedAt: Date | null }, now: Date): Date {
  const floor = now.getTime() - MAX_LOOKBACK_DAYS * DAY;
  return new Date(Math.max((f.lastSentAt ?? f.confirmedAt ?? new Date(floor)).getTime(), floor));
}

/** One person's email. `sections` are the startups with news, each with at least one item. */
export function followDigestEmail(sections: DigestSection[]) {
  const shown = sections.slice(0, STARTUPS_PER_EMAIL);
  const first = shown[0];
  const count = shown.reduce((n, s) => n + s.items.length + s.more, 0);
  const anyTool = sections.some((s) => s.tool);
  const allTools = sections.every((s) => s.tool);
  const subject = oneLine(sections.length === 1
    ? `${first.name}: ${count} update${count === 1 ? '' : 's'} this week`
    : `${first.name} and ${sections.length - 1} more you follow have news`);

  const blocks = shown.map((s) => {
    const page = tracked(`/${s.tool ? 'tools' : 'startups'}/${encodeURIComponent(s.slug)}`);
    const rows = s.items.map((i) => `<tr><td style="padding:0 0 10px;font-size:15px;line-height:1.45">
<span style="display:block;font-size:12px;color:#6b7280;margin:0 0 1px">${KIND_LABEL[i.kind]}</span>
<a href="${i.href ? tracked(i.href) : page}" style="color:#111827;font-weight:600;text-decoration:none">${esc(i.title)}</a></td></tr>`).join('');
    return `<tr><td style="padding:20px 0 0;border-top:1px solid #e5e7eb">
<h2 style="font-size:17px;margin:0 0 12px"><a href="${page}" style="color:#111827;text-decoration:none">${esc(s.name)}</a></h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
<p style="margin:2px 0 20px;font-size:13px;color:#6b7280">${s.more > 0 ? `<a href="${page}" style="color:#374151;font-weight:600">${s.more} more on ${s.tool ? 'its' : 'their'} page</a> &middot; ` : ''}<a href="${s.tool ? stopToolFollowUrl(s.followId) : stopFollowUrl(s.followId)}" style="color:#6b7280">Unfollow ${esc(s.name)}</a></p>
</td></tr>`;
  }).join('');
  const rest = sections.length - shown.length;

  const html = `<!doctype html><html><body style="margin:0;background:#F7F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e5e7eb;border-radius:14px"><tr><td style="padding:28px 32px 12px">
<p style="margin:0 0 4px;font-size:13px;color:#6b7280">Your weekly update from Udyaibase</p>
<h1 style="font-size:20px;margin:0 0 20px">${anyTool ? (allTools ? 'News about the AI tools you follow' : 'News from the startups and AI tools you follow') : 'What the startups you follow did this week'}</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${blocks}</table>
${rest > 0 ? `<p style="margin:0 0 16px;font-size:14px;color:#374151">${rest} more you follow had news. <a href="${tracked('/profile')}" style="color:#111827;font-weight:600">See your list</a></p>` : ''}
</td></tr></table>
<p style="max-width:560px;font-size:12px;line-height:1.6;color:#6b7280;margin:16px 0 0">You get this because you follow ${sections.length === 1 ? (first.tool ? 'this AI tool' : 'this startup') : anyTool ? 'these on Udyaibase' : 'these startups'}${sections.length > 1 && anyTool ? '' : ' on Udyaibase'}. We only write in a week with news. <a href="${stopAllFollowsUrl(first)}" style="color:#6b7280">Stop all these emails</a></p>
</td></tr></table></body></html>`;

  return { subject, html, headers: { 'List-Unsubscribe': `<${oneClickStopAll(first)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}

/** Follows read per step. A person's email is built from all their follows, whichever step finds them. */
const PAGE = 1000;
const STATE = 'startup-follow-digest';
type DigestState = { day: string; phase: number; after: string; done: boolean };
type DigestTotals = { follows: number; people: number; sent: number; quiet: number; failed: number };

/**
 * The weekly run. One email per address that has news. A person's follows are marked as sent before the email goes,
 * so running the job twice never sends twice; follows with no news are left alone and simply wait.
 *
 * It walks through every follow in steps (startup follows first, then people who only follow tools) and stops before
 * the time limit. Where it stopped is saved, and the job is scheduled several times that morning, so the next run
 * carries on from there: nobody is left out however long the list is.
 */
export async function runFollowDigest(now = new Date(), opts: { onlyEmail?: string; budgetMs?: number } = {}) {
  const cutoff = new Date(now.getTime() - 6 * DAY);
  const due = { OR: [{ lastSentAt: null }, { lastSentAt: { lt: cutoff } }] };
  const totals: DigestTotals = { follows: 0, people: 0, sent: 0, quiet: 0, failed: 0 };
  const seen = new Set<string>();
  const handle = async (emails: string[]) => {
    const fresh = [...new Set(emails.map((e) => e.trim().toLowerCase()))].filter((e) => e && !seen.has(e));
    for (const e of fresh) seen.add(e);
    if (!fresh.length) return;
    const r = await digestForPeople(fresh, now, due);
    for (const k of Object.keys(totals) as (keyof DigestTotals)[]) totals[k] += r[k];
  };
  if (opts.onlyEmail) { await handle([opts.onlyEmail]); return { ...totals, done: true }; }

  const overTime = deadlineIn(opts.budgetMs ?? JOB_BUDGET_MS);
  const day = now.toISOString().slice(0, 10);
  const saved = await readJobState<DigestState>(STATE);
  const state: DigestState = saved?.day === day ? saved : { day, phase: 0, after: '', done: false };
  // A later run on the same morning, after everyone has been looked at: nothing to do.
  if (state.done) return { ...totals, done: true };

  while (state.phase < 2) {
    if (overTime()) { await writeJobState(STATE, state); return { ...totals, done: false }; }
    const next = state.after ? { id: { gt: state.after } } : {};
    const rows: { id: string; email: string }[] = state.phase === 0
      ? await prisma.startupFollow.findMany({ where: { ...ACTIVE_FOLLOW, emailUpdates: true, ...due, ...next }, orderBy: { id: 'asc' }, take: PAGE, select: { id: true, email: true } })
      : (await prisma.savedTool.findMany({ where: { emailUpdates: true, ...due, ...next }, orderBy: { id: 'asc' }, take: PAGE, select: { id: true, WebUser: { select: { email: true } } } })).map((t) => ({ id: t.id, email: t.WebUser.email }));
    if (!rows?.length) { state.phase += 1; state.after = ''; continue; }
    await handle(rows.map((r) => r.email));
    state.after = rows[rows.length - 1]!.id;
    await writeJobState(STATE, state);
  }
  state.done = true;
  await writeJobState(STATE, state);
  return { ...totals, done: true };
}

/** Build, claim and send the email for each of these addresses that has news. */
async function digestForPeople(emails: string[], now: Date, due: { OR: ({ lastSentAt: null } | { lastSentAt: { lt: Date } })[] }): Promise<DigestTotals> {
  const follows = await prisma.startupFollow.findMany({
    where: { ...ACTIVE_FOLLOW, emailUpdates: true, ...due, Startup: { deletedAt: null, isApproved: true }, email: { in: emails } },
    orderBy: [{ email: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, email: true, startupId: true, lastSentAt: true, confirmedAt: true, Startup: { select: { name: true, slug: true } } },
  });
  // Followed AI tools with emails on. The address is the account's, since only signed-in people can follow a tool.
  const toolFollows = await prisma.savedTool.findMany({
    where: { emailUpdates: true, ...due, AiTool: { deletedAt: null, status: 'APPROVED' }, WebUser: { email: { in: emails, mode: 'insensitive' as const } } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, lastSentAt: true, consentAt: true, createdAt: true, WebUser: { select: { email: true } }, AiTool: { select: { id: true, name: true, slug: true } } },
  });
  const out: DigestTotals = { follows: follows.length + toolFollows.length, people: 0, sent: 0, quiet: 0, failed: 0 };
  if (!follows.length && !toolFollows.length) return out;

  const toolSince = (t: (typeof toolFollows)[number]) => newsSince({ lastSentAt: t.lastSentAt, confirmedAt: t.consentAt ?? t.createdAt }, now);
  const earliest = new Date(Math.min(...follows.map((f) => newsSince(f, now).getTime()), ...toolFollows.map((t) => toolSince(t).getTime())));
  const [news, toolNews] = await Promise.all([
    newsForStartups([...new Set(follows.map((f) => f.startupId))], earliest, now),
    newsForTools([...new Set(toolFollows.map((t) => t.AiTool.id))], earliest, now),
  ]);

  const byEmail = new Map<string, typeof follows>();
  for (const f of follows) { const l = byEmail.get(f.email); if (l) l.push(f); else byEmail.set(f.email, [f]); }
  const toolsByEmail = new Map<string, typeof toolFollows>();
  for (const t of toolFollows) {
    const email = t.WebUser.email.trim().toLowerCase();
    const l = toolsByEmail.get(email); if (l) l.push(t); else toolsByEmail.set(email, [t]);
    if (!byEmail.has(email)) byEmail.set(email, []);
  }
  out.people = byEmail.size;

  const ready: { email: string; mine: typeof follows; myTools: typeof toolFollows; sections: DigestSection[] }[] = [];
  for (const [email, mine] of byEmail) {
    const sections: DigestSection[] = [];
    for (const f of mine) {
      const since = newsSince(f, now).getTime();
      const items = (news.get(f.startupId) ?? []).filter((i) => i.at.getTime() > since);
      if (items.length) sections.push({ followId: f.id, name: f.Startup.name, slug: f.Startup.slug, items: items.slice(0, ITEMS_PER_STARTUP), more: Math.max(0, items.length - ITEMS_PER_STARTUP) });
    }
    const myTools = toolsByEmail.get(email) ?? [];
    for (const t of myTools) {
      const since = toolSince(t).getTime();
      const items = (toolNews.get(t.AiTool.id) ?? []).filter((i) => i.at.getTime() > since);
      if (items.length) sections.push({ followId: t.id, name: t.AiTool.name, slug: t.AiTool.slug, items: items.slice(0, ITEMS_PER_STARTUP), more: Math.max(0, items.length - ITEMS_PER_STARTUP), tool: true });
    }
    if (!sections.length) { out.quiet++; continue; }
    ready.push({ email, mine, myTools, sections });
  }

  // 100 people at a time: claim, then send straight away, so a run that is cut short never holds unsent claims.
  for (let i = 0; i < ready.length; i += 100) {
    const claimedPeople = (await inGroups(ready.slice(i, i + 100), 10, async (p) => {
      // Claim every follow of theirs that was due, so the next email starts from now for all of them.
      const claimed = p.mine.length ? await prisma.startupFollow.updateMany({ where: { id: { in: p.mine.map((f) => f.id) }, ...ACTIVE_FOLLOW, emailUpdates: true, ...due }, data: { lastSentAt: now } }) : { count: 0 };
      const claimedTools = p.myTools.length ? await prisma.savedTool.updateMany({ where: { id: { in: p.myTools.map((t) => t.id) }, emailUpdates: true, ...due }, data: { lastSentAt: now } }) : { count: 0 };
      if (!claimed.count && !claimedTools.count) return null;
      return p;
    })).filter((p): p is (typeof ready)[number] => !!p);
    if (!claimedPeople.length) continue;
    const res = await sendEmailBatch(claimedPeople.map((p) => {
      // Most news first.
      p.sections.sort((a, b) => (b.items.length + b.more) - (a.items.length + a.more));
      const e = followDigestEmail(p.sections);
      return { to: p.email, subject: e.subject, html: e.html, headers: e.headers, type: 'startup_follow_weekly' };
    }), { idempotencyKey: batchKey(`startup-follow:${now.toISOString()}`, claimedPeople.map((p) => p.email)) });
    const unsent = claimedPeople.filter((_, j) => !res[j]?.success);
    out.sent += claimedPeople.length - unsent.length;
    out.failed += unsent.length;
    // The email did not go: give each follow its old date back, so the next run tries these people again.
    if (unsent.length) await restoreLastSent(unsent.flatMap((p) => p.mine), unsent.flatMap((p) => p.myTools));
  }
  return out;
}

/** Put `lastSentAt` back to what it was before a claim (follows are grouped by their old date: a few updates, not one each). */
async function restoreLastSent(follows: { id: string; lastSentAt: Date | null }[], tools: { id: string; lastSentAt: Date | null }[]) {
  const byDate = (rows: { id: string; lastSentAt: Date | null }[]) => {
    const m = new Map<number | null, string[]>();
    for (const r of rows) { const k = r.lastSentAt ? r.lastSentAt.getTime() : null; const l = m.get(k); if (l) l.push(r.id); else m.set(k, [r.id]); }
    return [...m].map(([k, ids]) => ({ ids, lastSentAt: k === null ? null : new Date(k) }));
  };
  try {
    for (const g of byDate(follows)) await prisma.startupFollow.updateMany({ where: { id: { in: g.ids } }, data: { lastSentAt: g.lastSentAt } });
    for (const g of byDate(tools)) await prisma.savedTool.updateMany({ where: { id: { in: g.ids } }, data: { lastSentAt: g.lastSentAt } });
  } catch (err) {
    console.error('[follow-digest] could not undo a claim', err instanceof Error ? err.message : 'unknown error');
  }
}
