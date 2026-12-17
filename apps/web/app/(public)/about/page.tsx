import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { prisma } from '@udyaibase/database';
import { Briefcase, Building2, CalendarDays, Landmark, Newspaper, TrendingUp, Wrench } from 'lucide-react';
import { jsonLd } from '@/lib/json-ld';
import { getSeoConfig } from '@/lib/seo-config';
import { getBrandConfig } from '@/lib/brand';

// Live counts (visitors, subscribers, listings) refresh hourly instead of only on deploy.
export const revalidate = 3600;

/** One number for every mention on this page. */
const LINKEDIN_FOLLOWERS = '50K+';
const LINKEDIN_URL = 'https://www.linkedin.com/company/udyaibase';

const PAGE_TITLE = "About Udyaibase — India's AI Startup Ecosystem Platform";
const PAGE_DESCRIPTION =
  "Udyaibase is India's AI startup platform — founder stories, startup and AI tool directories, funding rounds and events in one place.";

// A page's openGraph/twitter objects replace the layout's rather than merging, so every field is set here.
export async function generateMetadata(): Promise<Metadata> {
  const [seo, brand] = await Promise.all([getSeoConfig(), getBrandConfig()]);
  const siteName = seo.metaTitle.split(/\s[–—|-]\s/)[0]?.trim() || 'Udyaibase';
  const ogImage = brand.ogImage || '/og-image.webp';
  return {
    title: { absolute: PAGE_TITLE },
    description: PAGE_DESCRIPTION,
    alternates: { canonical: '/about' },
    openGraph: {
      title: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      url: `${seo.canonicalDomain}/about`,
      siteName,
      type: 'website',
      locale: 'en_IN',
      images: [{ url: ogImage, ...(brand.ogImage ? {} : { width: 2250, height: 1181 }), alt: PAGE_TITLE }],
    },
    twitter: {
      card: 'summary_large_image',
      site: seo.twitterHandle,
      creator: seo.twitterHandle,
      title: PAGE_TITLE,
      description: PAGE_DESCRIPTION,
      images: [ogImage],
    },
  };
}

// ── Fetch live counts from DB ─────────────────────────────────────────────────
async function getLiveCounts() {
  try {
    const [startups, tools, subscribers, funding] = await Promise.all([
      prisma.startup.count({ where: { isApproved: true, deletedAt: null } }),
      prisma.aiTool.count({ where: { status: 'APPROVED' } }),
      prisma.newsletterSubscriber.count({ where: { isActive: true } }),
      // Same total as the funding dashboard (rounds of non-deleted startups); amountUsd is stored in cents.
      prisma.fundingRound.aggregate({ _sum: { amountUsd: true }, where: { Startup: { deletedAt: null } } }),
    ]);
    const fundingUsd = Number(funding._sum.amountUsd ?? BigInt(0)) / 100;
    return { startups, tools, subscribers, fundingUsd };
  } catch {
    // Graceful fallback — never break the page
    return { startups: 0, tools: 0, subscribers: 0, fundingUsd: 0 };
  }
}

// ── Format number display ─────────────────────────────────────────────────────
function fmt(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K+`;
  return n > 0 ? `${n}+` : '—';
}

/** Exact counts read better for directories (780+), rounded down so the "+" stays true. */
function countPlus(n: number): string {
  return n > 0 ? `${n.toLocaleString('en-IN')}+` : '—';
}

/** US$ total, rounded down so the "+" stays true: $53B+, $850M+. */
function usdPlus(dollars: number): string {
  if (dollars >= 1e9) return `$${Math.floor(dollars / 1e9)}B+`;
  if (dollars >= 1e6) return `$${Math.floor(dollars / 1e6)}M+`;
  return '—';
}

// ── Static content ────────────────────────────────────────────────────────────
// The page follows the "About" design (desktop and mobile). Layout, sizes, spacing and the red accent are the
// design's; the body colours and the type are the site's own (Sora for headings and numerals, Plus Jakarta Sans for
// text), so it sits on the same background as every other page.
const THEME = [
  '[--ab-surface:#FFFFFF] [--ab-inner:#F9FAFB] [--ab-border:#E5E7EB] [--ab-strong:#D1D5DB] [--ab-text:#111827] [--ab-muted:#4B5563] [--ab-faint:#6B7280]',
  '[--ab-accent:#B4121D] [--ab-button:#A80F14] [--ab-tint:#FBEBEC] [--ab-ok:#11733F] [--ab-ok-tint:#E3F4EA] [--ab-glow:0_16px_40px_rgba(168,15,20,0.18)]',
  'dark:[--ab-surface:#111827] dark:[--ab-inner:#0B1120] dark:[--ab-border:#1F2937] dark:[--ab-strong:#374151] dark:[--ab-text:#FFFFFF] dark:[--ab-muted:#9CA3AF] dark:[--ab-faint:#9CA3AF]',
  'dark:[--ab-accent:#FF5A63] dark:[--ab-button:#E11D2A] dark:[--ab-tint:#2A1419] dark:[--ab-ok:#4ADE80] dark:[--ab-ok-tint:#12261A] dark:[--ab-glow:0_16px_40px_rgba(225,29,42,0.3)]',
].join(' ');

const B = 'border-[color:var(--ab-border)]';
const MUTED = 'text-[color:var(--ab-muted)]';
const FAINT = 'text-[color:var(--ab-faint)]';
const ACCENT = 'text-[color:var(--ab-accent)]';
const KICKER = 'text-[11px] font-bold uppercase tracking-[0.12em] md:text-xs';
const H2 = 'font-sora font-bold tracking-[-0.02em] text-[30px] leading-[1.08] md:text-[40px] lg:text-[46px] lg:leading-[1.05]';
const BTN = 'inline-flex h-12 items-center justify-center rounded-full px-6 text-[15px] font-bold transition-opacity hover:opacity-90';
const BTN_PRIMARY = `${BTN} bg-[var(--ab-button)] text-white`;
const BTN_GHOST = `${BTN} border border-[color:var(--ab-strong)] text-[color:var(--ab-text)] hover:bg-[var(--ab-inner)]`;

const products = [
  { icon: Newspaper, title: 'News & Stories', desc: 'Coverage and founder stories, tagged to the startup.', href: '/stories' },
  { icon: Wrench, title: 'AI Tools', desc: 'The products a startup builds, listed and reviewed.', href: '/tools' },
  { icon: Landmark, title: 'India AI Hub', desc: 'Ecosystem news and context around the company.', href: '/india-ai' },
  { icon: Briefcase, title: 'AI Jobs', desc: 'Open roles, hired through the built-in ATS.', href: '/jobs' },
  { icon: TrendingUp, title: 'Funding Dashboard', desc: 'Every round, with amount, stage and investors.', href: '/funding' },
  { icon: CalendarDays, title: 'Events Platform', desc: 'Events the startup hosts, attends or speaks at.', href: '/events' },
];
// Desktop: three on the left, three on the right of the profile card, in this order (as in the design).
const LEFT = [0, 2, 4];
const RIGHT = [1, 3, 5];

const steps = [
  { title: 'Founder signs up', desc: 'Create a free founder account.' },
  { title: 'Verify the domain', desc: 'Confirm it with your work email, or one DNS record.' },
  { title: 'Startup verified', desc: 'Your profile gets the verified badge.' },
  { title: 'Everything opens', desc: 'Every product unlocks under one login.' },
];

const principles = [
  { title: 'Visibility for the overlooked', desc: 'We surface the startups that crowded global platforms miss. The quality of the work matters more than the size of the marketing budget.' },
  { title: 'Editorial independence', desc: 'No pay-to-play listings. No sponsored reviews dressed up as coverage. No startup earns a better spot by paying for it.' },
  { title: 'Founder-first', desc: 'We build for the people building. The founder figuring out their next move matters as much as the investor writing the cheque.' },
  { title: 'Open and accessible', desc: 'Core content stays free. Directories, stories and the funding dashboard aren’t paywalled, because a more visible ecosystem is a stronger one.' },
];

/** A product tile in the ecosystem diagram. `side` sets which way it faces the profile card. */
function ProductTile({ item, side }: { item: (typeof products)[number]; side: 'left' | 'right' }) {
  const Icon = item.icon;
  const icon = (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ab-tint)]" aria-hidden="true">
      <Icon className={`h-5 w-5 ${ACCENT}`} strokeWidth={1.8} />
    </span>
  );
  return (
    <Link href={item.href} className={`group flex items-center gap-3.5 rounded-[20px] border ${B} bg-[var(--ab-inner)] p-[18px] transition-colors hover:border-[color:var(--ab-strong)] ${side === 'left' ? 'justify-end text-right' : 'justify-start text-left'}`}>
      {side === 'right' && icon}
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-base font-bold">{item.title}</span>
        <span className={`text-[13px] leading-[1.5] ${MUTED}`}>{item.desc}</span>
      </span>
      {side === 'left' && icon}
    </Link>
  );
}

/** The dashed line and dot that join a product tile to the profile card. */
function Connector({ side }: { side: 'left' | 'right' }) {
  const line = <span className="h-0 flex-1 border-t-[1.5px] border-dashed border-[color:var(--ab-strong)]" />;
  const dot = <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--ab-accent)]" />;
  return <div aria-hidden="true" className="flex items-center">{side === 'left' ? <>{line}{dot}</> : <>{dot}{line}</>}</div>;
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default async function AboutPage() {
  const counts = await getLiveCounts();

  // Live numbers from the site's own data; the LinkedIn figure is the one stated across the site.
  const stats = [
    { value: countPlus(counts.startups), label: 'AI startups listed', short: 'AI startups', href: '/startups' },
    { value: countPlus(counts.tools), label: 'AI tools reviewed', short: 'AI tools', href: '/tools' },
    { value: usdPlus(counts.fundingUsd), label: 'Funding tracked', short: 'Funding tracked', href: '/funding' },
    { value: LINKEDIN_FOLLOWERS, label: 'LinkedIn community', short: 'LinkedIn', href: LINKEDIN_URL, accent: true },
  ];

  const aboutSchema = {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    name: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: 'https://udyaibase.com/about',
    about: {
      '@type': 'Organization',
      name: 'Udyaibase Technologies Private Limited',
      alternateName: 'Udyaibase',
      url: 'https://udyaibase.com',
      sameAs: [LINKEDIN_URL],
      founder: { '@type': 'Person', name: 'Lahori Venkatesh' },
    },
    mainEntity: {
      '@type': 'Person',
      name: 'Lahori Venkatesh',
      jobTitle: 'Founder & Director',
      image: 'https://udyaibase.com/founder-venkatesh.png',
      worksFor: { '@type': 'Organization', name: 'Udyaibase Technologies Private Limited', url: 'https://udyaibase.com' },
      alumniOf: { '@type': 'CollegeOrUniversity', name: 'Malaviya National Institute of Technology Jaipur', alternateName: 'MNIT Jaipur' },
    },
  };

  return (
    // The (public) layout already provides <main>.
    <div className={`${THEME} overflow-x-clip font-jakarta text-[color:var(--ab-text)]`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(aboutSchema) }} />

      <div className="mx-auto max-w-[1160px] px-5 md:px-6">

        {/* ── Hero ─────────────────────────────────────────── */}
        <section aria-labelledby="about-hero-heading" className="flex flex-col gap-[22px] pb-10 pt-12 md:gap-7 md:pb-20 md:pt-20 lg:pt-24">
          <p className={`text-[13px] font-semibold tracking-[0.02em] ${FAINT}`}>About Udyaibase</p>
          <h1 id="about-hero-heading" className="max-w-[980px] font-sora text-[38px] font-bold leading-[1.04] tracking-[-0.025em] md:text-[56px] lg:text-[68px] lg:leading-[1.02]">
            One place to track <span className={ACCENT}>India’s AI startup ecosystem.</span>
          </h1>
          <div className="flex flex-col gap-6 md:flex-row md:flex-wrap md:items-end md:justify-between md:gap-8">
            <p className={`max-w-[560px] text-base leading-[1.6] md:text-[19px] ${MUTED}`}>
              Founder stories, startups, AI tools, jobs, funding and events, connected in one independent platform, so India’s AI startups get the visibility they deserve.
            </p>
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Link href="/startups" className={BTN_PRIMARY}>Explore AI startups →</Link>
              <Link href="/partner" className={BTN_GHOST}>Partner with us</Link>
            </div>
          </div>
          <ul className={`mt-2 grid grid-cols-1 border-t ${B} md:mt-6 md:grid-cols-3`}>
            {[
              ['DPIIT-recognised', 'Startup India programme'],
              ['Independent & free to use', 'No pay-to-play listings'],
              [`${LINKEDIN_FOLLOWERS} LinkedIn community`, 'Founders, investors, operators'],
            ].map(([title, sub], i) => (
              <li key={title} className={`flex flex-col gap-1 py-4 md:py-0 md:pt-5 ${i > 0 ? `border-t md:border-l md:border-t-0 md:pl-5 ${B}` : ''} md:pr-5`}>
                <span className="text-[15px] font-bold">{title}</span>
                <span className={`text-sm ${MUTED}`}>{sub}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* ── Vision and mission ───────────────────────────── */}
        <section className={`grid grid-cols-1 border-y ${B} md:grid-cols-2`}>
          {[
            { n: '01', label: 'Vision', title: 'Give every AI startup the visibility it deserves.', body: 'Great Indian AI startups get buried on crowded global platforms. We believe great work shouldn’t depend on who shouts the loudest, so we surface it.' },
            { n: '02', label: 'Mission', title: 'Bring the whole ecosystem into one place.', body: 'Who’s raising, who’s hiring, which tools work: today it’s scattered across a dozen sites. We connect it, free to access, so founders and investors see the full picture in one visit.' },
          ].map((b, i) => (
            <div key={b.n} className={`flex flex-col gap-[18px] py-9 md:py-14 ${i === 0 ? 'md:pr-12' : `border-t md:border-l md:border-t-0 md:pl-12 ${B}`}`}>
              <p className={`${KICKER} ${ACCENT}`}>{b.n} — {b.label}</p>
              <h2 className="font-sora text-[26px] font-bold leading-[1.12] tracking-[-0.02em] md:text-[32px]">{b.title}</h2>
              <p className={`text-base leading-[1.7] ${MUTED}`}>{b.body}</p>
            </div>
          ))}
        </section>

        {/* ── The ecosystem ────────────────────────────────── */}
        <section aria-labelledby="ecosystem-heading" className="flex flex-col gap-8 py-12 md:gap-14 md:py-24 lg:py-28">
          <div className="flex flex-col gap-5 md:flex-row md:flex-wrap md:items-end md:justify-between md:gap-6">
            <div className="flex max-w-[640px] flex-col gap-4">
              <p className={`${KICKER} ${FAINT}`}>The ecosystem</p>
              <h2 id="ecosystem-heading" className={H2}>Six products. <span className={ACCENT}>One startup profile</span> at the centre.</h2>
            </div>
            <p className={`max-w-[380px] text-base leading-[1.65] ${MUTED}`}>Everything on Udyaibase links back to a startup’s profile, so news, tools, jobs, funding and events all add up.</p>
          </div>

          {/* Wide screens: the diagram. Three products each side, joined to the profile card in the middle. */}
          <div className={`hidden rounded-[32px] border ${B} bg-[var(--ab-surface)] p-10 lg:grid lg:grid-cols-[minmax(0,1fr)_56px_minmax(0,300px)_56px_minmax(0,1fr)] lg:grid-rows-3 lg:gap-y-4`}>
            {LEFT.map((idx, row) => (
              <div key={`l${idx}`} className="contents">
                <div style={{ gridColumn: 1, gridRow: row + 1 }}><ProductTile item={products[idx]} side="left" /></div>
                <div style={{ gridColumn: 2, gridRow: row + 1 }} className="flex items-center"><div className="flex-1"><Connector side="left" /></div></div>
              </div>
            ))}
            {RIGHT.map((idx, row) => (
              <div key={`r${idx}`} className="contents">
                <div style={{ gridColumn: 4, gridRow: row + 1 }} className="flex items-center"><div className="flex-1"><Connector side="right" /></div></div>
                <div style={{ gridColumn: 5, gridRow: row + 1 }}><ProductTile item={products[idx]} side="right" /></div>
              </div>
            ))}
            <div style={{ gridColumn: 3, gridRow: '1 / span 3' }} className="flex flex-col gap-3.5 self-center rounded-3xl border border-[color:var(--ab-strong)] bg-[var(--ab-surface)] p-5 shadow-[var(--ab-glow)]">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[var(--ab-button)]" aria-hidden="true"><Building2 className="h-[22px] w-[22px] text-white" strokeWidth={1.8} /></span>
                <span className="flex flex-col gap-[3px]">
                  <span className="text-[17px] font-extrabold">Startup Profile</span>
                  <span className="self-start rounded-full bg-[var(--ab-ok-tint)] px-2 py-[3px] text-[11px] font-bold text-[color:var(--ab-ok)]">✓ Verified</span>
                </span>
              </div>
              <ul className="flex flex-col">
                {products.map((item) => (
                  <li key={item.title} className={`flex items-center gap-2.5 border-t py-2.5 ${B}`}>
                    <item.icon className={`h-4 w-4 shrink-0 ${ACCENT}`} strokeWidth={1.8} aria-hidden="true" />
                    <span className="flex-1 text-[13px] font-semibold">{item.title}</span>
                    <span className="text-[11px] font-bold text-[color:var(--ab-ok)]">Linked</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Phones and tablets: the same picture, made to fit one screen. The profile card on top, a short link
              down from it, then the six products as a grid of small tiles (two across, three on tablets), so all
              six are in view together. */}
          <div className={`rounded-3xl border bg-[var(--ab-surface)] p-3.5 sm:p-5 lg:hidden ${B}`}>
            <div className="flex items-center gap-3 rounded-2xl bg-[var(--ab-button)] p-3.5 text-white shadow-[var(--ab-glow)]">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15" aria-hidden="true"><Building2 className="h-5 w-5" strokeWidth={1.8} /></span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-base font-extrabold leading-tight">Startup Profile</span>
                <span className="text-xs text-white/80">All six link back here</span>
              </span>
              <span className="shrink-0 rounded-full bg-white/15 px-2 py-[3px] text-[11px] font-bold">✓ Verified</span>
            </div>
            <div aria-hidden="true" className="flex flex-col items-center">
              <span className="h-4 border-l-[1.5px] border-dashed border-[color:var(--ab-strong)]" />
              <span className="h-2 w-2 rounded-full bg-[var(--ab-accent)]" />
              <span className="h-2.5 border-l-[1.5px] border-dashed border-[color:var(--ab-strong)]" />
            </div>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5">
              {products.map((item) => (
                <li key={item.title}>
                  <Link href={item.href} className={`flex h-full flex-col gap-2 rounded-2xl border bg-[var(--ab-inner)] p-3 ${B}`}>
                    <span className="flex items-center justify-between">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--ab-tint)]" aria-hidden="true"><item.icon className={`h-4 w-4 ${ACCENT}`} strokeWidth={1.8} /></span>
                      <span className="text-[10px] font-bold text-[color:var(--ab-ok)]">Linked</span>
                    </span>
                    <span className="text-sm font-bold leading-tight">{item.title}</span>
                    <span className={`text-xs leading-[1.45] ${MUTED}`}>{item.desc}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className={`grid grid-cols-2 overflow-hidden rounded-[20px] border ${B} md:grid-cols-4`}>
            {[['Tracxn', 'Data'], ['Crunchbase', 'Profiles'], ['Naukri', 'Jobs']].map(([name, what], i) => (
              <div key={name} className={`flex flex-col gap-1 px-[22px] py-[18px] ${i > 0 ? `border-l ${B}` : ''} ${i === 2 ? `border-l-0 border-t md:border-l md:border-t-0 ${B}` : ''}`}>
                <span className={`text-xs ${FAINT}`}>{name}</span>
                <span className={`text-[15px] font-semibold ${MUTED}`}>{what}</span>
              </div>
            ))}
            <div className="flex flex-col gap-1 bg-[var(--ab-button)] px-[22px] py-[18px] text-white">
              <span className="text-xs text-[#FFD5D7]">Udyaibase</span>
              <span className="text-[15px] font-extrabold">All of it, connected</span>
            </div>
          </div>
        </section>

        {/* ── How it works ─────────────────────────────────── */}
        <section aria-labelledby="how-heading" className={`flex flex-col gap-7 border-t py-12 md:gap-12 md:py-24 ${B}`}>
          <div className="flex flex-col gap-5 md:flex-row md:flex-wrap md:items-end md:justify-between md:gap-6">
            <div className="flex max-w-[620px] flex-col gap-4">
              <p className={`${KICKER} ${FAINT}`}>How it works</p>
              <h2 id="how-heading" className={H2}>One verification. <span className={ACCENT}>Everything unlocks.</span></h2>
            </div>
            <p className={`max-w-[380px] text-base leading-[1.65] ${MUTED}`}>Prove you run the startup once, then hire, host, publish and track from a single account.</p>
          </div>
          <ol className={`grid grid-cols-1 border-t ${B} md:grid-cols-4`}>
            {steps.map((step, i) => (
              <li key={step.title} className={`flex gap-4 py-3.5 md:flex-col md:gap-2.5 md:py-0 md:pt-6 ${i > 0 ? `border-t md:border-l md:border-t-0 md:pl-6 ${B}` : ''} md:pr-6`}>
                <span className={`w-7 shrink-0 font-sora text-[26px] font-bold leading-none md:w-auto md:text-[32px] ${ACCENT}`}>{i + 1}</span>
                <span className="flex flex-col gap-0.5 md:gap-2.5">
                  <span className="text-[15px] font-bold md:text-base">{step.title}</span>
                  <span className={`text-[13px] leading-[1.55] md:text-sm ${MUTED}`}>{step.desc}</span>
                </span>
              </li>
            ))}
          </ol>
          <ul className="flex flex-wrap items-center gap-2">
            <li className={`mr-2 text-[13px] font-semibold ${FAINT}`}>What unlocks</li>
            {['Post jobs', 'Host events', 'Publish stories', 'Submit tools', 'Track funding'].map((t) => (
              <li key={t} className={`rounded-full border px-3.5 py-2 text-[13px] font-semibold ${B}`}>{t}</li>
            ))}
          </ul>
        </section>

        {/* ── Numbers ──────────────────────────────────────── */}
        <section aria-label="Udyaibase in numbers" className={`grid grid-cols-2 border-y ${B} md:grid-cols-4`}>
          {stats.map((st, i) => (
            <Link key={st.label} href={st.href} {...(st.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className={`group flex flex-col gap-0.5 py-5 md:gap-1.5 md:py-10 ${i % 2 === 1 ? `border-l pl-5 ${B}` : ''} ${i >= 2 ? `border-t md:border-t-0 ${B}` : ''} ${i > 0 ? `md:border-l md:pl-6 ${B}` : ''} md:pr-6`}>
              <span className={`font-sora text-[34px] font-bold leading-none tracking-[-0.02em] md:text-[44px] lg:text-[52px] ${st.accent ? ACCENT : ''}`}>{st.value}</span>
              <span className={`text-[13px] md:text-sm ${MUTED} group-hover:text-[color:var(--ab-text)]`}><span className="md:hidden">{st.short}</span><span className="hidden md:inline">{st.label}</span></span>
            </Link>
          ))}
        </section>

        {/* ── Principles ───────────────────────────────────── */}
        <section aria-labelledby="principles-heading" className="flex flex-col gap-6 py-12 md:flex-row md:flex-wrap md:gap-16 md:pb-24 md:pt-28">
          <div className="flex flex-col gap-4 md:flex-[1_1_300px]">
            <p className={`${KICKER} ${FAINT}`}>Our principles</p>
            <h2 id="principles-heading" className={H2}>What we <br className="hidden md:block" /><span className={ACCENT}>stand for.</span></h2>
          </div>
          <ul className="grid grid-cols-1 md:flex-[2_1_600px] md:grid-cols-2 md:gap-x-12">
            {principles.map((pr, i) => (
              <li key={pr.title} className={`flex flex-col gap-2 border-t py-4 md:gap-2.5 md:pb-8 md:pt-6 ${B}`}>
                <span className={`text-[13px] font-bold ${ACCENT}`}>{String(i + 1).padStart(2, '0')}</span>
                <span className="text-base font-bold md:text-lg">{pr.title}</span>
                <span className={`text-sm leading-[1.65] md:text-[15px] ${MUTED}`}>{pr.desc}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* ── DPIIT recognition ────────────────────────────── */}
        <section aria-label="DPIIT recognition" className={`flex flex-col gap-4 rounded-[20px] border bg-[var(--ab-surface)] p-5 md:flex-row md:flex-wrap md:items-center md:gap-8 md:rounded-3xl md:px-8 md:py-7 ${B}`}>
          {/* Official DPIIT / Startup India mark. The file has wide white margins, so the tile crops them. */}
          <div className={`relative h-[72px] w-[160px] shrink-0 overflow-hidden rounded-[14px] border bg-white ${B}`}>
            <Image src="/startup-india.png" alt="DPIIT #startupindia — Government of India" fill sizes="160px" className="object-cover scale-[1.12]" />
          </div>
          <div className="flex flex-col gap-1.5 md:flex-[1_1_380px]">
            <span className="text-base font-extrabold md:text-lg">DPIIT-recognised startup</span>
            <span className={`text-sm leading-[1.6] md:text-[15px] ${MUTED}`}>Udyaibase Technologies Private Limited is recognised by the Department for Promotion of Industry and Internal Trade, Government of India, under the Startup India initiative.</span>
          </div>
          <div className={`flex flex-col gap-1 md:border-l md:pl-8 ${B}`}>
            <span className={`text-[11px] font-bold tracking-[0.12em] ${FAINT}`}>CIN</span>
            <span className="font-mono text-[13px] md:text-sm">U63122AP2026PTC128342</span>
          </div>
        </section>

        {/* ── The founder ──────────────────────────────────── */}
        <section aria-labelledby="founder-heading" className="flex flex-col gap-6 py-12 md:flex-row md:flex-wrap md:items-center md:gap-16 md:py-24 lg:py-28">
          <div className={`relative aspect-[4/5] w-full overflow-hidden rounded-3xl border bg-[var(--ab-surface)] md:flex-[0_1_380px] md:rounded-[28px] ${B}`}>
            <Image src="/founder-venkatesh.png" alt="Lahori Venkatesh — Founder & Director, Udyaibase" fill sizes="(min-width: 768px) 380px, 100vw" className="object-cover" />
          </div>
          <div className="flex min-w-0 flex-col gap-[18px] md:flex-[1_1_480px] md:gap-[22px]">
            <p className={`${KICKER} ${FAINT}`}>The founder</p>
            <h2 id="founder-heading" className="font-sora text-[34px] font-bold leading-none tracking-[-0.02em] md:text-[48px]">Lahori Venkatesh</h2>
            <ul className="flex flex-wrap gap-2">
              <li className={`rounded-full bg-[var(--ab-tint)] px-3 py-[7px] text-[13px] font-semibold ${ACCENT}`}>Founder &amp; Director, Udyaibase</li>
              <li className={`rounded-full border px-3 py-[7px] text-[13px] font-semibold ${B} ${MUTED}`}>MNIT Jaipur</li>
            </ul>
            <p className={`text-base leading-[1.7] md:text-[17px] ${MUTED}`}>Lahori Venkatesh is the Founder &amp; Director of Udyaibase, India’s AI startup media and ecosystem platform, dedicated to showcasing AI startups, founders, AI tools, industry news, funding and events.</p>
            <p className={`text-base leading-[1.7] md:text-[17px] ${MUTED}`}>A graduate of Malaviya National Institute of Technology (MNIT) Jaipur, he is building the go-to platform for India’s AI ecosystem, helping AI companies increase visibility, build credibility and connect with customers, investors, partners and talent.</p>
            <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer" className={`self-start text-[15px] font-bold hover:underline ${ACCENT}`}>Follow Udyaibase on LinkedIn →</a>
          </div>
        </section>

        {/* ── Work with us ─────────────────────────────────── */}
        <section aria-labelledby="contact-heading" className={`mb-12 flex flex-col overflow-hidden rounded-3xl border bg-[var(--ab-surface)] md:mb-28 md:flex-row md:flex-wrap md:rounded-[32px] ${B}`}>
          <div className="flex flex-col justify-center gap-[18px] p-6 md:flex-[1_1_440px] md:gap-[22px] md:p-14">
            <p className={`${KICKER} ${ACCENT}`}>Work with us</p>
            <h2 id="contact-heading" className="scroll-mt-24 font-sora text-[28px] font-bold leading-[1.08] tracking-[-0.02em] md:text-[40px]">Let’s build India’s AI ecosystem, together.</h2>
            <p className={`text-base leading-[1.65] ${MUTED}`}>Partnerships, getting your startup featured, or a correction. We read every message.</p>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Link href="/contact" className={BTN_PRIMARY}>Contact us →</Link>
              <a href="mailto:contact@udyaibase.com" className={`${BTN_GHOST} font-semibold`}>contact@udyaibase.com</a>
            </div>
          </div>
          <ul className={`flex flex-col border-t md:flex-[1_1_400px] md:border-l md:border-t-0 ${B}`}>
            {[
              { title: 'Feature your startup', desc: `Get in front of our ${LINKEDIN_FOLLOWERS} LinkedIn followers: founders, investors and operators.`, href: '/feature-your-story' },
              { title: 'Partner with us', desc: 'Sponsorships, media partnerships or co-promotions.', href: '/partner' },
              { title: 'Share your story', desc: 'A founder with a story worth telling? Tell us what you’re building.', href: '/feature-your-story' },
            ].map((c, i) => (
              <li key={c.title} className={`flex flex-1 ${i > 0 ? `border-t ${B}` : ''}`}>
                <Link href={c.href} className="group flex flex-1 items-center gap-5 px-6 py-5 md:px-10 md:py-7">
                  <span className="flex flex-1 flex-col gap-1.5">
                    <span className="text-base font-bold md:text-lg">{c.title}</span>
                    <span className={`text-sm leading-[1.55] ${MUTED}`}>{c.desc}</span>
                  </span>
                  <span aria-hidden="true" className={`text-xl transition-transform group-hover:translate-x-1 ${ACCENT}`}>→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

      </div>
    </div>
  );
}
