/**
 * Whether a picture address from a submission may be loaded in a staff browser. A picture on someone else's server
 * tells that server the reviewer's IP address and browser each time a queue is opened, so on screens that show
 * submissions still waiting for review only pictures on our own media storage (or a Google profile photo) load.
 * Works in the browser and on the server.
 */
const TRUSTED_HOSTS = ['media.udyaibase.com', 'lh3.googleusercontent.com'];

export function isTrustedImage(url: string | null | undefined): url is string {
  if (!url) return false;
  // Local uploads in development.
  if (/^\/uploads\/[\w.-]+$/.test(url)) return true;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const extra = process.env.NEXT_PUBLIC_MEDIA_URL ? new URL(process.env.NEXT_PUBLIC_MEDIA_URL).hostname : null;
    return TRUSTED_HOSTS.includes(u.hostname) || (!!extra && u.hostname === extra);
  } catch {
    return false;
  }
}
