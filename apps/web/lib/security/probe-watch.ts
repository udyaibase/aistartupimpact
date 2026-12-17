import { after } from 'next/server';
import { opsAlert } from '@/lib/ops/alert';

/**
 * Spots the marks of someone testing the site for holes in what they type (a name, a review, a website), and tells
 * the team once. It never blocks anything by itself: the checks at each door do that. This is the alarm, so a
 * probing account is seen the same day instead of being found weeks later in a review queue.
 */

/** Hosts that only exist to show a tester whether a server called out to them. */
const CATCHER_HOSTS = [
  'webhook.site', 'requestbin.com', 'requestbin.net', 'pipedream.net', 'requestcatcher.com', 'beeceptor.com',
  'interact.sh', 'oast.pro', 'oast.live', 'oast.site', 'oast.online', 'oast.fun', 'oast.me', 'oastify.com',
  'burpcollaborator.net', 'canarytokens.com', 'dnslog.cn', 'ceye.io', 'ngrok.io', 'ngrok-free.app', 'ngrok.app',
  'hookbin.com', 'mockbin.org', 'postb.in', 'ssrf.cx', 'bxss.me', 'xss.ht', 'xss.report',
];
/** Every character that means something in a pattern is escaped, the backslash included. Built once. */
const escapeForPattern = (v: string) => v.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const CATCHER_PATTERNS = CATCHER_HOSTS.map((h) => new RegExp(`(?:^|[^a-z0-9-])(?:[a-z0-9-]+\\.)*${escapeForPattern(h)}(?:[^a-z0-9.-]|$)`));

const SIGNS: Array<[string, RegExp]> = [
  ['script code', /<\s*script\b|<\s*svg\b[^>]*\bon\w+\s*=|<\s*img\b[^>]*\bon\w+\s*=|<\s*iframe\b|\bon(?:error|load|click|mouseover|focus)\s*=|javascript\s*:|document\.(?:cookie|domain)|\balert\s*\(/i],
  ['email header text', /(?:^|[\r\n\s])(?:bcc|cc|to|subject|reply-to|content-type)\s*:\s*\S+@|[\r\n]\s*(?:bcc|cc|subject)\s*:/i],
  ['an internal address', /169\.254\.169\.254|metadata\.google\.internal|\b(?:127\.0\.0\.1|0\.0\.0\.0|localhost)\b(?::\d+)?\/|\bfile:\/\/|\bgopher:\/\//i],
  ['database commands', /\bunion\s+(?:all\s+)?select\b|'\s*or\s+'?1'?\s*=\s*'?1|;\s*drop\s+table\b|\bsleep\s*\(\s*\d+\s*\)|\bpg_sleep\b/i],
  ['template code', /\{\{\s*[\w.]*\s*\*\s*\d+\s*\}\}|\$\{\s*\d+\s*\*\s*\d+\s*\}|<%=?\s*\d+\s*\*|\{\{\s*constructor\b/i],
  ['a file path trick', /(?:\.\.[\\/]){2,}|\/etc\/passwd\b|\bc:\\windows\\/i],
];

/** What looks like a probe in these texts, in plain words. Empty when nothing does. */
export function probeSigns(...texts: Array<string | null | undefined>): string[] {
  const found = new Set<string>();
  for (const raw of texts) {
    const text = typeof raw === 'string' ? raw.slice(0, 5000) : '';
    if (!text) continue;
    for (const [label, re] of SIGNS) if (re.test(text)) found.add(label);
    const lower = text.toLowerCase();
    if (CATCHER_PATTERNS.some((re) => re.test(lower))) found.add('a request-catcher address');
  }
  return [...found];
}

const clip = (v: unknown, max = 160) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').slice(0, max);

/**
 * Checks the texts and, when something looks like a probe, alerts the team: one email per account per 6 hours
 * (lib/ops/alert.ts throttles and also sends it to Sentry). Runs after the response, so it never slows or breaks
 * the request it watches. Returns what was found, for callers that also want to hold the item for review.
 */
export function watchForProbe(opts: { who: string; where: string; texts: Array<string | null | undefined>; throttleBy?: string }): string[] {
  const signs = probeSigns(...opts.texts);
  if (signs.length === 0) return signs;
  const who = clip(opts.who, 120) || 'unknown';
  const sample = opts.texts.find((t) => typeof t === 'string' && probeSigns(t).length > 0);
  const send = () => opsAlert(
    // Signed-out callers pass `throttleBy` (their network address): `who` is then only what they typed, and a new
    // made-up email on every request would otherwise send a new alert every time.
    `probe:${(clip(opts.throttleBy, 120) || who).toLowerCase()}`,
    `Possible probing by ${who}`,
    [
      `Where: ${clip(opts.where, 80)}`,
      `Looks like: ${signs.join(', ')}`,
      `What they typed (shortened): ${clip(sample)}`,
      'Nothing was let through because of this. If it is not a mistake, suspend the account in admin (Founders or Web users) and block its email domain in Settings, Security.',
    ],
  ).then(() => undefined).catch((e) => console.error('[probe-watch] alert failed:', e instanceof Error ? e.message : e));
  console.warn('[probe-watch] who=%s where=%s signs=%s', who.replace(/[\n\r]/g, ''), clip(opts.where, 80).replace(/[\n\r]/g, ''), signs.join('|'));
  try { after(send); } catch { void send(); }
  return signs;
}
