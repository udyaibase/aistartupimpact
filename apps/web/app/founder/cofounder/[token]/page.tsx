import Link from 'next/link';
import { lookupCofounderInvite } from '@/app/founder/startups/cofounder-actions';
import CofounderRespond from './CofounderRespond';

export const metadata = { title: 'Co-founder link' };

export const dynamic = 'force-dynamic';

export default async function CofounderInvitePage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const t = await lookupCofounderInvite(token);

  const box = (title: string, body: React.ReactNode) => (
    <div className="max-w-lg card p-6">
      <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">{title}</h1>
      <div className="text-sm text-gray-600 dark:text-gray-400">{body}</div>
      <Link href="/founder/dashboard" className="inline-block mt-5 text-sm font-semibold text-brand">Go to Home →</Link>
    </div>
  );

  if (t.state === 'accepted') {
    return (
      <div className="max-w-lg card p-6">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">You’re linked to {t.startupName}</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t.startupName} now shows on your founder page, and your name on its page links to you. Add a photo and a headline so people know who you are.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/founder/profile" className="inline-flex items-center min-h-[40px] px-4 rounded-[10px] bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-semibold">Complete your founder page</Link>
          <Link href="/founder/dashboard" className="inline-flex items-center min-h-[40px] px-4 rounded-[10px] border border-gray-300 dark:border-gray-700 text-sm font-semibold text-gray-800 dark:text-gray-200">Go to Home</Link>
        </div>
      </div>
    );
  }
  if (t.state === 'invalid') return box('This link isn’t valid', 'Check you opened the full link from the email.');
  if (t.state === 'used') return box('This link is closed', 'It was already answered or cancelled. Ask the startup’s owner to send a new one if you still need it.');
  if (t.state === 'expired') return box('This link has expired', 'Co-founder links last 14 days. Ask the startup’s owner to send a new one.');
  if (t.state === 'wrong-account') {
    return box('Sign in with the right email', <>This link was sent to <strong>{t.sentTo}</strong>. Sign out and sign in (or sign up) with that email, then open the link again.</>);
  }

  return (
    <div className="max-w-lg card p-6">
      <p className="text-xs font-semibold tracking-wide text-brand mb-1">Co-founder link</p>
      <h1 className="text-xl font-bold font-sora text-gray-900 dark:text-white mb-2">Are you a co-founder of {t.startupName}?</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-5">
        {t.fromName} listed <strong className="text-gray-900 dark:text-white">{t.listedAs}</strong> as a co-founder of {t.startupName} and says that’s you.
        If you confirm, that name on {t.startupName}’s page links to your own founder page, and {t.startupName} shows on it.
        It doesn’t give you access to edit the listing, and you can remove the link later from your Profile.
      </p>
      <CofounderRespond token={token} />
    </div>
  );
}
