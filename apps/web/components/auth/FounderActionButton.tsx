'use client';

import { useState } from 'react';
import { useUser } from '@/components/UserProvider';
import { useRouter } from 'next/navigation';
import WorkspaceUnlockModal from '@/components/auth/WorkspaceUnlockModal';
import SignInModal from '@/components/auth/SignInModal';

interface FounderActionButtonProps {
  /** The URL to navigate to once founder workspace is available */
  href: string;
  /** Button label */
  children: React.ReactNode;
  /** Additional CSS classes */
  className?: string;
}

/**
 * A button that gates founder actions behind workspace unlock.
 * If user is not signed in → shows sign-in modal.
 * If user is signed in but no founder workspace → shows unlock modal.
 * If user already has founder workspace → navigates directly.
 */
export default function FounderActionButton({ href, children, className }: FounderActionButtonProps) {
  const router = useRouter();
  // Who is signed in comes from the page's shared sign-in state (UserProvider): one question per page, not one
  // (or two) per button. Someone signed in only to a portal is looked up when they press the button.
  const { user: siteUser, loading } = useUser();
  const [portalUser, setPortalUser] = useState<any>(null);
  const user: any = siteUser ?? portalUser;
  const [showUnlock, setShowUnlock] = useState(false);
  const [showSignIn, setShowSignIn] = useState(false);

  const handleClick = async () => {
    let who = user;
    if (!who) {
      // Not signed in to the website: perhaps to a portal (the unified sign-in).
      try {
        const res = await fetch('/api/auth/session');
        const data = res.ok ? await res.json() : null;
        if (data?.user) { who = data.user; setPortalUser(data.user); }
      } catch { /* treated as not signed in */ }
    }
    if (!who) {
      setShowSignIn(true);
      return;
    }
    if (who.founderId) {
      router.push(href);
      return;
    }
    setShowUnlock(true);
  };

  return (
    <>
      <button
        onClick={handleClick}
        disabled={loading}
        className={className || "bg-brand text-white px-4 py-2 rounded-xl font-bold font-jakarta text-sm hover:bg-brand-600 transition-colors shadow-sm disabled:opacity-60"}
      >
        {children}
      </button>

      <WorkspaceUnlockModal
        isOpen={showUnlock}
        onClose={() => setShowUnlock(false)}
        workspace="founder"
        isAuthenticated={!!user}
        onSignInRequired={() => { setShowUnlock(false); setShowSignIn(true); }}
      />

      <SignInModal
        isOpen={showSignIn}
        onClose={() => setShowSignIn(false)}
        defaultMode="signin"
        returnTo={href}
      />
    </>
  );
}
