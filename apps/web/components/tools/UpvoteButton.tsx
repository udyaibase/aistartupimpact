'use client';

import { useState, useEffect } from 'react';
import { ThumbsUp, ChevronUp } from 'lucide-react';
import { useUser } from '../UserProvider';
import SignInModal from '@/components/auth/SignInModal';
import { loadUpvoteState } from '@/lib/tools/upvote-batch';

interface UpvoteButtonProps {
  toolSlug: string;
  initialCount?: number;
  /** 'stack' is the launch-board button: an arrow over the count, which is always shown. */
  size?: 'sm' | 'md' | 'stack';
  /** The small icon button also shows the count beside the icon, once there are enough upvotes to mean something. */
  showCount?: boolean;
  /** The medium button fills the width it is given (the tool page's side card). */
  fill?: boolean;
}

const THRESHOLD = 5; // Don't show count below this

export default function UpvoteButton({ toolSlug, initialCount = 0, size = 'sm', showCount = false, fill = false }: UpvoteButtonProps) {
  const { user } = useUser();
  const [upvoted, setUpvoted] = useState(false);
  const [count, setCount] = useState(initialCount);
  const [loading, setLoading] = useState(false);
  const [showSignIn, setShowSignIn] = useState(false);
  // Why an upvote didn't count (new account, daily limit, or a failure), shown under the button for a few seconds.
  // Without it the button just flipped back and looked broken.
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // Whether this person upvoted it, and the latest count. Only a signed-in person can have upvoted, so visitors who
  // are not signed in ask nothing (the page already has the count). All the buttons on a page share one request
  // (lib/tools/upvote-batch.ts).
  const userId = user?.id;
  useEffect(() => {
    if (!userId) { setUpvoted(false); return; }
    let stale = false;
    loadUpvoteState(toolSlug).then((state) => {
      if (stale || !state) return;
      setUpvoted(state.upvoted);
      setCount(state.count);
    });
    return () => { stale = true; };
  }, [toolSlug, userId]);

  const handleUpvote = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!user) {
      setShowSignIn(true);
      return;
    }

    if (loading) return;
    setLoading(true);
    setNotice('');

    // Optimistic update
    const wasUpvoted = upvoted;
    setUpvoted(!wasUpvoted);
    setCount(prev => wasUpvoted ? Math.max(prev - 1, 0) : prev + 1);

    try {
      const res = await fetch(`/api/tools/${toolSlug}/upvote`, { method: 'POST' });
      const data = await res.json();

      if (!res.ok) {
        // Revert optimistic update
        setUpvoted(wasUpvoted);
        setCount(prev => wasUpvoted ? prev + 1 : Math.max(prev - 1, 0));

        if (res.status === 401) setShowSignIn(true);
        else if (res.status === 403) setNotice('New accounts can upvote after 24 hours. Please try again tomorrow.');
        else if (res.status === 429) setNotice('You’ve reached today’s limit of 20 upvotes. Try again tomorrow.');
        else if (res.status === 404) setNotice('This tool can’t be upvoted right now.');
        else setNotice('Couldn’t upvote. Please try again.');
        return;
      }

      setUpvoted(data.upvoted);
      setCount(data.count);
    } catch {
      // Revert
      setUpvoted(wasUpvoted);
      setCount(prev => wasUpvoted ? prev + 1 : Math.max(prev - 1, 0));
      setNotice('Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  const note = notice ? (
    <span role="status" className="absolute left-1/2 top-full z-dropdown mt-2 w-56 -translate-x-1/2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-left text-xs font-medium font-jakarta leading-snug text-gray-800 dark:text-gray-200 shadow-xl">
      {notice}
    </span>
  ) : null;

  if (size === 'stack') {
    return (
      <>
        <span className="relative inline-flex shrink-0">
        <button
          onClick={handleUpvote}
          disabled={loading}
          aria-pressed={upvoted}
          aria-label={`${upvoted ? 'Remove your upvote' : 'Upvote'} (${count} so far)`}
          className={`flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-md border text-xs font-bold font-jakarta leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
            upvoted
              ? 'border-brand bg-brand/5 text-brand'
              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:border-brand hover:text-brand'
          } ${loading ? 'opacity-60' : ''}`}
        >
          <ChevronUp className="h-4 w-4" aria-hidden />
          <span className="tabular-nums">{count}</span>
        </button>
        {note}
        </span>
        <SignInModal isOpen={showSignIn} onClose={() => setShowSignIn(false)} defaultMode="signin" />
      </>
    );
  }

  const isSm = size === 'sm';

  if (!isSm) {
    return (
      <>
        <span className={`relative ${fill ? 'flex w-full' : 'inline-flex'}`}>
        <button
          onClick={handleUpvote}
          disabled={loading}
          aria-pressed={upvoted}
          className={`inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-semibold font-jakarta text-sm transition-colors duration-200 ${fill ? 'w-full px-3' : 'px-4'} ${
            upvoted
              ? 'bg-brand/10 border border-brand/30 text-brand hover:bg-brand/20'
              : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
          } ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <ThumbsUp className={`w-4 h-4 shrink-0 ${upvoted ? 'fill-current' : ''}`} />
          <span>{upvoted ? 'Upvoted' : 'Upvote'}{count >= THRESHOLD ? ` (${count})` : ''}</span>
        </button>
        {note}
        </span>
        <SignInModal isOpen={showSignIn} onClose={() => setShowSignIn(false)} defaultMode="signin" />
      </>
    );
  }

  return (
    <>
      <div className="relative group/upvote">
        <button
          onClick={handleUpvote}
          disabled={loading}
          aria-label={showCount && count >= THRESHOLD ? `${upvoted ? 'Remove your upvote' : 'Upvote'} (${count} so far)` : 'Upvote'}
          aria-pressed={upvoted}
          className={`btn-icon ${showCount && count >= THRESHOLD ? '!w-auto gap-1 px-2' : ''} ${upvoted ? 'btn-icon-active' : ''}`}
        >
          <ThumbsUp className={`w-4 h-4 ${upvoted ? 'fill-current' : ''}`} />
          {showCount && count >= THRESHOLD && <span className="text-xs font-semibold tabular-nums font-jakarta">{count}</span>}
        </button>
        {note}
        <div className={`absolute top-full left-1/2 -translate-x-1/2 mt-2 hidden ${notice ? '' : 'group-hover/upvote:flex'} flex-col items-center z-dropdown`}>
          <div className="w-2.5 h-2.5 bg-black dark:bg-gray-800 rotate-45 -mb-1.5" />
          <div className="bg-black dark:bg-gray-800 text-white text-xs px-3 py-1.5 rounded-lg whitespace-nowrap shadow-lg font-jakarta">
            {upvoted ? 'Upvoted' : 'Upvote'}
          </div>
        </div>
      </div>
      <SignInModal isOpen={showSignIn} onClose={() => setShowSignIn(false)} defaultMode="signin" />
    </>
  );
}
