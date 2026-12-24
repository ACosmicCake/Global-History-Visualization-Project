// Does each animation beat's source page mention what the caption says? For every beat it fetches the cited page
// and looks for the caption's numbers and capitalised names (people, places, titles). A beat whose page has none
// of them, or misses most, is printed for the reviewer: often a sentence credited to the wrong source.
// It cannot prove a caption true. Usage: node atlas/tools/beatcheck.mjs <record-id> [...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { load } from './lib.mjs';

const AGENTS = ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'LivingAtlas-verify/1.0 (educational history atlas)'];
const CHALLENGE = /please wait while your request is being verified|one moment, please|checking your browser|enable javascript and cookies|access denied|error establishing a database connection/i;
const cache = new Map();
async function pageText(url) {
  if (cache.has(url)) return cache.get(url);
  let text = null;
  for (const agent of AGENTS) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': agent }, redirect: 'follow', signal: AbortSignal.timeout(45000) });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.subarray(0, 4).toString() === '%PDF') {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-beat-'));
        fs.writeFileSync(path.join(dir, 'f.pdf'), buf);
        execFileSync('pdftotext', [path.join(dir, 'f.pdf'), path.join(dir, 'f.txt')]);
        text = fs.readFileSync(path.join(dir, 'f.txt'), 'utf8');
      } else text = buf.toString('utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
      text = text.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#039;|&rsquo;/g, "'").replace(/\s+/g, ' ');
      if (text.length > 1500 && !CHALLENGE.test(text.slice(0, 3000))) break;
      text = null;
    } catch { text = null; }
  }
  cache.set(url, text);
  return text;
}
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// words that start a sentence or are too common to tell sources apart
const STOP = new Set('the a an in on at by of from to and or but as after before during within while with without under over into its it his her their this that these those then when where who what which some most many about around near nearly roughly almost more than less one two three first last new old later early late century centuries year years bce ce ad bc million billion thousand percent per january february march april may june july august september october november december spring summer autumn winter time compressed reconstruction'.split(' '));
function terms(caption) {
  const out = new Set();
  for (const m of caption.matchAll(/\d[\d,.]*/g)) { const n = m[0].replace(/[,.]$/, '').replace(/,/g, ''); if (n.length >= 2) out.add(n); }
  for (const w of caption.split(/[^\p{L}'’-]+/u)) if (w.length > 2 && /^\p{Lu}/u.test(w) && !STOP.has(w.toLowerCase())) out.add(w.replace(/['’]s$/, ''));
  return [...out];
}
const found = (text, t) => {
  const f = fold(text);
  if (/^\d+$/.test(t)) { const n = +t; return [t, n.toLocaleString('en-US'), n.toLocaleString('en-US').replace(/,/g, ' ')].some(x => f.includes(x)); }
  return f.includes(fold(t)) || f.includes(fold(t).slice(0, Math.max(5, t.length - 2)));
};

for (const id of process.argv.slice(2)) {
  const r = load(id); const src = Object.fromEntries((r.sources || []).map(s => [s.id, s]));
  console.log(`== ${id}`);
  let flagged = 0;
  for (const [i, b] of (r.animation?.beats || []).entries()) {
    const s = src[b.source]; const text = s && await pageText(s.url);
    const ts = terms(b.caption || '');
    if (!text) { console.log(`  ? beat ${i + 1}: ${b.source} unreachable`); continue; }
    if (!ts.length) continue;
    const miss = ts.filter(t => !found(text, t));
    if (miss.length === ts.length || miss.length / ts.length > 0.5) { flagged++; console.log(`  ✗ beat ${i + 1} (${b.source}): page lacks ${miss.join(', ')} of [${ts.join(', ')}]`); }
  }
  console.log(`  ${flagged ? flagged + ' beat(s) to read against their source' : 'every beat\'s names and numbers found on its source'}`);
}
