import { PersonMark } from '@/components/ui/DefaultMarks';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { ArrowUpRight, BriefcaseBusiness, Building2, CalendarDays, ChevronRight, MapPin } from 'lucide-react';
import { jsonLd } from '@/lib/json-ld';
import { generateBreadcrumbSchema } from '@/lib/seo';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { articlePath, currentHandleFor, getPublicFounder, type PublicFounder } from '@/lib/founder/public-profile';
import { founderPath } from '@/lib/founder/handle';
import ProfileMenu from '@/components/founder/ProfileMenu';
import FounderVerified from '@/components/founder/FounderVerified';
import FounderLinks from '@/components/founder/FounderLinks';
import BrowseSignupPrompt from '@/components/auth/BrowseSignupPrompt';
import { OPEN_TO } from '@/lib/founder/handle';

export const revalidate = 300;

// Built on first visit and then cached; refreshed when the founder saves.
export async function generateStaticParams() {
  return [];
}

const SITE_URL = 'https://udyaibase.com';

/** "Co-founder and CEO at Anuvaad" from whatever the founder filled in. */
function roleLine(f: PublicFounder): string {
  const at = f.startups[0]?.name || f.company || '';
  if (f.role && at) return `${f.role} at ${at}`;
  if (f.role) return f.role;
  return at ? `Founder at ${at}` : 'Founder';
}

function summary(f: PublicFounder): string {
  const text = (f.bio || f.headline || '').replace(/\s+/g, ' ').trim();
  if (text.length >= 50) return text.length > 158 ? `${text.slice(0, 155).trimEnd()}…` : text;
  const where = f.city ? ` in ${f.city}` : '';
  return `${f.name} is ${roleLine(f)}${where}. See their startups, AI tools and stories on Udyaibase.`.slice(0, 160);
}

export async function generateMetadata(props: { params: Promise<{ handle: string }> }): Promise<Metadata> {
  const { handle } = await props.params;
  const f = await getPublicFounder(handle);
  if (!f) return { title: 'Founder not found', robots: { index: false, follow: false } };
  const canonical = `${SITE_URL}${founderPath(f.handle)}`;
  const title = `${f.name}: ${roleLine(f)}`;
  const description = summary(f);
  return {
    title,
    description,
    alternates: { canonical },
    // A page with almost nothing on it stays out of search until the founder adds a headline or a few lines about themselves.
    robots: f.indexable ? undefined : { index: false, follow: true },
    openGraph: {
      title: `${f.name} | Udyaibase`,
      description,
      type: 'profile',
      url: canonical,
      images: f.avatar ? [{ url: f.avatar, width: 400, height: 400, alt: f.name }] : [{ url: '/og-image.webp', width: 2250, height: 1181 }],
    },
    twitter: { card: 'summary', title: `${f.name} | Udyaibase`, description },
  };
}

const formatDate = (d: string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

const TYPE_LABEL: Record<string, string> = { FOUNDER_STORY: 'Story', STARTUP_UPDATE: 'Update', NEWS: 'News', OPINION: 'Opinion' };
const STAGE_LABEL: Record<string, string> = {
  PRE_SEED: 'Pre-seed', SEED: 'Seed', SERIES_A: 'Series A', SERIES_B: 'Series B', SERIES_C: 'Series C', SERIES_D: 'Series D+',
  GROWTH: 'Growth', BOOTSTRAPPED: 'Bootstrapped', PUBLIC: 'Public', ACQUIRED: 'Acquired',
};
const stageLabel = (s: string | null) => (s ? STAGE_LABEL[s] ?? s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : null);

function Logo({ src, name, size }: { src: string | null; name: string; size: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 font-sora font-bold text-gray-500"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden
    >
      {src ? <Image src={src} alt="" width={size} height={size} sizes={`${size}px`} className="h-full w-full object-cover" /> : <PersonMark />}
    </span>
  );
}

const CARD = 'rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900';
const H2 = 'font-sora text-lg font-bold text-navy dark:text-white';

export default async function FounderPage(props: { params: Promise<{ handle: string }> }) {
  const { handle } = await props.params;
  const f = await getPublicFounder(handle);
  if (!f) {
    // An address the founder used before they changed it: send visitors (and search engines) to the new one.
    const moved = await currentHandleFor(handle);
    if (moved && moved !== handle && (await getPublicFounder(moved))) permanentRedirect(founderPath(moved));
    notFound();
  }

  const url = `${SITE_URL}${founderPath(f.handle)}`;
  const main = f.startups[0];
  const profileSchema = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': `${url}#profile`,
    url,
    dateModified: f.updatedAt ? new Date(f.updatedAt).toISOString() : undefined,
    mainEntity: {
      '@type': 'Person',
      '@id': `${url}#person`,
      name: f.name,
      alternateName: `@${f.handle}`,
      url,
      ...(f.headline || f.bio ? { description: f.bio || f.headline } : {}),
      ...(f.avatar ? { image: f.avatar } : {}),
      jobTitle: f.role || 'Founder',
      ...(f.city ? { homeLocation: { '@type': 'Place', name: f.city }, address: { '@type': 'PostalAddress', addressLocality: f.city, addressCountry: 'IN' } } : {}),
      ...(f.expertise.length ? { knowsAbout: f.expertise } : {}),
      ...(main
        ? { worksFor: { '@type': 'Organization', name: main.name, url: `${SITE_URL}/startups/${main.slug}`, ...(main.websiteUrl ? { sameAs: [main.websiteUrl] } : {}) } }
        : f.company ? { worksFor: { '@type': 'Organization', name: f.company } } : {}),
    },
  };
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: SITE_URL },
    { name: 'Founders', url: `${SITE_URL}/founders` },
    { name: f.name, url },
  ]);

  const initials = f.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  // Whether there are links at all. The links themselves (LinkedIn, X, GitHub, website) are NOT put in this page:
  // anything here can be collected in bulk by a script. <FounderLinks> asks for them afterwards, and the server gives
  // them to signed-in members only.
  const hasLinks = !!(f.linkedin || f.twitter || f.github || f.website);
  const openTo = f.openTo.filter((k): k is keyof typeof OPEN_TO => k in OPEN_TO);
  const firstName = f.name.split(/\s+/)[0];

  return (
    <div className="flat-cards max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 font-jakarta">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(profileSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema) }} />
      {/* Founder profiles are for members: a signed-out visitor gets the sign-up card over the page, at once. */}
      <BrowseSignupPrompt kind="founder" />

      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm text-gray-500 dark:text-gray-400 mb-4">
        <Link href="/" className="hover:text-brand">Home</Link>
        <ChevronRight className="w-3 h-3" aria-hidden />
        <Link href="/founders" className="hover:text-brand">Founders</Link>
        <ChevronRight className="w-3 h-3" aria-hidden />
        <span className="text-gray-700 dark:text-gray-200 truncate">{f.name}</span>
      </nav>

      {/* Who they are. A dark band with a faint grid, the photo sitting across its edge. The card itself doesn't clip,
          so the options menu can hang below it. */}
      <header className={CARD}>
        <div aria-hidden className="relative h-28 sm:h-40 overflow-hidden bg-[#0A0A0B]" style={{ borderTopLeftRadius: 11, borderTopRightRadius: 11 }}>
          <div className="absolute inset-0 opacity-[0.09] [background-image:linear-gradient(rgba(255,255,255,0.9)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.9)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
          <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
        </div>
        <div className="px-5 sm:px-7 pb-5 sm:pb-6">
          <div className="flex items-end justify-between gap-4">
            <span className="relative z-10 -mt-14 sm:-mt-[72px] flex h-28 w-28 sm:h-36 sm:w-36 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-white dark:border-gray-900 bg-gray-100 dark:bg-gray-800 font-sora text-4xl font-bold text-gray-500">
              {f.avatar
                ? <Image src={f.avatar} alt={`Photo of ${f.name}`} width={144} height={144} sizes="144px" priority referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                : <span aria-hidden>{initials}</span>}
            </span>
            <div className="mb-1"><ProfileMenu url={url} name={f.name} line={roleLine(f)} founderId={f.id} handle={f.handle} /></div>
          </div>

          <div className="mt-3">
            <h1 className="flex flex-wrap items-center gap-x-2 font-sora text-2xl sm:text-[28px] font-extrabold leading-tight text-navy dark:text-white">
              {f.name}
              {f.emailVerified && <FounderVerified name={firstName} size="lg" />}
            </h1>
            <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">@{f.handle}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] text-gray-800 dark:text-gray-200">
              <span className="font-semibold">{f.role || 'Founder'}</span>
              {main ? (
                <>
                  <span className="text-gray-500 dark:text-gray-400">at</span>
                  <Link href={`/startups/${main.slug}`} className="inline-flex items-center gap-1.5 font-semibold text-gray-900 dark:text-white hover:text-brand">
                    <Logo src={main.logoUrl} name={main.name} size={20} /> {main.name}
                  </Link>
                  {main.isVerified && <VerifiedBadge />}
                </>
              ) : f.company ? <><span className="text-gray-500 dark:text-gray-400">at</span><span className="font-semibold">{f.company}</span></> : null}
            </p>
            {f.headline && <p className="mt-2.5 max-w-2xl text-[17px] leading-snug text-gray-900 dark:text-gray-100">{f.headline}</p>}
            <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-gray-600 dark:text-gray-400">
              {f.city && <li className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" aria-hidden /> {f.city}, India</li>}
              {f.previousCompany && <li className="inline-flex items-center gap-1.5"><BriefcaseBusiness className="h-4 w-4" aria-hidden /> Previously at {f.previousCompany}</li>}
              {f.joinedYear && <li className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" aria-hidden /> On Udyaibase since {f.joinedYear}</li>}
            </ul>

            {hasLinks && <FounderLinks handle={f.handle} firstName={firstName} variant="icons" />}
          </div>
        </div>

      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* What they've built and written */}
        <div className="min-w-0 space-y-8">
          {f.bio && (
            <section aria-labelledby="about-title" className={`${CARD} p-5 sm:p-6`}>
              <h2 id="about-title" className={H2}>About {firstName}</h2>
              <p className="mt-3 text-[15px] leading-relaxed text-gray-700 dark:text-gray-300 whitespace-pre-line">{f.bio}</p>
            </section>
          )}

          {f.startups.length > 0 && (
            <section id="startups" aria-labelledby="startups-title" className="scroll-mt-24">
              <h2 id="startups-title" className={`${H2} mb-3`}>{f.startups.length === 1 ? 'Current startup' : 'Current startups'}</h2>
              <ul className="space-y-3">
                {f.startups.map((s) => (
                  <li key={s.slug}>
                    <Link href={`/startups/${s.slug}`} className={`${CARD} group flex items-center gap-4 p-4 sm:p-5 hover:border-gray-400 dark:hover:border-gray-600 transition-colors`}>
                      <Logo src={s.logoUrl} name={s.name} size={80} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-sora font-bold text-base text-navy dark:text-white group-hover:text-brand">{s.name}</span>
                          {s.isVerified && <VerifiedBadge />}
                          <span className="rounded bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 text-[11px] font-semibold text-gray-600 dark:text-gray-300">{s.mine ? (f.role || 'Founder') : 'Co-founder'}</span>
                        </span>
                        {s.tagline && <span className="mt-1 block text-sm text-gray-600 dark:text-gray-400 line-clamp-2">{s.tagline}</span>}
                        <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                          {s.category && <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" aria-hidden /> {s.category}</span>}
                          {s.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /> {s.city}</span>}
                          {stageLabel(s.stage) && <span>{stageLabel(s.stage)}</span>}
                          {s.foundedYear && <span>Founded {s.foundedYear}</span>}
                        </span>
                      </span>
                      <ArrowUpRight className="h-4 w-4 shrink-0 self-start text-gray-400 group-hover:text-brand" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {f.tools.length > 0 && (
            <section id="tools" aria-labelledby="tools-title" className="scroll-mt-24">
              <h2 id="tools-title" className={`${H2} mb-3`}>{f.tools.length === 1 ? 'AI tool' : 'AI tools'}</h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {f.tools.map((t) => (
                  <li key={t.slug}>
                    <Link href={`/tools/${t.slug}`} className={`${CARD} group flex h-full items-start gap-3 p-4 hover:border-gray-400 dark:hover:border-gray-600 transition-colors`}>
                      <Logo src={t.logoUrl} name={t.name} size={44} />
                      <span className="min-w-0">
                        <span className="block font-sora font-bold text-[15px] text-navy dark:text-white group-hover:text-brand truncate">{t.name}</span>
                        {t.tagline && <span className="mt-0.5 block text-sm text-gray-600 dark:text-gray-400 line-clamp-2">{t.tagline}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {f.posts.length > 0 && (
            <section id="posts" aria-labelledby="posts-title" className="scroll-mt-24">
              <h2 id="posts-title" className={`${H2} mb-3`}>Stories and updates</h2>
              <ul className={`${CARD} divide-y divide-gray-100 dark:divide-gray-800`}>
                {f.posts.map((p) => (
                  <li key={p.slug}>
                    <Link href={articlePath(p.type, p.slug)} className="group flex items-start gap-4 p-4">
                      <span className="min-w-0 flex-1">
                        <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                          {TYPE_LABEL[p.type] || 'Post'}{p.publishedAt ? ` · ${formatDate(p.publishedAt)}` : ''}{p.readTimeMinutes ? ` · ${p.readTimeMinutes} min read` : ''}
                        </span>
                        <span className="mt-1 block font-sora font-bold text-base text-navy dark:text-white group-hover:text-brand leading-snug">{p.title}</span>
                        {p.excerpt && <span className="mt-1 block text-sm text-gray-600 dark:text-gray-400 line-clamp-2">{p.excerpt}</span>}
                      </span>
                      {p.coverImage && (
                        <span className="hidden sm:block h-[72px] w-[108px] shrink-0 overflow-hidden rounded-md bg-gray-100 dark:bg-gray-800">
                          <Image src={p.coverImage} alt="" width={108} height={72} sizes="108px" className="h-full w-full object-cover" />
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {f.milestones.length > 0 && (
            <section aria-labelledby="milestones-title">
              <h2 id="milestones-title" className={`${H2} mb-3`}>Milestones</h2>
              <ol className={`${CARD} p-5 sm:p-6`}>
                {f.milestones.map((m, i) => (
                  <li key={m.id} className="relative flex gap-4 pb-5 last:pb-0">
                    {i < f.milestones.length - 1 && <span aria-hidden className="absolute left-[5px] top-4 bottom-0 w-px bg-gray-200 dark:bg-gray-800" />}
                    <span aria-hidden className="relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2 border-gray-900 dark:border-white bg-white dark:bg-gray-900" />
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold text-gray-900 dark:text-white">{m.title}</span>
                      <span className="mt-0.5 block text-sm text-gray-600 dark:text-gray-400">
                        <Link href={`/startups/${m.startupSlug}`} className="hover:text-brand">{m.startupName}</Link> · {formatDate(m.date)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {f.mentions.length > 0 && (
            <section id="mentions" aria-labelledby="mentions-title" className="scroll-mt-24">
              <h2 id="mentions-title" className={`${H2} mb-3`}>Mentioned in</h2>
              <ul className={`${CARD} divide-y divide-gray-100 dark:divide-gray-800`}>
                {f.mentions.map((a) => (
                  <li key={a.slug}>
                    <Link href={articlePath(a.type, a.slug)} className="group flex items-baseline justify-between gap-4 p-4">
                      <span className="font-semibold text-[15px] text-gray-900 dark:text-white group-hover:text-brand">{a.title}</span>
                      <span className="shrink-0 text-xs text-gray-500 dark:text-gray-400">{formatDate(a.publishedAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* What they welcome, what they know, and where to find them. The header already says who and where. */}
        <aside aria-label={`More about ${f.name}`} className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {openTo.length > 0 && (
            <div className={`${CARD} p-5`}>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Open to</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {openTo.map((k) => (
                  <li key={k} className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 dark:border-gray-700 px-2.5 py-1 text-[13px] font-medium text-gray-800 dark:text-gray-200">
                    <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-green-500" /> {OPEN_TO[k]}
                  </li>
                ))}
              </ul>
              {hasLinks && <p className="mt-3 text-[13px] text-gray-500 dark:text-gray-400">Reach {firstName} through the links on this page.</p>}
            </div>
          )}

          {f.expertise.length > 0 && (
            <div className={`${CARD} p-5`}>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Expertise</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {f.expertise.map((item) => (
                  <li key={item}>
                    <Link href={`/founders?topic=${encodeURIComponent(item)}`} rel="nofollow" className="inline-block rounded-full bg-gray-100 dark:bg-gray-800 px-3 py-1 text-[13px] font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700">{item}</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {hasLinks && <FounderLinks handle={f.handle} firstName={firstName} variant="list" cardClass={CARD} />}

          <p className="px-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            {firstName} wrote this profile and chooses what it shows. Email and phone are never published, and links are shown to signed-in members only.
          </p>
        </aside>
      </div>
    </div>
  );
}
