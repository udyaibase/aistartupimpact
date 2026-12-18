// Phase 1 of the tool review: is each tool's website alive, and is it still that tool's website?
//
//   node tool-websites.mjs export     reads the tool list from the database (READ ONLY) into the work folder
//   node tool-websites.mjs check      visits every website not yet checked; safe to stop and start again
//   node tool-websites.mjs recheck    visits again only the ones that did not come back fine (the "second look")
//   node tool-websites.mjs report     prints the totals and writes the CSV; visits nothing
//   node tool-websites.mjs match      phase 2: is each open website really that tool's? Uses saved visits; visits nothing
//   node tool-websites.mjs selftest   checks this script against a small web server on this computer
//
// It never writes to the database. Results live in ~/udyaibase-tool-sites/ (outside the project):
//   tools.json   the list that was exported      results.jsonl   one line per visit      website-check.csv   the summary
// Run it through scripts/tool-websites.sh.
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { createServer } from 'node:http';
import { isIP } from 'node:net';

// The same check serves the startup review: KIND=startups reads the startup list instead (scripts/startup-websites.sh).
const STARTUPS = process.env.KIND === 'startups';
const NOUN = STARTUPS ? 'startups' : 'tools';
const DIR = process.env.SITES_DIR || `${process.env.HOME}/udyaibase-tool-sites`;
const TOOLS = `${DIR}/tools.json`;
const RESULTS = `${DIR}/results.jsonl`;
const CSV = `${DIR}/website-check.csv`;
const PARALLEL = Number(process.env.PARALLEL || 6);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 20_000);
const MAX_BYTES = 300_000;
// A plain browser-like name with no contact details: nothing about this site or its owner is sent to the websites.
const AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

/** What each result means, worst first. "confirm" ones need a second look on another day before anyone acts. */
export const VERDICTS = {
  NO_DOMAIN: 'The domain does not exist any more',
  PARKED: 'The domain is parked or for sale',
  SUSPENDED: 'The hosting account is suspended or the site is expired',
  MOVED: 'The address now leads to a different website',
  NOT_FOUND: 'The site answers, but the page is gone (404 or 410)',
  BAD_CERTIFICATE: 'The secure connection is broken (certificate problem)',
  UNREACHABLE: 'No answer: connection refused or timed out',
  SERVER_ERROR: 'The site answers with a server error',
  CLOSED_HINT: 'The page says the product is closed, acquired or shut down',
  BLOCKED: 'The site blocks automatic visitors: check by hand',
  INVALID_URL: 'The saved website address is not a usable web address',
  OK: 'The site opens',
};
const BAD = new Set(['NO_DOMAIN', 'PARKED', 'SUSPENDED', 'MOVED', 'NOT_FOUND', 'BAD_CERTIFICATE', 'UNREACHABLE', 'SERVER_ERROR']);

const PARKED = [
  /this domain (name )?(is|may be) for sale/i, /buy this domain/i, /domain (is )?parked/i, /parked (free|domain)/i, /the domain .{0,60} is for sale/i,
  /sedoparking|sedo\.com\/search|hugedomains\.com|afternic\.com|dan\.com\/buy-domain|bodis\.com|parkingcrew|above\.com\/marketplace/i,
  /make an offer on this domain|inquire about this domain|this domain is available for purchase|domain is listed for sale/i,
  /godaddy\.com\/forsale|is parked free, courtesy of godaddy/i, /this web ?page is parked/i,
];
const SUSPENDED = [/account (has been )?suspended/i, /this (domain|site|website) has expired/i, /domain (name )?has expired/i, /website is (no longer|not) available\. the (authors|owner)/i, /this site can.t be reached because the hosting/i, /deceptive site ahead/i];
const CLOSED = [/(has|have) been discontinued/i, /(we|we've|we have) (shut|closed) down/i, /is shutting down/i, /(service|product|app) (is )?no longer (available|supported|offered)/i, /has been sunset|we are sunsetting|was sunset on/i, /thank you for (being part of|joining us on) (our|this) journey/i];
const CHALLENGE = [/just a moment\.\.\./i, /checking (if the site connection is secure|your browser)/i, /attention required! \| cloudflare/i, /verify(ing)? you are (a )?human/i, /enable javascript and cookies to continue/i, /access denied/i, /request blocked/i, /pardon our interruption/i];

/** "www.app.example.co.uk" -> "example.co.uk": close enough to tell one company's addresses from another's. */
export function baseDomain(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const two = parts.slice(-2).join('.');
  const twoPart = /^(co|com|org|net|gov|ac|edu)\.[a-z]{2}$/.test(two) || /^(com|co)\.(au|br|in|uk|nz|za|sg|jp|tr|mx)$/.test(two);
  return parts.slice(twoPart ? -3 : -2).join('.');
}

export function cleanUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  const local = host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(host) || host === '[::1]';
  if (local && process.env.ALLOW_LOCAL !== '1') return null;
  if (!isIP(host) && !host.includes('.') && process.env.ALLOW_LOCAL !== '1') return null;
  return u;
}

const titleOf = (html) => (html.match(/<title[^>]*>([\s\S]{0,300}?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim().slice(0, 160);
const textOf = (html) => html.replace(/<script\b[\s\S]*?<\/script\b[^>]*>|<style\b[\s\S]*?<\/style\b[^>]*>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ');

/** The verdict for one visit. Pure: everything it needs is passed in, so it can be tested without the network. */
export function judge({ asked, finalUrl, status, headers = {}, body = '', error = '' }) {
  if (error) {
    if (/ENOTFOUND|EAI_AGAIN|getaddrinfo|ERR_NAME_NOT_RESOLVED/i.test(error)) return { verdict: 'NO_DOMAIN', note: 'no such domain' };
    // The site did answer, with more header lines than this script reads: it is alive, so not a failure.
    if (/HEADERS_OVERFLOW/i.test(error)) return { verdict: 'BLOCKED', note: 'answered, but could not be read automatically' };
    // This computer could not check the certificate chain. That says nothing about the site, so it is not held against it.
    if (/UNABLE_TO_GET_ISSUER_CERT_LOCALLY/i.test(error)) return { verdict: 'BLOCKED', note: 'certificate could not be checked from this computer' };
    if (/CERT|certificate|SSL|TLS|self.signed|altnames/i.test(error)) return { verdict: 'BAD_CERTIFICATE', note: error.slice(0, 80) };
    return { verdict: 'UNREACHABLE', note: error.slice(0, 80) };
  }
  const text = textOf(body);
  const head = `${titleOf(body)} ${text.slice(0, 4000)}`;
  const from = baseDomain(new URL(asked).hostname);
  const to = baseDomain(new URL(finalUrl || asked).hostname);
  // A real page says a lot. A parking page is short, so these words on a long page are more likely an article.
  const short = text.length < 6000;
  if (PARKED.some((re) => re.test(head)) && short) return { verdict: 'PARKED', note: titleOf(body) };
  if (/(sedoparking|hugedomains|afternic|parkingcrew|bodis|dan\.com)/i.test(to) || /^(sedo|hugedomains|afternic|dan)\./.test(to)) return { verdict: 'PARKED', note: `leads to ${to}` };
  if (SUSPENDED.some((re) => re.test(head)) && short) return { verdict: 'SUSPENDED', note: titleOf(body) };
  const challenged = headers['cf-mitigated'] === 'challenge' || (CHALLENGE.some((re) => re.test(head)) && text.length < 3000);
  if (status === 401 || status === 403 || status === 429 || status === 999 || challenged) return { verdict: 'BLOCKED', note: `answer ${status}` };
  if (status === 404 || status === 410) return { verdict: 'NOT_FOUND', note: `answer ${status}` };
  if (status >= 500) return { verdict: 'SERVER_ERROR', note: `answer ${status}` };
  if (status >= 400) return { verdict: 'BLOCKED', note: `answer ${status}` };
  if (from !== to) return { verdict: 'MOVED', note: `now ${to}` };
  if (CLOSED.some((re) => re.test(head))) return { verdict: 'CLOSED_HINT', note: (head.match(new RegExp(CLOSED.map((r) => r.source).join('|'), 'i'))?.[0] || '').slice(0, 60) };
  return { verdict: 'OK', note: '' };
}

/** Visits one website. Never throws: every outcome becomes a result line. */
export async function visit(tool) {
  const started = Date.now();
  const base = { slug: tool.slug, name: tool.name, asked: tool.websiteUrl, at: new Date().toISOString() };
  const url = cleanUrl(tool.websiteUrl);
  if (!url) return { ...base, verdict: 'INVALID_URL', note: 'not a web address', ms: 0 };
  try {
    if (!isIP(url.hostname)) await lookup(url.hostname);
  } catch (e) {
    return { ...base, ...judge({ asked: url.href, error: String(e.code || e.message) }), ms: Date.now() - started };
  }
  const attempt = async (target) => {
    const res = await fetch(target, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': AGENT, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8', 'accept-language': 'en' } });
    let body = '';
    if (res.body) {
      const reader = res.body.getReader();
      const dec = new TextDecoder('utf-8', { fatal: false });
      let size = 0;
      while (size < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        body += dec.decode(value, { stream: true });
      }
      reader.cancel().catch(() => {});
    }
    return { status: res.status, finalUrl: res.url, headers: Object.fromEntries(res.headers), body };
  };
  try {
    let got;
    try { got = await attempt(url.href); }
    catch (e) {
      // Some old sites only answer on plain http: one more try there before calling it unreachable.
      if (url.protocol === 'https:' && !/CERT|certificate/i.test(String(e?.cause?.code || e?.cause?.message || e.message))) got = await attempt(url.href.replace(/^https:/, 'http:'));
      else throw e;
    }
    const j = judge({ asked: url.href, ...got });
    const text = textOf(got.body).toLowerCase();
    const key = String(tool.name || '').toLowerCase().replace(/\b(ai|app|io)\b/g, '').replace(/[^a-z0-9]/g, '');
    return {
      ...base, ...j, status: got.status, finalUrl: got.finalUrl, title: titleOf(got.body),
      // Kept for phase 2 (is it the right website?): does the page mention the tool's name at all.
      nameOnPage: key.length >= 3 ? (titleOf(got.body) + text).toLowerCase().replace(/[^a-z0-9]/g, '').includes(key) : null,
      words: text.split(' ').length, ms: Date.now() - started,
    };
  } catch (e) {
    const why = String(e?.cause?.code || e?.cause?.message || e?.name || e.message);
    return { ...base, ...judge({ asked: url.href, error: /Timeout|aborted/i.test(why) ? 'timed out' : why }), ms: Date.now() - started };
  }
}

const readResults = () => (existsSync(RESULTS) ? readFileSync(RESULTS, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
/** Every visit of each tool, oldest first. */
function bySlug(results) {
  const m = new Map();
  for (const r of results) m.set(r.slug, [...(m.get(r.slug) ?? []), r]);
  return m;
}
const dayOf = (iso) => iso.slice(0, 10);

async function run(list, label) {
  let next = 0, done = 0;
  const counts = {};
  const worker = async () => {
    while (next < list.length) {
      const tool = list[next++];
      const r = await visit(tool);
      appendFileSync(RESULTS, `${JSON.stringify(r)}\n`);
      counts[r.verdict] = (counts[r.verdict] || 0) + 1;
      done++;
      if (r.verdict !== 'OK') console.log(`  ${r.verdict.padEnd(15)} ${tool.name}  (${tool.websiteUrl})  ${r.note || ''}`);
      if (done % 100 === 0) console.log(`  … ${done} of ${list.length} ${label}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, list.length) }, worker));
  return counts;
}

function report() {
  const tools = JSON.parse(readFileSync(TOOLS, 'utf8'));
  const visits = bySlug(readResults());
  const rows = [];
  const totals = {};
  for (const t of tools) {
    const v = visits.get(t.slug) ?? [];
    const last = v[v.length - 1];
    if (!last) { totals.NOT_CHECKED = (totals.NOT_CHECKED || 0) + 1; continue; }
    // "Confirmed" needs the same bad answer on two different days: one failure is not proof.
    const badDays = new Set(v.filter((x) => BAD.has(x.verdict)).map((x) => dayOf(x.at)));
    const confirmed = BAD.has(last.verdict) && badDays.size >= 2;
    const state = last.verdict === 'OK' ? 'fine' : BAD.has(last.verdict) ? (confirmed ? 'confirmed' : 'needs a second look') : 'check by hand';
    totals[last.verdict] = (totals[last.verdict] || 0) + 1;
    rows.push({ t, last, state, visits: v.length });
  }
  const order = Object.keys(VERDICTS);
  rows.sort((a, b) => order.indexOf(a.last.verdict) - order.indexOf(b.last.verdict) || a.t.name.localeCompare(b.t.name));
  const cell = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const lines = [['result', 'meaning', 'state', 'name', 'slug', 'category', 'website', 'now leads to', 'answer', 'page title', 'name found on page', 'note', 'has owner', 'tier', 'visits', 'last visit'].join(',')];
  for (const { t, last, state, visits: n } of rows) {
    lines.push([last.verdict, VERDICTS[last.verdict], state, t.name, t.slug, t.category, t.websiteUrl, last.finalUrl && last.finalUrl !== t.websiteUrl ? last.finalUrl : '', last.status ?? '', last.title ?? '', last.nameOnPage == null ? '' : last.nameOnPage ? 'yes' : 'no', last.note ?? '', t.owned ? 'yes' : 'no', t.tier, n, last.at].map(cell).join(','));
  }
  writeFileSync(CSV, `${lines.join('\n')}\n`);
  console.log(`\n${tools.length} ${NOUN} in the list.`);
  for (const k of [...order, 'NOT_CHECKED']) if (totals[k]) console.log(`  ${String(totals[k]).padStart(5)}  ${k.padEnd(15)} ${VERDICTS[k] ?? 'Not visited yet'}`);
  const second = rows.filter((r) => r.state === 'needs a second look').length;
  const confirmed = rows.filter((r) => r.state === 'confirmed').length;
  console.log(`\n${confirmed} confirmed on two different days. ${second} need a second look: run "recheck" on another day.`);
  console.log(`Saved to ${CSV}`);
  console.log('Nothing in the database was changed. This is a list for review, not a decision.');
}

/* ── Phase 2: is the website really this tool's? ───────────────────────────────────────────────────────────
   Works only from what phase 1 saved (the address the visit ended on, the page title, and whether the tool's name
   was found on the page), so it visits nothing. */

const MATCH_CSV = `${DIR}/website-match.csv`;
export const MATCHES = {
  WRONG_SITE: 'The website is about something else: the link looks wrong',
  RENAMED: 'The website now uses a different name: the tool was probably renamed',
  SPELLING: 'The name here is spelled differently from the website',
  SHARED_SITE: 'Another listed tool has the same website',
  STORE_LINK: "The link goes to an app store or code host, not to the tool's own site",
  UNREADABLE: 'The page could not be read automatically: check by hand',
  MATCH: 'The website matches the tool',
};
const STORES = /(^|\.)(chromewebstore\.google\.com|chrome\.google\.com|apps\.apple\.com|play\.google\.com|github\.com|huggingface\.co|microsoftedge\.microsoft\.com|addons\.mozilla\.org|workspace\.google\.com|marketplace\.visualstudio\.com|apps\.shopify\.com|wordpress\.org|producthunt\.com)$/;
const squash = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
/** The ways a tool's name may appear: as written, without an ending like ".ai", and without filler words. */
export function nameKeys(name) {
  const n = String(name || '').toLowerCase().trim();
  const noEnding = n.replace(/\.(ai|io|app|co|com|dev|new|so|net|org|me|gg|xyz|studio|tech)\b/g, '');
  const noFiller = noEnding.replace(/\b(ai|app|the|by|for|labs?|hq|inc|studio|official)\b/g, ' ');
  const first = noFiller.trim().split(/\s+/)[0] || '';
  return [...new Set([squash(n), squash(noEnding), squash(noFiller), squash(first)])].filter((k) => k.length >= 3);
}
function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** The brand a page calls itself: the part of its title that matches its own domain ("Cotality | Intelligence…"). */
function brandOf(title, domainKey) {
  const parts = String(title || '').replace(/&amp;/g, '&').split(/\s[|–—:·•-]\s|\s*[|–—·•]\s*|:\s/).map((x) => x.replace(/[™®©]/g, '').trim()).filter(Boolean);
  return parts.find((x) => { const k = squash(x); return k.length >= 3 && (domainKey.includes(k) || k.includes(domainKey)); }) || null;
}

/** One tool's phase 2 result. Pure, so it can be tested without files or the network. */
export function matchOne(tool, last, sharedWith = []) {
  const url = cleanUrl(last.finalUrl || tool.websiteUrl) || cleanUrl(tool.websiteUrl);
  if (!url) return { match: 'UNREADABLE', why: 'no usable address' };
  const host = url.hostname.replace(/^www\d?\./, '');
  const domain = baseDomain(host);
  // Hugging Face on huggingface.co is on its own site, not on someone else's store.
  if (STORES.test(host) && !nameKeys(tool.name).some((k) => squash(domain.split('.')[0]).includes(k))) return { match: 'STORE_LINK', why: host };
  const domainKey = squash(domain.split('.')[0]);
  const hostKey = squash(host.split('.').slice(0, -1).join(''));
  const pathKey = squash(url.pathname);
  const titleKey = squash(last.title);
  const keys = nameKeys(tool.name);
  // A near miss in spelling comes first: "Keywords Everwhere" on keywordseverywhere.com would otherwise pass on
  // its first word alone.
  // "Shield AI" on shield.ai is not a spelling difference: the name is compared without words like "AI" and
  // without an ending like ".io". Only the whole name counts here, never its first word alone.
  const plain = String(tool.name || '').toLowerCase().replace(/\.(ai|io|app|co|com|dev|so)\b/g, '');
  const wholes = [...new Set([squash(plain), squash(plain.replace(/\b(ai|app|the|by|for|labs?|hq|inc|studio|official)\b/g, ' '))])].filter((k) => k.length >= 3);
  const found = wholes.some((k) => hostKey.includes(k) || titleKey.includes(k) || pathKey.includes(k));
  const whole = wholes.reduce((best, k) => (distance(k, domainKey) < distance(best, domainKey) ? k : best), wholes[0] || '');
  if (!found && whole.length >= 6 && domainKey.length >= 6 && distance(whole, domainKey) <= 2) {
    return { match: 'SPELLING', why: `the website spells it "${domain.split('.')[0]}"`, suggest: brandOf(last.title, domainKey) || domain.split('.')[0] };
  }
  const inAddress = keys.some((k) => hostKey.includes(k) || pathKey.includes(k) || (domainKey.length >= 4 && k.includes(domainKey)));
  const inTitle = keys.some((k) => titleKey.includes(k));
  if (inAddress || inTitle || last.nameOnPage === true) {
    return sharedWith.length && !inAddress ? { match: 'SHARED_SITE', why: `also ${sharedWith.join(', ')}` } : { match: 'MATCH', why: '' };
  }
  // A page with almost no text is a page that needs a browser: it proves nothing either way.
  if (!last.title && (last.words ?? 0) < 60) return { match: 'UNREADABLE', why: 'the page has no readable text' };
  if (sharedWith.length) return { match: 'WRONG_SITE', why: `same website as ${sharedWith.join(', ')}` };
  const brand = brandOf(last.title, domainKey);
  if (brand) return { match: 'RENAMED', why: `the website calls itself "${brand}"`, suggest: brand };
  return { match: 'WRONG_SITE', why: `the page is "${String(last.title || '').slice(0, 60)}"` };
}

function match() {
  const tools = JSON.parse(readFileSync(TOOLS, 'utf8'));
  const visits = bySlug(readResults());
  const open = [];
  for (const t of tools) { const v = visits.get(t.slug); const last = v?.[v.length - 1]; if (last?.verdict === 'OK') open.push({ t, last }); }
  // Tools that end on the same address (same site and same page) share a website.
  const where = new Map();
  for (const o of open) { const u = cleanUrl(o.last.finalUrl || o.t.websiteUrl); if (!u) continue; const k = `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`; where.set(k, [...(where.get(k) ?? []), o.t.name]); o.k = k; }
  const rows = open.map((o) => ({ ...o, ...matchOne(o.t, o.last, (where.get(o.k) ?? []).filter((n) => n !== o.t.name)) }));
  const order = Object.keys(MATCHES);
  rows.sort((a, b) => order.indexOf(a.match) - order.indexOf(b.match) || a.t.name.localeCompare(b.t.name));
  const cell = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const lines = [['result', 'meaning', 'name', 'slug', 'category', 'saved website', 'ends on', 'page title', 'why', 'suggested name', 'has owner', 'tier'].join(',')];
  const totals = {};
  for (const r of rows) {
    totals[r.match] = (totals[r.match] || 0) + 1;
    lines.push([r.match, MATCHES[r.match], r.t.name, r.t.slug, r.t.category, r.t.websiteUrl, r.last.finalUrl ?? '', r.last.title ?? '', r.why ?? '', r.suggest ?? '', r.t.owned ? 'yes' : 'no', r.t.tier].map(cell).join(','));
  }
  writeFileSync(MATCH_CSV, `${lines.join('\n')}\n`);
  for (const k of order.filter((x) => x !== 'MATCH' && totals[x])) {
    console.log(`\n${k}: ${MATCHES[k]}  (${totals[k]})`);
    for (const r of rows.filter((x) => x.match === k)) console.log(`   ${r.t.name}  (${String(r.last.finalUrl || r.t.websiteUrl).replace(/^https?:\/\//, '').slice(0, 44)})  ${r.why}`);
  }
  console.log(`\n${open.length} ${NOUN} with an open website were compared. ${totals.MATCH || 0} match.`);
  for (const k of order) if (totals[k]) console.log(`  ${String(totals[k]).padStart(5)}  ${k.padEnd(12)} ${MATCHES[k]}`);
  console.log(`\nSaved to ${MATCH_CSV}`);
  console.log('Nothing was visited and nothing in the database was changed. This is a list for review.');
}

async function selftest() {
  const server = createServer((req, res) => {
    const send = (code, html, headers = {}) => { res.writeHead(code, { 'content-type': 'text/html', ...headers }); res.end(html); };
    const long = `<p>${'Our product helps teams write faster with AI. '.repeat(250)}</p>`;
    if (req.url === '/ok') return send(200, `<title>Acme AI writer</title>${long}`);
    if (req.url === '/gone') return send(404, '<title>Not found</title>');
    if (req.url === '/broken') return send(503, 'down');
    if (req.url === '/parked') return send(200, '<title>acme.test</title><p>This domain is for sale. Buy this domain today.</p>');
    if (req.url === '/suspended') return send(200, '<title>Account Suspended</title><p>This account has been suspended.</p>');
    if (req.url === '/blocked') return send(403, '<title>Just a moment...</title>');
    if (req.url === '/challenge') return send(200, '<title>Just a moment...</title><p>Checking your browser</p>', { 'cf-mitigated': 'challenge' });
    if (req.url === '/closed') return send(200, `<title>Acme</title><p>Acme has been discontinued. Thank you.</p>${long}`);
    if (req.url === '/article') return send(200, `<title>Acme blog</title>${long}<p>Tip: when this domain is for sale you can buy this domain.</p>`);
    if (req.url === '/slow') return void setTimeout(() => send(200, 'late'), 3000);
    send(200, 'home');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.ALLOW_LOCAL = '1';
  const cases = [
    ['/ok', 'OK'], ['/gone', 'NOT_FOUND'], ['/broken', 'SERVER_ERROR'], ['/parked', 'PARKED'], ['/suspended', 'SUSPENDED'],
    ['/blocked', 'BLOCKED'], ['/challenge', 'BLOCKED'], ['/closed', 'CLOSED_HINT'], ['/article', 'OK'],
  ];
  let failed = 0;
  for (const [path, want] of cases) {
    const r = await visit({ slug: path, name: 'Acme AI', websiteUrl: base + path });
    const ok = r.verdict === want;
    if (!ok) failed++;
    console.log(`  ${ok ? 'pass' : 'FAIL'}  ${path.padEnd(11)} -> ${r.verdict}${ok ? '' : ` (wanted ${want})`}`);
  }
  const pure = [
    [{ asked: 'https://acme.ai/', finalUrl: 'https://www.acme.ai/home', status: 200, body: 'x' }, 'OK', 'www and a path are the same site'],
    [{ asked: 'https://acme.ai/', finalUrl: 'https://app.acme.ai/', status: 200, body: 'x' }, 'OK', 'a subdomain is the same company'],
    [{ asked: 'https://acme.ai/', finalUrl: 'https://bigcorp.com/acme', status: 200, body: 'x' }, 'MOVED', 'another company'],
    [{ asked: 'https://acme.co.uk/', finalUrl: 'https://other.co.uk/', status: 200, body: 'x' }, 'MOVED', 'two-part endings are not one company'],
    [{ asked: 'https://acme.ai/', finalUrl: 'https://www.hugedomains.com/domain_profile.cfm?d=acme.ai', status: 200, body: 'x' }, 'PARKED', 'led to a domain seller'],
    [{ asked: 'https://acme.ai/', error: 'ENOTFOUND' }, 'NO_DOMAIN', 'no such domain'],
    [{ asked: 'https://acme.ai/', error: 'CERT_HAS_EXPIRED' }, 'BAD_CERTIFICATE', 'expired certificate'],
    [{ asked: 'https://acme.ai/', error: 'timed out' }, 'UNREACHABLE', 'timeout'],
  ];
  for (const [input, want, what] of pure) {
    const got = judge(input).verdict;
    if (got !== want) failed++;
    console.log(`  ${got === want ? 'pass' : 'FAIL'}  ${what.padEnd(38)} -> ${got}${got === want ? '' : ` (wanted ${want})`}`);
  }
  const urls = [['ftp://x.com', false], ['javascript:alert(1)', false], ['', false], ['acme.ai', true], ['http://localhost:3000', true]];
  process.env.ALLOW_LOCAL = '0';
  for (const [u, usable] of [...urls.slice(0, 4), ['http://localhost:3000', false], ['http://192.168.1.5', false]]) {
    const got = !!cleanUrl(u);
    if (got !== usable) failed++;
    console.log(`  ${got === usable ? 'pass' : 'FAIL'}  address "${u}" ${usable ? 'is used' : 'is refused'}`);
  }
  const m = (name, site, title, extra = {}) => matchOne({ name, websiteUrl: site }, { finalUrl: site, title, nameOnPage: false, words: 500, ...extra }, extra.shared || []).match;
  const phase2 = [
    [m('Kaiber', 'https://kaiber.ai/', 'Kaiber'), 'MATCH', 'name in the address'],
    [m('Durable.co', 'https://durable.com/', 'Durable – AI Business Builder'), 'MATCH', 'an ending like ".co" is ignored'],
    [m('ChatGPT Work', 'https://openai.com/chatgpt-work/', 'ChatGPT for work | OpenAI'), 'MATCH', 'name in the page path'],
    [m('Acme Notes', 'https://bigco.com/', 'BigCo', { nameOnPage: true }), 'MATCH', 'name found on the page'],
    [m('CoreLogic', 'https://www.cotality.com/', 'Cotality™ | Intelligence beyond bounds™'), 'RENAMED', 'site uses another name'],
    [m('Keywords Everwhere', 'https://keywordseverywhere.com/', 'Keywords Everywhere | Keyword Research'), 'SPELLING', 'one letter off'],
    [m('Ropes AI', 'https://videotool.com/', 'Text to video in seconds'), 'WRONG_SITE', 'unrelated page'],
    [m('Tyler Reed', 'https://getseam.ai/', 'Seam | Pipeline', { shared: ['Seam AI'] }), 'WRONG_SITE', 'another tool owns this site'],
    [m('Casper AI', 'https://chromewebstore.google.com/detail/x', ''), 'STORE_LINK', 'store page'],
    [m('Intercom', 'https://www.intercom.com/', '', { words: 3 }), 'MATCH', 'empty page but name in the address'],
    [m('Box Notes', 'https://www.zzz.io/', '', { words: 3 }), 'UNREADABLE', 'empty page, nothing to go on'],
  ];
  for (const [got, want, what] of phase2) {
    if (got !== want) failed++;
    console.log(`  ${got === want ? 'pass' : 'FAIL'}  ${what.padEnd(38)} -> ${got}${got === want ? '' : ` (wanted ${want})`}`);
  }
  server.close();
  console.log(failed ? `\n${failed} checks FAILED.` : '\nAll checks passed.');
  process.exit(failed ? 1 : 0);
}

const mode = process.argv[2] || 'check';
if (process.argv[1]?.endsWith('tool-websites.mjs')) {
  mkdirSync(DIR, { recursive: true });
  if (mode === 'selftest') await selftest();
  else if (mode === 'export') {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    try {
      // One read-only transaction: even a mistake in this file could not write to the database.
      const [, rows] = await prisma.$transaction([
        prisma.$executeRawUnsafe('SET TRANSACTION READ ONLY'),
        STARTUPS ? prisma.$queryRaw`
          SELECT s.slug, s.name, s."websiteUrl", 'APPROVED' AS status, 'FREE' AS tier,
                 (s."ownerId" IS NOT NULL OR s."isVerified" OR s."claimStatus"::text IN ('CLAIMED', 'VERIFIED')) AS owned,
                 COALESCE(s.category, '') AS category
          FROM "Startup" s
          WHERE s."deletedAt" IS NULL AND s."isApproved" = true
          ORDER BY s.name` : prisma.$queryRaw`
          SELECT t.slug, t.name, t."websiteUrl", t.status::text AS status, t."listingTier"::text AS tier, (t."ownerId" IS NOT NULL) AS owned,
                 COALESCE(pc.name || ' > ', '') || c.name AS category
          FROM "AiTool" t JOIN "ToolCategory" c ON c.id = t."categoryId" LEFT JOIN "ToolCategory" pc ON pc.id = c."parentId"
          WHERE t."deletedAt" IS NULL AND t.status IN ('APPROVED', 'FEATURED')
          ORDER BY t.name`,
      ]);
      writeFileSync(TOOLS, JSON.stringify(rows));
      console.log(`${rows.length} listed ${NOUN} saved to ${TOOLS}. Nothing was changed.`);
    } finally { await prisma.$disconnect(); }
  } else if (mode === 'report') report();
  else if (mode === 'match') { if (!existsSync(TOOLS)) { console.error('No tool list yet. Run the website check first.'); process.exit(1); } match(); }
  else if (mode === 'check' || mode === 'recheck') {
    if (!existsSync(TOOLS)) { console.error('No tool list yet. Run the export first.'); process.exit(1); }
    const tools = JSON.parse(readFileSync(TOOLS, 'utf8'));
    const visits = bySlug(readResults());
    const today = dayOf(new Date().toISOString());
    const list = mode === 'check'
      ? tools.filter((t) => !visits.has(t.slug))
      // The second look: everything that was not fine last time, except what was already visited again today.
      : tools.filter((t) => { const v = visits.get(t.slug); const last = v?.[v.length - 1]; return last && last.verdict !== 'OK' && !(v.length > 1 && dayOf(last.at) === today); });
    const limit = Number(process.env.LIMIT || 0);
    const todo = limit ? list.slice(0, limit) : list;
    console.log(`${tools.length} ${NOUN} in the list. ${mode === 'check' ? `${tools.length - list.length} already visited.` : ''} Visiting ${todo.length} now, ${PARALLEL} at a time.`);
    if (todo.length) await run(todo, mode === 'check' ? 'visited' : 'visited again');
    report();
  } else { console.error('Use: export, check, recheck, report or selftest.'); process.exit(1); }
}
