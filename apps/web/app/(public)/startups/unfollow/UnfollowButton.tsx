'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';

export default function UnfollowButton({ token, name, slug, alreadyStopped, all = false, kind = 'startup' }: { token: string; name: string; slug: string; alreadyStopped: boolean; all?: boolean; kind?: 'startup' | 'tool' }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>(alreadyStopped ? 'done' : 'idle');

  const stop = async () => {
    setState('busy');
    try {
      const res = await fetch('/api/startups/follow/stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, ...(all ? { a: 'all' } : {}), ...(kind === 'tool' ? { k: 'tool' } : {}) }) });
      setState(res.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  };

  if (state === 'done' && all) {
    return (
      <p role="status" className="mt-4 text-sm text-gray-700 dark:text-gray-300">
        Done. You won’t get these emails any more. <Link href="/startups" className="font-semibold text-brand hover:underline">Browse startups</Link>
      </p>
    );
  }
  if (state === 'done') {
    return (
      <p role="status" className="mt-4 text-sm text-gray-700 dark:text-gray-300">
        You’ve unfollowed {name}. <Link href={`/${kind === 'tool' ? 'tools' : 'startups'}/${slug}`} className="font-semibold text-brand hover:underline">Back to its page</Link>
      </p>
    );
  }
  return (
    <div className="mt-4">
      <button type="button" onClick={stop} disabled={state === 'busy'} className="btn-brand gap-2 disabled:opacity-60">
        {state === 'busy' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {all ? 'Stop the emails' : 'Unfollow'}
      </button>
      {state === 'error' && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{all ? 'Couldn’t stop the emails.' : 'Couldn’t unfollow.'} Please try again.</p>}
    </div>
  );
}
