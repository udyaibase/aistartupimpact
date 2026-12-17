import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { cleanExpertise, founderPath, handleProblem, toHandle, EXPERTISE_MAX_ITEMS, HANDLE_MAX } from '@/lib/founder/handle';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('founder handles', () => {
  it('turns a name into a handle', () => {
    expect(toHandle('Asha Rao')).toBe('asha-rao');
    expect(toHandle('  Émile  O’Brien!! ')).toBe('emile-o-brien');
    expect(toHandle('---A__B---')).toBe('a-b');
    expect(toHandle('राज')).toBe('');
  });

  it('never ends in a hyphen after cutting to length', () => {
    const h = toHandle(`${'a'.repeat(HANDLE_MAX - 1)} bcd`);
    expect(h.length).toBeLessThanOrEqual(HANDLE_MAX);
    expect(h.endsWith('-')).toBe(false);
  });

  it('accepts ordinary handles and refuses bad ones', () => {
    expect(handleProblem('asha-rao')).toBeNull();
    expect(handleProblem('a1')).toMatch(/at least/);
    expect(handleProblem('a'.repeat(HANDLE_MAX + 1))).toMatch(/or fewer/);
    expect(handleProblem('Asha')).toMatch(/lower-case/);
    expect(handleProblem('asha--rao')).toMatch(/lower-case/);
    expect(handleProblem('-asha')).toMatch(/lower-case/);
    expect(handleProblem('asha/../admin')).toMatch(/lower-case/);
  });

  it('refuses words that would collide with pages or read as official', () => {
    for (const word of ['admin', 'sitemap', 'udyaibase', 'founders', 'support']) expect(handleProblem(word)).toMatch(/reserved/);
  });

  it('builds the public address', () => {
    expect(founderPath('asha-rao')).toBe('/founders/asha-rao');
  });

  it('cleans expertise: trims, drops duplicates and angle brackets, caps the count', () => {
    expect(cleanExpertise([' Speech  AI ', 'speech ai', '<b>NLP</b>', '', 42])).toEqual(['Speech AI', 'bNLP/b', '42']);
    expect(cleanExpertise(Array.from({ length: 20 }, (_, i) => `topic ${i}`))).toHaveLength(EXPERTISE_MAX_ITEMS);
    expect(cleanExpertise('not a list')).toEqual([]);
  });
});

describe('public founder page: who gets one, and what it may show', () => {
  const data = read('lib/founder/public-profile.ts');

  it('needs a live account with the public switch on', () => {
    expect(data).toMatch(/"deletedAt" IS NULL AND fu\."deactivatedAt" IS NULL AND fu\.status <> 'SUSPENDED'/);
    expect(data).toMatch(/public_profile FROM founder_settings/);
  });

  it('needs something public behind it', () => {
    expect(data).toMatch(/if \(!startups\.length && !tools\.length && !posts\.length\) return null/);
    expect(data).toMatch(/"isApproved" = true/);
    expect(data).toMatch(/status = 'PUBLISHED'/);
  });

  it('never reads contact or sign-in details', () => {
    for (const secret of ['email', 'phone', 'passwordHash', 'twoFactor', 'googleId']) {
      expect(data).not.toMatch(new RegExp(`fu\\.\\"?${secret}`));
    }
  });

  it('the page is canonical, has profile structured data and hides thin pages from search', () => {
    const page = read('app/(public)/founders/[handle]/page.tsx');
    expect(page).toMatch(/alternates: \{ canonical \}/);
    expect(page).toMatch(/'@type': 'ProfilePage'/);
    expect(page).toMatch(/'@type': 'Person'/);
    expect(page).toMatch(/f\.indexable \? undefined : \{ index: false, follow: true \}/);
    expect(page).toMatch(/permanentRedirect\(founderPath\(moved\)\)/);
  });

  it('the sitemap applies the same rules as the page', () => {
    const map = read('app/(public)/founders/sitemap.ts');
    expect(map).toMatch(/public_profile FROM founder_settings/);
    expect(map).toMatch(/"deactivatedAt" IS NULL AND fu\.status <> 'SUSPENDED'/);
    expect(read('app/robots.ts')).toMatch(/founders\/sitemap\.xml/);
  });

  it('old founder author addresses redirect instead of showing a page', () => {
    const page = read('app/(public)/authors/[slug]/page.tsx');
    expect(page).toMatch(/await founderRedirect\(params\.slug\)/);
  });
});

describe('saving the public profile', () => {
  const route = read('app/api/founder/public-profile/route.ts');

  it('is signed-in only and rate limited', () => {
    expect(route).toMatch(/founderApi\(\)/);
    expect(route).toMatch(/tooMany\(apiRateLimit/);
  });

  it('checks the handle, refuses one that is taken or kept for someone else, and keeps the old one', () => {
    expect(route).toMatch(/handleProblem\(handle\)/);
    // The "taken" rule now lives in one place, shared with the live check while typing.
    expect(route).toMatch(/await handleIsTaken\(handle, userId\)/);
    expect(read('lib/founder/assign-handle.ts')).toMatch(/kept\.founderId !== founderId/);
    expect(route).toMatch(/founderHandleHistory\.upsert/);
    expect(route).toMatch(/P2002/);
  });

  it('only ever writes to the signed-in founder', () => {
    expect(route).toMatch(/where: \{ id: userId \}/);
    expect(route).not.toMatch(/body\.id|input\.id|input\.userId/);
  });
});

describe('@ tags: founders, startups and tools', () => {
  it('a tag to our own profile pages is an ordinary internal link; every other link stays nofollow in a new tab', async () => {
    const { sanitizeStoryHtml } = await import('@/lib/sanitize');
    const out = sanitizeStoryHtml(
      '<p><a href="/founders/asha-rao" rel="x" target="_blank">Asha</a> <a href="/startups/karta">Karta</a> '
      + '<a href="/founders/asha-rao/../../admin">no</a> <a href="https://example.com">out</a> <a href="/founders/Asha">case</a></p>',
    );
    expect(out).toContain('<a href="/founders/asha-rao">Asha</a>');
    expect(out).toContain('<a href="/startups/karta">Karta</a>');
    expect(out).toContain('<a href="https://example.com" rel="noopener nofollow ugc" target="_blank">out</a>');
    expect(out).toMatch(/<a href="\/founders\/asha-rao\/\.\.\/\.\.\/admin" rel="noopener nofollow ugc" target="_blank">/);
    expect(out).toMatch(/<a href="\/founders\/Asha" rel="noopener nofollow ugc"/);
  });

  it('removing a tag unwraps only that founder’s links and leaves the rest of the article alone', async () => {
    const { untagFounder } = await import('@/lib/founder/untag');
    const html = '<p>With <a href="/founders/asha-rao">Asha Rao</a>, <a href="https://udyaibase.com/founders/old-asha/">Asha again</a>, '
      + '<a href="/founders/meera-k">Meera</a>, <a class="mention" data-mention-type="founder" data-mention-id="f1" href="/founders/x">@Asha</a>, '
      + '<a class="mention" data-mention-type="startup" data-mention-id="f1" href="/startups/karta">@Karta</a> and '
      + '<a href="https://evil.com/founders/asha-rao">elsewhere</a>.</p>';
    const out = untagFounder(html, 'f1', ['asha-rao', 'old-asha']);
    expect(out).toBe('<p>With Asha Rao, Asha again, <a href="/founders/meera-k">Meera</a>, @Asha, '
      + '<a class="mention" data-mention-type="startup" data-mention-id="f1" href="/startups/karta">@Karta</a> and '
      + '<a href="https://evil.com/founders/asha-rao">elsewhere</a>.</p>');
    expect(untagFounder('<p>plain</p>', 'f1', [])).toBe('<p>plain</p>');
  });

  it('the picker only offers things with a public page, never the founder themselves, and is signed-in only', () => {
    const route = read('app/api/founder/mentions/route.ts');
    expect(route).toMatch(/founderApi\(\)/);
    expect(route).toMatch(/tooMany\(apiRateLimit/);
    expect(route).toMatch(/fu\.id <> \$\{guard\.session\.userId\}/);
    expect(route).toMatch(/public_profile FROM founder_settings/);
    expect(route).toMatch(/"isApproved" = true/);
    expect(route).not.toMatch(/fu\.email|fu\.phone/);
  });

  it('a founder can only remove their own tag, and it stays removed', () => {
    const route = read('app/api/founder/mentions/[articleId]/route.ts');
    expect(route).toMatch(/articleId_founderId: \{ articleId, founderId: userId \}/);
    expect(route).toMatch(/removedAt: new Date\(\)/);
    const shared = read('../../packages/database/article-mentions.ts');
    // The sync never deletes or re-creates a row the founder removed, and never tags an article's own author.
    expect(shared).toMatch(/articleFounderMention\.deleteMany\(\{ where: \{ articleId, removedAt: null,/);
    expect(shared).toMatch(/skipDuplicates: true/);
    expect(shared).toMatch(/f\.id !== article\?\.founderAuthorId/);
  });

  it('tagged founders are told once, and only when the article is live', () => {
    const shared = read('../../packages/database/article-mentions.ts');
    expect(shared).toMatch(/article\.status !== 'PUBLISHED'/);
    expect(shared).toMatch(/notifiedAt: null/);
    expect(read('../admin/app/api/admin/content-review/[id]/route.ts')).toMatch(/notifyTaggedFounders\(params\.id\)/);
  });
});

describe('founders directory, take-down, reports and co-founder links', () => {
  it('a page our team took down is gone everywhere: page, directory, sitemap, picker and name links', () => {
    for (const file of [
      'lib/founder/public-profile.ts', 'app/(public)/founders/sitemap.ts', 'app/api/founder/mentions/route.ts',
      '../admin/app/api/mentions/route.ts', 'lib/db.ts', 'app/(public)/startups/[slug]/page.tsx',
    ]) expect(read(file), file).toMatch(/"profileHiddenAt" IS NULL/);
    expect(read('../../packages/database/article-mentions.ts')).toMatch(/profileHiddenAt: null/);
  });

  it('the directory has one indexable list; searches and filters are not indexed', () => {
    const page = read('app/(public)/founders/FoundersList.tsx');
    expect(page).toMatch(/robots: filtered \? \{ index: false, follow: true \} : undefined/);
    expect(page).toMatch(/canonical: `\$\{SITE_URL\}\$\{hrefFor\(\{ q: '', city: '', topic: '' \}, p\.pageNo\)\}`/);
    expect(page).toMatch(/'@type': 'ItemList'/);
    expect(page).toMatch(/method="get"/);
  });

  it('directory search treats % and _ as plain characters and bounds its input', () => {
    const data = read('lib/founder/public-profile.ts');
    expect(data).toMatch(/replace\(\/\[\\\\%_\]\/g/);
    expect(data).toMatch(/Math\.min\(500/);
  });

  it('a report about a person must name a real founder page, and its text is bounded', () => {
    const route = read('app/api/reports/route.ts');
    expect(route).toMatch(/kind === "FOUNDER"/);
    expect(route).toMatch(/founderUser\.findFirst/);
    expect(route).toMatch(/text\(description, 2000\)/);
    expect(route).toMatch(/humanCheckFailed/);
  });

  it('a co-founder link needs the owner, a listed name, and the invited person’s own confirmation', () => {
    const actions = read('app/founder/startups/cofounder-actions.ts');
    expect(actions).toMatch(/startup\.ownerId === userId \? startup : null/);
    // The person must be a line in the startup's own Founders list (chosen by place, so same names stay apart).
    expect(actions).toMatch(/linkableEntries\(entries, me\?\.name, openNow\)\.find\(\(e\) => e\.pos === Number\(posRaw\)\)/);
    expect(actions).toMatch(/normalizeEmail\(me\.email\) !== link\.toEmail/);
    expect(actions).toMatch(/where: \{ id: link\.id, status: 'PENDING' \}/);
    // The token is stored hashed, never as sent.
    expect(actions).toMatch(/tokenHash: hashToken\(token\)/);
    // Leaving only ever touches the signed-in founder's own link.
    expect(actions).toMatch(/where: \{ id: linkId, founderId: session\.userId, status: 'ACCEPTED' \}/);
  });

  it('deleting an account turns its tags back into plain text and clears its page details', () => {
    const erase = read('../../packages/database/founder-erasure.ts');
    expect(erase).toMatch(/untagFounder\(a\.content, founderId, handles\)/);
    expect(erase).toMatch(/articleFounderMention\.deleteMany\(\{ where: \{ founderId \} \}\)/);
    expect(erase).toMatch(/founderHandleHistory\.deleteMany/);
    expect(erase).toMatch(/handle: null, headline: null, city: null/);
  });

  it('only senior staff can take a page down, and it is written to the audit trail', () => {
    const action = read('../admin/app/(dashboard)/founders/[id]/actions.ts');
    expect(action).toMatch(/requireActionAuth\(\['SUPER_ADMIN', 'EDITOR_IN_CHIEF'\]\)[\s\S]*setFounderPageHidden\(founderId, hide, reason\)[\s\S]*logAuditEvent/);
    expect(read('../admin/app/api/admin/reports/[id]/route.ts')).toMatch(/founderAction === 'hide'/);
  });
});
