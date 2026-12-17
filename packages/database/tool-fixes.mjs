// Fixes listings whose tool is alive but whose saved details are wrong: an old website address, a misspelled
// name, a name with a stray space. Built from the website check (tool-websites.mjs).
//
//   node tool-fixes.mjs list      writes fix-list.txt from the saved website results. No database. Changes nothing.
//   node tool-fixes.mjs preview   (default) shows what "apply" would change. Changes nothing.
//   node tool-fixes.mjs apply     makes the changes that are ON in the list.
//   node tool-fixes.mjs undo      puts back every value this script changed.
//
// The list is a plain text file: one change per line, "slug | website or name | new value | why".
// A line starting with "#?" is a judgment call and is OFF. Delete the "#? " to switch it on; delete a line to skip it.
// Every change is written to fix-undo.jsonl before it is made, which is what undo reads.
// A listing that a founder owns is never changed by this script: its details are theirs.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { baseDomain, cleanUrl, matchOne } from './tool-websites.mjs';

const DIR = process.env.SITES_DIR || `${process.env.HOME}/udyaibase-tool-sites`;
const LIST = `${DIR}/fix-list.txt`;
const UNDO = `${DIR}/fix-undo.jsonl`;
const mode = process.argv[2] || 'preview';
const squash = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const tidy = (name) => String(name || '').replace(/\s+/g, ' ').trim();

// Fixes that the website check cannot work out by itself, found by reading the listings.
const BY_HAND = [
  { slug: 'tabnine', field: 'name', value: 'Tabnine', why: 'the listing is Tabnine (its link, website and description), but was named Tricentis', on: true },
  { slug: 'keywords-everwhere', field: 'name', value: 'Keywords Everywhere', why: 'the name was misspelled ("Keywords Everwhere")', on: true },
  { slug: 'newletter-pilot', field: 'name', value: 'Newsletter Pilot', why: 'the name was misspelled ("Newletter Pilot")', on: true },
  { slug: 'vidiofy', field: 'name', value: 'Vidofy', why: 'the name was misspelled ("Vidiofy"); the website is vidofy.ai', on: true },
  { slug: 'parchaa', field: 'name', value: 'Parcha', why: 'the name was misspelled ("Parchaa"). Its website now says "Parcha is now Grep AI", so it may need renaming instead', on: false },
];
// Listings whose old address now shows a different product. That is a removal to decide, never a link to "fix".
const NOT_A_FIX = new Set(['rephrase-ai']);

function makeList() {
  const tools = JSON.parse(readFileSync(`${DIR}/tools.json`, 'utf8'));
  const visits = new Map();
  for (const line of readFileSync(`${DIR}/results.jsonl`, 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(line); visits.set(r.slug, [...(visits.get(r.slug) ?? []), r]); }
  const sure = { website: [], name: [], space: [] };
  const maybe = [];
  const byHand = [];
  // Tools that end on the same address share a website: for one of them the link is wrong.
  const where = new Map();
  const keyOf = (t) => { const l = (visits.get(t.slug) ?? []).at(-1); const u = l?.verdict === 'OK' ? cleanUrl(l.finalUrl || t.websiteUrl) : null; return u ? `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}` : null; };
  for (const t of tools) { const k = keyOf(t); if (k) where.set(k, [...(where.get(k) ?? []), t.name]); }
  for (const t of tools) {
    const v = visits.get(t.slug) ?? [];
    const last = v[v.length - 1];
    if (!last) continue;
    if (NOT_A_FIX.has(t.slug)) { byHand.push(`${tidy(t.name)}: its old address now shows a different product. This is one to remove, not to fix.`); continue; }
    const label = tidy(t.name);

    if (last.verdict === 'MOVED' && last.finalUrl) {
      const to = new URL(last.finalUrl);
      const from = cleanUrl(t.websiteUrl);
      const clean = `${to.origin}${to.pathname}`;
      const a = squash(baseDomain(from.hostname).split('.')[0]);
      const b = squash(baseDomain(to.hostname).split('.')[0]);
      const nameKey = squash(label.replace(/\.(ai|io|app|co|com|dev|so)\b/gi, '').replace(/\b(ai|app)\b/gi, ''));
      // The same product on a new address: the two addresses share a name, or the page says "formerly".
      const same = a.includes(b) || b.includes(a) || (nameKey.length >= 3 && squash(to.hostname + to.pathname + (last.title || '')).includes(nameKey)) || /formerly/i.test(last.title || '');
      // An address that now shows a different product is not a fix: that listing is for removal, not here.
      const different = !same && last.nameOnPage === false;
      if (same) sure.website.push(`${t.slug} | website | ${clean} | the old address now leads here`);
      else if (!different) maybe.push(`#? ${t.slug} | website | ${clean} | "${label}" now leads to "${(last.title || '').slice(0, 50)}": renamed, bought, or gone?`);
      else byHand.push(`${label} (${t.websiteUrl}) now opens "${(last.title || '').slice(0, 60)}", which does not mention it. It may be gone: check before fixing.`);
    }
    if (last.verdict === 'NOT_FOUND') {
      const from = cleanUrl(t.websiteUrl);
      if (from && from.pathname.replace(/\/+$/, '') && /^(www\.)?(vimeo|youtube|google|microsoft|adobe)\.com$/.test(from.hostname)) sure.website.push(`${t.slug} | website | ${from.origin}/ | the saved page is gone; the site itself is fine`);
    }
    if (last.verdict === 'OK') {
      const m = matchOne(t, last, (where.get(keyOf(t)) ?? []).filter((n) => n !== t.name));
      // A page title is not a reliable name ("Completely Automated Newsletters with …"), so a spelling fix is
      // applied only when it has been written out by hand above.
      if (m.match === 'SPELLING' && !BY_HAND.some((f) => f.slug === t.slug)) byHand.push(`${label}: the website spells it "${m.suggest}". The right name has to be entered by hand.`);
      if (m.match === 'RENAMED' && m.suggest) maybe.push(`#? ${t.slug} | name | ${m.suggest} | the website now calls itself "${m.suggest}" (listed as "${label}")`);
      if (m.match === 'WRONG_SITE') byHand.push(`${label}: its link (${t.websiteUrl}) is another tool's website. The right address is needed.`);
      if (m.match === 'STORE_LINK') byHand.push(`${label}: its link goes to a store (${t.websiteUrl}), not to its own page.`);
    }
    if (label !== t.name && !BY_HAND.some((f) => f.slug === t.slug && f.on)) sure.space.push(`${t.slug} | name | ${label} | stray space removed`);
  }
  for (const f of BY_HAND) if (tools.some((t) => t.slug === f.slug)) (f.on ? sure.name : maybe).push(`${f.on ? '' : '#? '}${f.slug} | name | ${f.value} | ${f.why}`);

  const lines = [
    '# Fixes for listings whose tool is alive but whose saved details are wrong.',
    '# Every line WITHOUT a # in front will be applied. Delete a line to skip that change.',
    '# Lines starting with "#?" are judgment calls and are OFF. Delete the "#? " to switch one on.',
    '# slug | website or name | new value | why',
    '', '# ── website moved to a new address ──', ...sure.website,
    '', '# ── name misspelled or wrong ──', ...sure.name,
    '', '# ── judgment calls: renamed or bought (OFF) ──', ...maybe,
    '', '# ── stray spaces in names ──', ...sure.space,
  ];
  writeFileSync(LIST, `${lines.join('\n')}\n`);
  console.log(lines.slice(4, lines.indexOf('# ── stray spaces in names ──')).join('\n'));
  console.log(`# ── stray spaces in names ──\n  ${sure.space.length} names have a space at the start or end, or a double space. Each is in the file.`);
  if (byHand.length) console.log(`\nNot fixable by a script (the right value is not known):\n${byHand.map((h) => `  ${h}`).join('\n')}`);
  console.log(`\n${sure.website.length + sure.name.length + sure.space.length} fixes are ON. ${maybe.length} judgment calls are OFF.`);
  console.log(`Saved to ${LIST}\nNothing was changed. Open the file to switch any line on or off.`);
}

const readList = () => readFileSync(LIST, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((l) => { const [slug, field, value, why] = l.split('|').map((x) => x.trim()); return { slug, field, value, why }; });

if (process.argv[1]?.endsWith('tool-fixes.mjs')) {
  if (mode === 'list') makeList();
  else if (!['preview', 'apply', 'undo'].includes(mode)) { console.error('Use: list, preview, apply or undo.'); process.exit(1); }
  else {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    const COLUMN = { website: 'websiteUrl', name: 'name' };
    let done = 0, skipped = 0;
    try {
      if (mode === 'undo') {
        let undoText = '';
        try { undoText = readFileSync(UNDO, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        const records = undoText.split('\n').filter(Boolean).map((l) => JSON.parse(l));
        // Newest first, and only where the value is still the one this script set: a later edit by hand is respected.
        for (const r of records.reverse()) {
          const col = COLUMN[r.field];
          const t = await prisma.aiTool.findUnique({ where: { id: r.id }, select: { id: true, slug: true, [col]: true } });
          if (!t || t[col] !== r.to) { skipped++; continue; }
          await prisma.aiTool.update({ where: { id: t.id }, data: { [col]: r.from } });
          console.log(`  put back  ${t.slug}  ${r.field}: "${r.to}" -> "${r.from}"`);
          done++;
        }
        if (done) writeFileSync(UNDO, '');
        console.log(done ? `\n${done} values put back, ${skipped} left alone (changed again since).` : 'Nothing to undo.');
      } else {
        if (!existsSync(LIST)) { console.error('No list yet. Make it first.'); process.exit(1); }
        const ready = [];
        const shown = { website: 0, name: 0, space: 0 };
        for (const f of readList()) {
          const col = COLUMN[f.field];
          let why = '';
          const t = col ? await prisma.aiTool.findUnique({ where: { slug: f.slug }, select: { id: true, name: true, slug: true, deletedAt: true, ownerId: true, websiteUrl: true } }) : null;
          if (!col) why = `"${f.field}" is not something this script changes`;
          else if (!f.value) why = 'no new value given';
          else if (!t) why = 'not found';
          else if (t.deletedAt) why = 'the listing is deleted';
          else if (t.ownerId) why = 'a founder owns it: its details are theirs to change';
          else if (t[col] === f.value) why = 'already fixed';
          else if (f.field === 'website' && !cleanUrl(f.value)) why = 'the new value is not a web address';
          else if (f.field === 'name' && (f.value.length < 2 || f.value.length > 80)) why = 'the new name is too short or too long';
          if (why) { if (why !== 'already fixed') console.log(`  SKIPPED  ${f.slug} (${f.field}): ${why}`); skipped++; continue; }
          const space = f.field === 'name' && tidy(t.name) === f.value;
          // 100 lines saying "stray space removed" would bury the changes worth reading: those are counted, not listed.
          if (!space) console.log(`  ${mode === 'apply' ? 'fixed' : 'would fix'}  ${t.name.trim()}  ${f.field}: "${t[col]}" -> "${f.value}"`);
          shown[space ? 'space' : f.field]++;
          ready.push({ t, f, col });
        }
        if (shown.space) console.log(`  ${mode === 'apply' ? 'fixed' : 'would fix'}  ${shown.space} names with a stray space`);
        done = ready.length;
        if (mode === 'apply' && ready.length) {
          const at = new Date().toISOString();
          // Written before the change, so an interrupted run can still be undone.
          for (const { t, f, col } of ready) appendFileSync(UNDO, `${JSON.stringify({ id: t.id, slug: t.slug, field: f.field, from: t[col], to: f.value, at })}\n`);
          await prisma.$transaction(ready.map(({ t, f, col }) => prisma.aiTool.update({ where: { id: t.id }, data: { [col]: f.value } })), { timeout: 120_000 });
        }
        console.log(mode === 'apply'
          ? `\n${done} values fixed, ${skipped} skipped. To put them back: ./scripts/tool-fixes.sh undo`
          : `\n${done} values would be fixed (${shown.website} websites, ${shown.name} names, ${shown.space} stray spaces), ${skipped} skipped. Nothing was changed.`);
      }
    } finally { await prisma.$disconnect(); }
  }
}
