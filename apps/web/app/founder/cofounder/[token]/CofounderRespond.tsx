'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { respondCofounderAction } from '@/app/founder/startups/cofounder-actions';

export default function CofounderRespond({ token }: { token: string }) {
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<'accepted' | 'declined' | null>(null);

  const respond = async (accept: boolean) => {
    if (busy) return;
    setBusy(accept ? 'accept' : 'decline');
    setError('');
    const r = await respondCofounderAction(token, accept);
    setBusy(null);
    if (!r.success) { setError(r.error); return; }
    setAnswer(accept ? 'accepted' : 'declined');
  };

  if (answer === 'declined') return <p role="status" className="text-sm text-gray-700 dark:text-gray-300">Declined. Nothing changed, and the owner has been told.</p>;
  if (answer === 'accepted') {
    return (
      <p role="status" className="text-sm text-gray-700 dark:text-gray-300">
        Confirmed. The startup now shows on your public page. <Link href="/founder/profile?tab=public" className="font-semibold text-brand hover:underline">Fill in your public page</Link>
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button type="button" onClick={() => respond(true)} disabled={!!busy} className="btn-brand h-11 px-5 justify-center gap-2 disabled:opacity-50">
          {busy === 'accept' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Yes, that’s me
        </button>
        <button type="button" onClick={() => respond(false)} disabled={!!busy} className="h-11 px-5 rounded-lg border border-gray-300 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">
          {busy === 'decline' ? 'Declining…' : 'This isn’t me'}
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
