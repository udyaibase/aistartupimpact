'use client';

import { useEffect, useState } from 'react';
import { SignupCard, useSignedOutVisitor } from '@/components/auth/BrowseSignupPrompt';

/** What the popup card says a free account opens on the funding pages. Also used by the rounds table. */
export const FUNDING_SIGNUP_LINES = [
  'Every funding round, with no limit',
  'Investors, stage and amount for each round',
  'Filter by stage, year, sector, city and amount',
];

/**
 * How long to wait before each showing, in order. The first comes a few seconds after the page opens; each one
 * after a close waits much longer than the one before; after the last one the card does not come back for the
 * rest of the visit. A short, growing, capped schedule asks without nagging.
 */
export const NUDGE_DELAYS_MS = [8_000, 45_000, 120_000];
/** When the reader is busy at the moment the card is due, look again this much later. */
const RETRY_MS = 10_000;
/** How many times the card was closed in this browser tab's visit (kept until the tab is closed). */
const KEY = 'ub:funding-signup-closed';

const readClosed = (): number => {
  try { return Math.max(0, Number(window.sessionStorage.getItem(KEY)) || 0); } catch { return 0; }
};
const writeClosed = (n: number) => {
  try { window.sessionStorage.setItem(KEY, String(n)); } catch { /* private mode: the count lasts for this page only */ }
};

/** True when opening the card now would interrupt: the tab is in the background, another popup is open, or they are typing. */
function busy(): boolean {
  if (document.hidden) return true;
  if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return true;
  if (document.body.style.overflow === 'hidden') return true;
  const el = document.activeElement;
  return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

/**
 * On the funding page, a signed-out reader is shown the "Sign up to view unlimited funding rounds" card a few
 * seconds after arriving. If they close it, it returns later, and later again, then stops (see NUDGE_DELAYS_MS).
 * Closing keeps them on the page. Signed-in readers and search-engine crawlers never see it.
 */
export default function FundingSignupNudge() {
  const visitor = useSignedOutVisitor();
  const [open, setOpen] = useState(false);
  // null until the browser has told us how many times it was already closed in this visit.
  const [closed, setClosed] = useState<number | null>(null);

  useEffect(() => { setClosed(readClosed()); }, []);

  useEffect(() => {
    if (!visitor || open || closed === null || closed >= NUDGE_DELAYS_MS.length) return;
    let timer = 0;
    const show = () => {
      if (busy()) { timer = window.setTimeout(show, RETRY_MS); return; }
      setOpen(true);
    };
    timer = window.setTimeout(show, NUDGE_DELAYS_MS[closed]);
    return () => window.clearTimeout(timer);
  }, [visitor, open, closed]);

  if (!open || !visitor) return null;

  const close = () => {
    const next = (closed ?? 0) + 1;
    writeClosed(next);
    setClosed(next);
    setOpen(false);
  };

  return <SignupCard things="funding rounds" lines={FUNDING_SIGNUP_LINES} onClose={close} />;
}
