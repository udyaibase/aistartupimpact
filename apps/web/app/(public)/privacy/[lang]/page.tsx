import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NOTICES } from '../notice-translations';
import LanguagePicker from '../LanguagePicker';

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
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12" lang={lang}>
      <h1 className="font-sora font-bold text-xl sm:text-2xl text-navy dark:text-white mb-6" dir={notice.dir}>{notice.title}</h1>
      <LanguagePicker current={lang} />
      <div dir={notice.dir} className="space-y-6 text-[0.95rem] leading-relaxed text-gray-800 dark:text-gray-200">
        <p>{notice.note}</p>
        {notice.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="font-sora font-semibold text-lg text-navy dark:text-white mb-2">{s.heading}</h2>
            {s.body && <p>{s.body}</p>}
            {s.points && <ul className="list-disc ps-5 space-y-1">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>}
          </section>
        ))}
        <p>
          <Link href="/privacy/request" className="text-brand font-semibold hover:underline">{notice.requestLink}</Link> · <a href="mailto:privacy@udyaibase.com" className="text-brand hover:underline">privacy@udyaibase.com</a>
        </p>
      </div>
    </main>
  );
}
