/**
 * Udyaibase's own careers page. The open roles come from the careers widget, the same embed employers put on their own
 * sites: roles are managed in the hiring portal (Website widget), and the widget adds each role's JobPosting data.
 */
import Link from 'next/link';
import Script from 'next/script';
import { ArrowRight, Check, ChevronRight, Mail } from 'lucide-react';

/** The careers widget for Udyaibase's own workspace. */
const WIDGET_ID = '13d7ad6d-48e3-5cf2-bd5f-cf14e2ff8274';
const CAREERS_EMAIL = 'careers@udyaibase.com';

const FACTS = [
  { label: 'Where', value: 'Remote, anywhere in India' },
  { label: 'Hours', value: 'Flexible, agreed with your lead' },
  { label: 'Roles', value: 'Internships and full-time' },
  { label: 'Interns get', value: 'Certificate and letter of recommendation' },
];

const PRINCIPLES = [
  {
    title: 'Your work goes live',
    body: 'Interns and full-time staff work on the same live product. What you build, write or design is used by founders, job seekers and readers across India.',
  },
  {
    title: 'You own an area',
    body: 'You get a clear piece of the product, such as a directory feature, a content series or a design flow, and you see it through from first draft to release.',
  },
  {
    title: 'You learn by shipping',
    body: 'Someone more experienced reviews your work before it goes out, so you get specific feedback on real tasks rather than a training course.',
  },
];

const OFFER = [
  'Remote work from anywhere in India',
  'Flexible hours, agreed with your lead',
  'Work that ships to real users every week',
  'Reviews from experienced engineers and editors',
  'Certificate and letter of recommendation for interns',
  'A close view of India’s AI startup ecosystem',
];

const STEPS = [
  { title: 'Apply', body: 'Pick a role and send your resume. It takes a few minutes.' },
  { title: 'Review', body: 'Someone on the team reads every application. Track its status from the link in your confirmation email.' },
  { title: 'Conversation', body: 'If it looks like a fit, we set up a short call about the role and the work you have done.' },
];

/** A page section: the heading sits in a narrow left column on desktop, the content on the right. */
function Section({ id, eyebrow, title, intro, children }: { id: string; eyebrow: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 border-t border-gray-200 dark:border-gray-800 py-12 sm:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-12">
        <div className="lg:col-span-4">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand">{eyebrow}</p>
          <h2 id={`${id}-h`} className="mt-2 font-sora font-bold text-2xl sm:text-[28px] leading-tight tracking-tight text-gray-900 dark:text-white">{title}</h2>
          {intro && <p className="mt-3 text-[15px] leading-relaxed text-gray-600 dark:text-gray-400">{intro}</p>}
        </div>
        <div className="lg:col-span-8">{children}</div>
      </div>
    </section>
  );
}

export default function CareersPage() {
  return (
    <div className="min-h-screen bg-white dark:bg-gray-950 font-jakarta">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="pt-4 sm:pt-8 flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
          <Link href="/" className="hover:text-gray-700 dark:hover:text-gray-200">Home</Link>
          <ChevronRight className="w-3 h-3" aria-hidden />
          <span className="text-gray-600 dark:text-gray-300">Careers</span>
        </nav>

        {/* Hero */}
        <header className="pt-6 sm:pt-10 pb-12 sm:pb-16 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-end">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand">Careers at Udyaibase</p>
            <h1 className="mt-3 font-sora font-extrabold text-[34px] leading-[1.1] sm:text-5xl lg:text-[56px] tracking-tight text-gray-900 dark:text-white">
              Help build the home of India&apos;s AI startups.
            </h1>
            <p className="mt-5 max-w-xl text-base sm:text-lg leading-relaxed text-gray-600 dark:text-gray-400">
              Udyaibase is where people follow India&apos;s AI startups: the directory, AI tools, founder stories, jobs and events.
              We are a small remote team, and many of our roles are open to students and early-career people.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <a href="#open-roles" className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-md bg-brand hover:bg-brand-600 text-white text-sm font-semibold transition-colors">
                View open roles <ArrowRight className="w-4 h-4" aria-hidden />
              </a>
              <Link href="/stories" className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-md border border-gray-300 dark:border-gray-700 text-sm font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors">
                See what we publish
              </Link>
            </div>
          </div>
          <dl className="lg:col-span-5 rounded-lg border border-gray-200 dark:border-gray-800 divide-y divide-gray-200 dark:divide-gray-800">
            {FACTS.map((f) => (
              <div key={f.label} className="flex items-baseline justify-between gap-4 px-5 py-3.5">
                <dt className="text-sm text-gray-500 dark:text-gray-400">{f.label}</dt>
                <dd className="text-sm font-medium text-right text-gray-900 dark:text-white">{f.value}</dd>
              </div>
            ))}
          </dl>
        </header>

        {/* Open roles: centred and full width, since this is what most visitors came for. */}
        <section id="open-roles" aria-labelledby="open-roles-h" className="scroll-mt-24 border-t border-gray-200 dark:border-gray-800 py-12 sm:py-16">
          <div className="max-w-2xl mx-auto text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand">Open roles</p>
            <h2 id="open-roles-h" className="mt-2 font-sora font-bold text-2xl sm:text-[32px] leading-tight tracking-tight text-gray-900 dark:text-white">Find your role</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-gray-600 dark:text-gray-400">Open a role to read the full description and apply. New roles are added here first.</p>
          </div>
          {/* The loader adds its frame inside this box; the fallback hides once it's there, so the section is never blank. */}
          <div className="group mt-8 sm:mt-10 max-w-4xl mx-auto" data-udyaibase-jobs={WIDGET_ID}>
            <p className="group-has-[iframe]:hidden rounded-lg border border-dashed border-gray-300 dark:border-gray-700 px-5 py-8 text-center text-sm text-gray-600 dark:text-gray-400">
              Roles are loading. If none appear, we may not be hiring right now. Write to{' '}
              <a href={`mailto:${CAREERS_EMAIL}`} className="font-semibold text-brand hover:underline">{CAREERS_EMAIL}</a> and we&apos;ll keep you in mind.
            </p>
          </div>
          <Script src="/embed/loader.js" strategy="afterInteractive" />
        </section>

        <Section id="how-we-work" eyebrow="How we work" title="Small team, real ownership" intro="What a normal week looks like, whether you join as an intern or full time.">
          <ol className="divide-y divide-gray-200 dark:divide-gray-800 border-y border-gray-200 dark:border-gray-800">
            {PRINCIPLES.map((p, i) => (
              <li key={p.title} className="grid grid-cols-[3rem_1fr] sm:grid-cols-[4rem_1fr] gap-2 py-6">
                <span className="font-sora font-semibold text-sm text-gray-400 dark:text-gray-500 tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h3 className="font-sora font-semibold text-lg text-gray-900 dark:text-white">{p.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-gray-600 dark:text-gray-400">{p.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="what-you-get" eyebrow="What you get" title="What working here gives you">
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
            {OFFER.map((o) => (
              <li key={o} className="flex items-start gap-3 text-[15px] text-gray-800 dark:text-gray-200">
                <Check className="w-4 h-4 mt-1 shrink-0 text-brand" aria-hidden />
                <span>{o}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="hiring" eyebrow="Hiring process" title="How hiring works" intro="Three steps. You can follow your application at every point.">
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-8 sm:gap-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative">
                <div className="flex items-center gap-3">
                  <span className="flex items-center justify-center w-8 h-8 rounded-full border border-gray-300 dark:border-gray-700 font-sora text-sm font-semibold text-gray-900 dark:text-white">{i + 1}</span>
                  {i < STEPS.length - 1 && <span aria-hidden className="hidden sm:block flex-1 h-px bg-gray-200 dark:bg-gray-800" />}
                </div>
                <h3 className="mt-4 font-sora font-semibold text-lg text-gray-900 dark:text-white">{s.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-gray-600 dark:text-gray-400">{s.body}</p>
              </li>
            ))}
          </ol>
        </Section>

        {/* Closing call to action */}
        <section aria-labelledby="cta-h" className="mb-16 sm:mb-24 rounded-lg bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 px-6 py-10 sm:px-10 sm:py-12 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="max-w-xl">
            <h2 id="cta-h" className="font-sora font-bold text-2xl sm:text-[28px] leading-tight tracking-tight text-gray-900 dark:text-white">Don&apos;t see a role that fits?</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-gray-600 dark:text-gray-400">Tell us what you would like to work on and send a link to your work. We read every message.</p>
          </div>
          <a href={`mailto:${CAREERS_EMAIL}`} className="shrink-0 inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-md bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900 text-sm font-semibold transition-colors">
            <Mail className="w-4 h-4" aria-hidden /> {CAREERS_EMAIL}
          </a>
        </section>
      </div>
    </div>
  );
}
