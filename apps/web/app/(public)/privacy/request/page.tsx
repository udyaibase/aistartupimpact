import type { Metadata } from 'next';
import Link from 'next/link';
import PrivacyRequestForm from './PrivacyRequestForm';

export const metadata: Metadata = {
  title: 'Your data requests',
  description: 'Ask for a copy of your data, correct it, delete it, withdraw consent, make a complaint or name a nominee.',
  alternates: { canonical: 'https://udyaibase.com/privacy/request' },
};

/** The one place to exercise the rights the DPDP Act gives a person over their data. */
export default function PrivacyRequestPage() {
  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <h1 className="font-sora font-extrabold text-2xl sm:text-3xl text-navy dark:text-white">Your data requests</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400 font-jakarta mt-2 leading-relaxed">
        Use this form to get a copy of your data, correct it, delete it, withdraw consent, make a complaint, or name
        someone to act for you if you die or cannot act. We reply within 30 days and confirm it is really you before
        changing or sharing anything.
      </p>
      <p className="text-sm text-gray-600 dark:text-gray-400 font-jakarta mt-2 leading-relaxed">
        Signed in? You can download your data or delete your account straight away from your account settings.
        See the <Link href="/privacy" className="text-brand hover:underline">Privacy Policy</Link> for what we hold and why.
      </p>
      <div className="mt-8">
        <PrivacyRequestForm />
      </div>
    </div>
  );
}
