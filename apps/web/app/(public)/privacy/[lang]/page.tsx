import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NOTICES, NOTICE_LANGUAGES } from '../notice-translations';

/** Only the languages we have a notice in; anything else is a 404. (Hindi has its own page at /privacy/hi.) */
export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(NOTICES).map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const notice = NOTICES[lang];
  if (!notice) return {};
  return { title: `${notice.title} (${notice.name})`, alternates: { canonical: `/privacy/${lang}` } };
}

export default async function PrivacyNoticeInLanguage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const notice = NOTICES[lang];
  if (!notice) notFound();

  return (
    <main className="container-site py-8 sm:py-12 max-w-3xl" lang={lang}>
      <h1 className="font-sora font-bold text-xl sm:text-2xl text-navy dark:text-white mb-2">{notice.title}</h1>
      <p className="text-sm text-gray-500 mb-6">
        <Link href="/privacy" lang="en" className="text-brand hover:underline">{notice.englishLink}</Link>
        {NOTICE_LANGUAGES.filter((l) => l.code !== lang).map((l) => (
          <span key={l.code}> · <Link href={`/privacy/${l.code}`} lang={l.code} className="text-brand hover:underline">{l.name}</Link></span>
        ))}
      </p>
      <div className="space-y-6 text-[0.95rem] leading-relaxed text-gray-800 dark:text-gray-200">
        <p>{notice.note}</p>
        {notice.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="font-sora font-semibold text-lg text-navy dark:text-white mb-2">{s.heading}</h2>
            {s.body && <p>{s.body}</p>}
            {s.points && <ul className="list-disc pl-5 space-y-1">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>}
          </section>
        ))}
        <p>
          <Link href="/privacy/request" className="text-brand font-semibold hover:underline">{notice.requestLink}</Link> · <a href="mailto:privacy@udyaibase.com" className="text-brand hover:underline">privacy@udyaibase.com</a>
        </p>
      </div>
    </main>
  );
}
