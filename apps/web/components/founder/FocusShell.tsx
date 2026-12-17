'use client';

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

/**
 * Focus mode for the founder portal: one task on screen, with the side menu, header and reminders put away.
 * Used for a founder's FIRST startup, which follows straight on from onboarding (also shown alone): the portal's
 * menu only leads to pages that are empty until a startup exists, so it waits until there is something to show.
 *
 * The layout decides it for the first paint (`initialFocus`, so nothing flashes on a full page load); the page keeps
 * it right when the founder arrives or leaves by an in-app move, by rendering <FocusMode /> while it is on screen.
 */
const FocusContext = createContext<{ focus: boolean; setFocus: (on: boolean) => void }>({ focus: false, setFocus: () => {} });

export function FocusProvider({ initialFocus, children }: { initialFocus: boolean; children: ReactNode }) {
  const [focus, setFocus] = useState(initialFocus);
  return <FocusContext.Provider value={{ focus, setFocus }}>{children}</FocusContext.Provider>;
}

/** The portal chrome: not drawn at all while a page is in focus mode. */
export function HideInFocus({ children }: { children: ReactNode }) {
  return useContext(FocusContext).focus ? null : <>{children}</>;
}

/** Rendered by a page that wants the screen to itself; the chrome comes back when the page is left. */
export function FocusMode() {
  const { setFocus } = useContext(FocusContext);
  useLayoutEffect(() => {
    setFocus(true);
    return () => setFocus(false);
  }, [setFocus]);
  return null;
}
