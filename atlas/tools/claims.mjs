// Check a draft's evidence: every quote in atlas/inbox/<id>.claims.json must stand on the page it names.
// Usage: node atlas/tools/claims.mjs <record-id> [<record-id> ...]
// The claims file is an array of { at, source, quote }: `at` is "beat 3", "what", "how", "why", "card", "number 2",
// "who 1" or "perspective 1"; `source` is a source id in the record; `quote` is up to 25 words copied from the page.
// Prints what is missing and writes atlas/inbox/<id>.checked.json with a verdict per claim.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, load } from './lib.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
const ENTITIES = { amp: '&', nbsp: ' ', quot: '"', lt: '<', gt: '>', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: '-', mdash: '-', hellip: '...' };
const plain = s => s
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? ' ');
// Letters and digits only, so that quote marks, dashes, footnote marks and line breaks don't matter.
const norm = s => plain(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\[\d+\]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '');

// Some sites (PubMed Central among them) answer a browser user agent with a bot check but serve an honest one.
const UA_HONEST = 'LivingAtlas-claims/1.0 (educational history atlas)';
const CHALLENGE = /checking your browser|verify you are (a )?human|enable javascript and cookies|captcha|cf-chl|just a moment\.\.\./i;
async function get(url, ua) {
  const res = await fetch(url, { headers: { 'User-Agent': ua, Accept: 'text/html,application/pdf,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.subarray(0, 4).toString() !== '%PDF' && CHALLENGE.test(buf.toString('utf8').slice(0, 20000))) throw new Error('bot check page');
  return buf;
}
// pdftotext comes with Git for Windows; outside Git Bash it may not be on PATH.
const PDFTOTEXT = [process.env.PDFTOTEXT, 'C:/Program Files/Git/mingw64/bin/pdftotext.exe'].find(p => p && fs.existsSync(p)) || 'pdftotext';
async function page(url) {
  const buf = await get(url, UA).catch(() => get(url, UA_HONEST));
  if (buf.subarray(0, 4).toString() !== '%PDF') {
    return norm(buf.toString('utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<sup[\s\S]*?<\/sup>/gi, ' ').replace(/<[^>]+>/g, ' '));
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-claims-'));
  fs.writeFileSync(path.join(dir, 'f.pdf'), buf);
  execFileSync(PDFTOTEXT, [path.join(dir, 'f.pdf'), path.join(dir, 'f.txt')]);
  return norm(fs.readFileSync(path.join(dir, 'f.txt'), 'utf8'));
}

let bad = 0;
for (const id of process.argv.slice(2)) {
  const rec = load(id);
  const claims = JSON.parse(fs.readFileSync(path.join(ROOT, 'inbox', `${id}.claims.json`), 'utf8'));
  const urls = new Map(rec.sources.map(s => [s.id, s.url])), pages = new Map();
  for (const src of new Set(claims.map(c => c.source))) {
    if (!urls.has(src)) { pages.set(src, new Error('not a source of this record')); continue; }
    pages.set(src, await page(urls.get(src)).catch(e => e));
  }
  for (const c of claims) {
    const p = pages.get(c.source);
    const parts = c.quote.split(/\.\.\.|…/).map(norm).filter(Boolean);
    c.verdict = p instanceof Error ? `page not read: ${p.message}` : !parts.length ? 'empty quote' : parts.every(q => p.includes(q)) ? 'found' : 'NOT ON PAGE';
  }
  const beats = rec.animation?.beats || [];
  const unbacked = beats.map((b, i) => [i + 1, b.source]).filter(([n, s]) => !claims.some(c => c.at === `beat ${n}` && c.source === s)).map(([n]) => `beat ${n} has no quote from its source`);
  const missing = claims.filter(c => c.verdict !== 'found');
  bad += missing.length + unbacked.length;
  fs.writeFileSync(path.join(ROOT, 'inbox', `${id}.checked.json`), JSON.stringify(claims, null, 1) + '\n');
  console.log(`${id}: ${claims.length - missing.length} of ${claims.length} quotes found on their page`);
  for (const c of missing) console.log(`  ✗ ${c.at} (${c.source}) ${c.verdict}: ${c.quote}`);
  for (const u of unbacked) console.log(`  ✗ ${u}`);
}
process.exit(bad ? 1 : 0);
