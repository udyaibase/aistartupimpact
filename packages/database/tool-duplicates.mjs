// Lists AI tools that look like the same product listed twice. READ ONLY: it changes nothing.
//
// Two listings are grouped when they share a website (same domain) or the same name once spaces,
// punctuation and an "AI" / ".io" ending are ignored. Each group is printed with the numbers that help
// decide which listing to keep, and the whole list is saved as a CSV file outside the project.
//
// Run it through scripts/tool-duplicates.sh, which asks for the connection string.
import { PrismaClient } from '@prisma/client';
import { writeFileSync } from 'node:fs';

const prisma = new PrismaClient();

const domainOf = (url) => {
  const d = String(url || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
  // Shared hosts are not a product's own website: two tools on them are not duplicates.
  return /(^|\.)(github\.com|apps\.apple\.com|play\.google\.com|chromewebstore\.google\.com|chrome\.google\.com|huggingface\.co|notion\.site|vercel\.app|netlify\.app|webflow\.io|framer\.website|linktr\.ee)$/.test(d) ? '' : d;
};
const nameKey = (name) => String(name || '').toLowerCase().replace(/\.(ai|io|app|co|com)\b/g, '').replace(/\bai\b/g, '').replace(/[^a-z0-9]/g, '');

try {
  // One read-only transaction: even a mistake in this file could not write to the database.
  const [, rows] = await prisma.$transaction([
    prisma.$executeRawUnsafe('SET TRANSACTION READ ONLY'),
    prisma.$queryRaw`
      SELECT t.id, t.name, t.slug, t."websiteUrl", t.status::text AS status, t."claimStatus"::text AS claim,
             t."listingTier"::text AS tier, t."upvoteCount" AS upvotes, t."saveCount" AS saves, t."reviewCount" AS reviews,
             t.clicks, to_char(t."createdAt", 'YYYY-MM-DD') AS created, c.name AS category,
             (t."ownerId" IS NOT NULL) AS owned, length(t.description) AS "descLength",
             (t."logoUrl" IS NOT NULL AND t."logoUrl" <> '') AS "hasLogo"
      FROM "AiTool" t JOIN "ToolCategory" c ON c.id = t."categoryId"
      WHERE t."deletedAt" IS NULL`,
  ]);

  // Group by website and by name. A listing can link two groups that were separate until now (it shares a name with
  // one and a website with the other): those groups are joined into one.
  const groupOf = new Map();
  let groups = [];
  for (const t of rows) {
    const keys = [domainOf(t.websiteUrl) && `site:${domainOf(t.websiteUrl)}`, nameKey(t.name).length >= 3 && `name:${nameKey(t.name)}`].filter(Boolean);
    const found = [...new Set(keys.map((k) => groupOf.get(k)).filter(Boolean))];
    const g = found[0] ?? { tools: [], keys: new Set() };
    if (!found.length) groups.push(g);
    for (const other of found.slice(1)) {
      g.tools.push(...other.tools);
      for (const k of other.keys) { g.keys.add(k); groupOf.set(k, g); }
      groups = groups.filter((x) => x !== other);
    }
    g.tools.push(t);
    for (const k of keys) { g.keys.add(k); groupOf.set(k, g); }
  }
  const dupes = groups.filter((g) => g.tools.length > 1);
  for (const g of dupes) {
    const sites = new Set(g.tools.map((t) => domainOf(t.websiteUrl)).filter(Boolean));
    const names = new Set(g.tools.map((t) => nameKey(t.name)));
    g.reason = [sites.size < g.tools.length && sites.size > 0 && sites.size === 1 ? 'same website' : sites.size < g.tools.length ? 'shares a website' : '', names.size === 1 ? 'same name' : ''].filter(Boolean).join(' + ') || 'similar';
    // The listing with more behind it is the natural one to keep: an owner, a paid tier, then engagement, then age.
    const score = (t) => (t.owned ? 1e9 : 0) + (t.tier !== 'FREE' ? 1e8 : 0) + (t.status === 'APPROVED' ? 1e7 : 0) + Number(t.upvotes) * 50 + Number(t.saves) * 50 + Number(t.reviews) * 200 + Number(t.clicks) + (t.hasLogo ? 20 : 0) + Math.min(Number(t.descLength) / 50, 40);
    g.tools.sort((a, b) => score(b) - score(a) || a.created.localeCompare(b.created));
  }
  dupes.sort((a, b) => (a.reason.includes('website') ? 0 : 1) - (b.reason.includes('website') ? 0 : 1) || a.tools[0].name.localeCompare(b.tools[0].name));

  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['group', 'why', 'suggest', 'name', 'slug', 'website', 'category', 'status', 'claimed by owner', 'tier', 'upvotes', 'saves', 'reviews', 'clicks', 'created', 'id'].join(',')];
  dupes.forEach((g, i) => {
    console.log(`\n${i + 1}. ${g.reason}`);
    g.tools.forEach((t, k) => {
      const suggest = k === 0 ? 'KEEP  ' : 'remove';
      console.log(`   ${suggest}  ${t.name}  (/tools/${t.slug})  ${domainOf(t.websiteUrl) || t.websiteUrl}`);
      console.log(`           ${t.category} · ${t.status}${t.owned ? ' · has an owner' : ''}${t.tier !== 'FREE' ? ` · ${t.tier}` : ''} · ${t.upvotes} upvotes · ${t.saves} saves · ${t.reviews} reviews · ${t.clicks} clicks · added ${t.created}`);
      lines.push([i + 1, g.reason, suggest.trim(), t.name, t.slug, t.websiteUrl, t.category, t.status, t.owned ? 'yes' : 'no', t.tier, t.upvotes, t.saves, t.reviews, t.clicks, t.created, t.id].map(cell).join(','));
    });
  });

  const out = process.env.DUPLICATES_OUT || `${process.env.HOME}/udyaibase-tool-duplicates.csv`;
  writeFileSync(out, `${lines.join('\n')}\n`);
  console.log(`\n${rows.length} tools read. ${dupes.length} groups look like duplicates (${dupes.reduce((n, g) => n + g.tools.length - 1, 0)} listings could be removed).`);
  console.log(`Saved to ${out}`);
  console.log('Nothing was changed. "KEEP" and "remove" are suggestions only: please check each group.');
} finally {
  await prisma.$disconnect();
}
