import { randomUUID } from 'crypto';
import { prisma } from './index';

/**
 * Which startups, AI tools and founders an article tags. Shared by both apps: the staff article editor (admin) and
 * the founder story editor (web) save through here, so a tag means the same thing wherever it was made.
 *
 * A tag is a link in the article's HTML. The staff editor's @-tags carry data-mention-type / data-mention-id; a plain
 * link to /startups/<slug>, /tools/<slug> or /founders/<handle> on our own site (typed by hand, pasted, or made by
 * the founder editor's @ picker) counts too. The result is stored in ArticleStartupMention / ArticleToolMention /
 * ArticleFounderMention so each profile can list the articles that tag it.
 */

const SITE_HOSTS = /^(?:https?:\/\/(?:www\.)?(?:udyaibase\.com|aistartupimpact\.com))?$/i;

export interface ArticleMentions {
  startupIds: string[]; toolIds: string[]; founderIds: string[];
  startupSlugs: string[]; toolSlugs: string[]; founderHandles: string[];
}

export function extractMentions(html: string): ArticleMentions {
  const startupIds = new Set<string>(), toolIds = new Set<string>(), founderIds = new Set<string>();
  const startupSlugs = new Set<string>(), toolSlugs = new Set<string>(), founderHandles = new Set<string>();
  for (const [tag] of String(html ?? '').matchAll(/<a\b[^>]*>/gi)) {
    const attr = (name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1] ?? null;
    const type = attr('data-mention-type');
    const id = attr('data-mention-id');
    if (id && (type === 'startup' || type === 'tool' || type === 'founder')) {
      (type === 'tool' ? toolIds : type === 'founder' ? founderIds : startupIds).add(id);
      continue;
    }
    const href = attr('href');
    const m = href?.match(/^(.*?)\/(startups|tools|founders)\/([a-z0-9-]+)\/?(?:[?#].*)?$/i);
    if (!m || !SITE_HOSTS.test(m[1])) continue;
    const slug = decodeURIComponent(m[3]).toLowerCase();
    const kind = m[2].toLowerCase();
    (kind === 'tools' ? toolSlugs : kind === 'founders' ? founderHandles : startupSlugs).add(slug);
  }
  return {
    startupIds: [...startupIds], toolIds: [...toolIds], founderIds: [...founderIds],
    startupSlugs: [...startupSlugs], toolSlugs: [...toolSlugs], founderHandles: [...founderHandles],
  };
}

/**
 * A founder who can be tagged: a live account that is shown publicly. (Whether their page has anything on it yet is
 * the search's business; a tag made by hand to a founder with an empty page is still recorded.)
 */
export const TAGGABLE_FOUNDER = {
  deletedAt: null,
  deactivatedAt: null,
  profileHiddenAt: null,
  handle: { not: null },
  NOT: [{ status: 'SUSPENDED' as const }, { founder_settings: { public_profile: false } }],
};

/** Resolve tags to live startups, tools and founders (ids, slugs or handles, including old slugs and old handles). */
export async function resolveMentions(html: string) {
  const m = extractMentions(html);
  const oldHandles = m.founderHandles.length
    ? await prisma.founderHandleHistory.findMany({ where: { handle: { in: m.founderHandles } }, select: { founderId: true } })
    : [];
  const founderIds = [...new Set([...m.founderIds, ...oldHandles.map((h) => h.founderId)])];
  const [startups, tools, founders] = await Promise.all([
    m.startupIds.length || m.startupSlugs.length
      ? prisma.startup.findMany({
          where: { deletedAt: null, OR: [{ id: { in: m.startupIds } }, { slug: { in: m.startupSlugs } }, { previousSlugs: { hasSome: m.startupSlugs } }] },
          select: { id: true, slug: true },
        })
      : [],
    m.toolIds.length || m.toolSlugs.length
      ? prisma.aiTool.findMany({ where: { deletedAt: null, OR: [{ id: { in: m.toolIds } }, { slug: { in: m.toolSlugs } }] }, select: { id: true, slug: true } })
      : [],
    founderIds.length || m.founderHandles.length
      ? prisma.founderUser.findMany({
          where: { ...TAGGABLE_FOUNDER, OR: [{ id: { in: founderIds } }, { handle: { in: m.founderHandles } }] },
          select: { id: true, handle: true },
        })
      : [],
  ]);
  return { startups, tools, founders };
}

/**
 * Replace an article's tags with what its HTML tags now. Returns the profile pages whose article lists changed
 * (tagged before or after), so they can be refreshed.
 *
 * Founders: the article's own author is never recorded as tagged in it, and a founder who removed a tag from
 * themselves stays removed (their row is kept with removedAt set and is not touched here).
 */
export async function syncArticleMentions(articleId: string, html: string): Promise<string[]> {
  const { startups, tools, founders } = await resolveMentions(html);
  const article = await prisma.article.findUnique({ where: { id: articleId }, select: { founderAuthorId: true } });
  const tagged = founders.filter((f) => f.id !== article?.founderAuthorId);
  const [before] = await prisma.$transaction([
    prisma.article.findUnique({
      where: { id: articleId },
      select: {
        StartupMentions: { select: { Startup: { select: { slug: true } } } },
        ToolMentions: { select: { Tool: { select: { slug: true } } } },
        FounderMentions: { where: { removedAt: null }, select: { Founder: { select: { handle: true } } } },
      },
    }),
    prisma.articleStartupMention.deleteMany({ where: { articleId, startupId: { notIn: startups.map((s) => s.id) } } }),
    prisma.articleToolMention.deleteMany({ where: { articleId, toolId: { notIn: tools.map((t) => t.id) } } }),
    prisma.articleFounderMention.deleteMany({ where: { articleId, removedAt: null, founderId: { notIn: tagged.map((f) => f.id) } } }),
    prisma.articleStartupMention.createMany({ data: startups.map((s) => ({ articleId, startupId: s.id })), skipDuplicates: true }),
    prisma.articleToolMention.createMany({ data: tools.map((t) => ({ articleId, toolId: t.id })), skipDuplicates: true }),
    prisma.articleFounderMention.createMany({ data: tagged.map((f) => ({ articleId, founderId: f.id })), skipDuplicates: true }),
  ]);
  const paths = new Set<string>([
    ...startups.map((s) => `/startups/${s.slug}`),
    ...tools.map((t) => `/tools/${t.slug}`),
    ...tagged.map((f) => `/founders/${f.handle}`),
    ...(before?.StartupMentions ?? []).map((x) => `/startups/${x.Startup.slug}`),
    ...(before?.ToolMentions ?? []).map((x) => `/tools/${x.Tool.slug}`),
    ...(before?.FounderMentions ?? []).filter((x) => x.Founder.handle).map((x) => `/founders/${x.Founder.handle}`),
  ]);
  return [...paths];
}

/** Profile pages listing this article (for refreshing them when it goes live, comes down or is deleted). */
export async function mentionPaths(articleId: string): Promise<string[]> {
  const a = await prisma.article.findUnique({
    where: { id: articleId },
    select: {
      StartupMentions: { select: { Startup: { select: { slug: true } } } },
      ToolMentions: { select: { Tool: { select: { slug: true } } } },
      FounderMentions: { where: { removedAt: null }, select: { Founder: { select: { handle: true } } } },
    },
  });
  return [
    ...(a?.StartupMentions ?? []).map((x) => `/startups/${x.Startup.slug}`),
    ...(a?.ToolMentions ?? []).map((x) => `/tools/${x.Tool.slug}`),
    ...(a?.FounderMentions ?? []).filter((x) => x.Founder.handle).map((x) => `/founders/${x.Founder.handle}`),
  ];
}

/**
 * Tell founders they've been tagged: once each, and only when the article is live (a draft or a story still in
 * review tells nobody). Safe to call after every save and after every publish; it does nothing when there is no one
 * new to tell. Never throws.
 */
export async function notifyTaggedFounders(articleId: string): Promise<number> {
  try {
    const article = await prisma.article.findUnique({
      where: { id: articleId },
      select: { title: true, status: true, deletedAt: true, FounderMentions: { where: { removedAt: null, notifiedAt: null }, select: { founderId: true } } },
    });
    if (!article || article.deletedAt || article.status !== 'PUBLISHED' || article.FounderMentions.length === 0) return 0;
    const ids = article.FounderMentions.map((m) => m.founderId);
    const title = article.title.length > 120 ? `${article.title.slice(0, 117)}…` : article.title;
    // Claim the rows first, so two saves at the same moment can't both send.
    const claimed = await prisma.articleFounderMention.updateMany({ where: { articleId, founderId: { in: ids }, notifiedAt: null }, data: { notifiedAt: new Date() } });
    if (claimed.count === 0) return 0;
    await prisma.founderNotification.createMany({
      data: ids.map((userId) => ({
        id: randomUUID(), userId, type: 'mention', title: 'You were tagged in a story',
        message: `“${title}” mentions you. You can read it, or remove your tag, from Content in your portal.`,
        link: '/founder/content#mentions',
      })),
    });
    return ids.length;
  } catch (err) {
    console.error('[article-mentions] notify failed:', err instanceof Error ? err.message : 'unknown error');
    return 0;
  }
}

/**
 * Takes one founder's tag out of an article's HTML: every link that is their tag (the staff editor's
 * data-mention-type="founder" with their id, or a link to /founders/<one of their handles> on our site) is replaced
 * by the words it wrapped. Everything else in the article is left exactly as it was.
 */
export function untagFounder(html: string, founderId: string, handles: string[]): string {
  const site = '(?:https?:\\/\\/(?:www\\.)?(?:udyaibase\\.com|aistartupimpact\\.com))?';
  const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const byHref = handles.length
    ? new RegExp(`\\shref\\s*=\\s*"${site}\\/founders\\/(?:${handles.map(esc).join('|')})\\/?(?:[?#][^"]*)?"`, 'i')
    : null;
  const byId = new RegExp(`\\sdata-mention-id\\s*=\\s*"${esc(founderId)}"`, 'i');
  const isFounderTag = /\sdata-mention-type\s*=\s*"founder"/i;
  return String(html ?? '').replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, (whole, inner: string) => {
    const open = whole.slice(0, whole.indexOf('>') + 1);
    const theirs = (isFounderTag.test(open) && byId.test(open)) || (byHref?.test(open) ?? false);
    return theirs ? inner : whole;
  });
}
