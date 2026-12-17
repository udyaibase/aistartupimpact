/**
 * A small cookie the browser can read that says "this browser has a website sign-in". It holds nothing else and
 * proves nothing: the real sign-in is the httpOnly cookie beside it, which only the server can read.
 *
 * Why it exists: public pages are cached and the same for everyone, so the page asks the server who is signed in
 * after it loads. Most visitors are not signed in, and for them that question is a wasted server call on every
 * page. With this hint (or the one the page keeps in localStorage) the browser only asks when there is a sign-in
 * to find. No imports: used by server routes and by the browser.
 */
export const SIGNED_IN_HINT = 'ub_si';

export const signedInHintOptions = {
  httpOnly: false,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 7 * 24 * 60 * 60,
  path: '/',
};

/** In the browser: true when the hint cookie is present. */
export function hasSignedInHint(cookie: string): boolean {
  return cookie.split(';').some((c) => c.trim() === `${SIGNED_IN_HINT}=1`);
}
