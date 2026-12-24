// Attribution check (coordinator review, spec 7 step 6): does each cited page actually contain the figures
// credited to it? Fetches every source a record cites for numbers or dates (cached per run) and looks for the
// recorded values in a few written forms. Prints NOT FOUND lines for the reviewer; it cannot prove a fact true.
// Usage: node atlas/tools/verify.mjs <record-id> [...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { load } from './lib.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';
// some hosts (PubMed Central, Nominatim) answer a browser-like agent with a bot check but serve an honest one
const UA_HONEST = 'LivingAtlas-verify/1.0 (educational history atlas)';
// a bot check or an error page is not the source: count it as unreachable, not as a missing number
const CHALLENGE = /please wait while your request is being verified|one moment, please|checking your browser|enable javascript and cookies|access denied|error establishing a database connection|mysqli_real_connect/i;
const cache = new Map();

async function pageText(url) {
  if (cache.has(url)) return cache.get(url);
  let text = null;
  for (const agent of [UA, UA_HONEST]) {
    text = await fetchText(url, agent);
    if (text && text.length > 1500 && !CHALLENGE.test(text.slice(0, 3000))) break;
    text = null;
  }
  cache.set(url, text);
  return text;
}

async function fetchText(url, agent) {
  let text = null;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': agent }, redirect: 'follow', signal: AbortSignal.timeout(45000) });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.subarray(0, 4).toString() === '%PDF') {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-verify-'));
        fs.writeFileSync(path.join(dir, 'f.pdf'), buf);
        execFileSync('pdftotext', ['-table', path.join(dir, 'f.pdf'), path.join(dir, 'f.txt')]);
        text = fs.readFileSync(path.join(dir, 'f.txt'), 'utf8');
      } else text = buf.toString('utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
      text = text.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/[   ]/g, ' ').replace(/\s+/g, ' ');
    }
  } catch {}
  return text;
}

// Written forms of a number: 1234567, 1,234,567, 1 234 567, 1.2 million, 1.23 million, 1234.5
function forms(n) {
  const out = new Set([String(n), n.toLocaleString('en-US'), n.toLocaleString('en-US').replace(/,/g, ' ')]);
  for (const [d, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) if (Math.abs(n) >= d) {
    const v = n / d; for (const p of [0, 1, 2]) { const s = v.toFixed(p); if (Math.abs(+s - v) < 1e-9) out.add(`${s} ${w}`); }
  }
  if (Math.abs(n) < 10000 && !Number.isInteger(n)) out.add(n.toFixed(1));
  const W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
  for (const [d, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'], [100, 'hundred']])
    if (n % d === 0 && n / d <= 20 && n / d >= 1) { out.add(`${W[n / d]} ${w}`); out.add(`${W[n / d]}-${w}`); }
  if (Number.isInteger(n) && n <= 20 && n >= 2) out.add(W[n]);
  // "twenty-four thousand", "three hundred and seventy"
  const T = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const say = k => k <= 20 ? W[k] : k < 100 ? T[Math.floor(k / 10)] + (k % 10 ? '-' + W[k % 10] : '') : null;
  for (const [d, w] of [[1e6, 'million'], [1e3, 'thousand']]) if (n % d === 0 && n / d > 20 && n / d < 100) out.add(`${say(n / d)} ${w}`);
  if (Number.isInteger(n) && n > 20 && n < 1000) {
    const h = Math.floor(n / 100), rest = n % 100, tail = rest ? say(rest) : '';
    if (n < 100) out.add(say(n));
    else { out.add(`${W[h]} hundred${tail ? ' and ' + tail : ''}`); if (tail) out.add(`${W[h]} hundred ${tail}`); }
  }
  return [...out].map(f => f.toLowerCase());
}
// the lower end of a written range shares the scale word with the upper end: "3.3 to 3.6 billion", "400 or 500 thousand",
// "between two and four million"; and a few idioms: "half a million", "one-and-a-half million"
function rangeForms(n) {
  const W = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const out = [];
  for (const [d, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) if (Math.abs(n) >= d / 2) {
    const v = n / d;
    const heads = [0, 1, 2].map(p => v.toFixed(p)).filter(x => Math.abs(+x - v) < 1e-9);
    if (Number.isInteger(v) && v <= 10) heads.push(W[v]);
    for (const h of heads) out.push(new RegExp(`(^|[^\\d.])${h.replace('.', '\\.')}\\s*(to|or|and|–|-)\\s*[\\w.]+\\s+${w}`));
    if (v === 0.5) out.push(new RegExp(`half a ${w}`));
    if (v === 1.5) out.push(new RegExp(`one[- ]and[- ]a[- ]half ${w}`));
  }
  return out;
}
const has = (text, n) => { const t = text.toLowerCase(); return forms(n).some(f => t.includes(f)) || rangeForms(n).some(re => re.test(t)); };

for (const id of process.argv.slice(2)) {
  const r = load(id); const src = Object.fromEntries((r.sources || []).map(s => [s.id, s]));
  let bad = 0, ok = 0, skip = 0;
  console.log(`== ${id}`);
  for (const n of r.numbers || []) {
    const s = src[n.source]; const text = s && await pageText(s.url);
    if (!text) { console.log(`  ? numbers.${n.field}: ${n.source} unreachable (${s?.url})`); skip++; continue; }
    let missing = [...new Set([n.low, n.high])].filter(v => typeof v === 'number' && !has(text, v));
    // a range written on the page as "a ± b" (18.2 ± 1.9 kPa recorded as 16.3 to 20.1)
    if (missing.length && typeof n.low === 'number' && typeof n.high === 'number' && n.high > n.low) {
      const mid = +((n.low + n.high) / 2).toFixed(6), half = +((n.high - n.low) / 2).toFixed(6);
      const t = text.toLowerCase();
      if (forms(mid).some(m => forms(half).some(h => t.includes(`${m} ± ${h}`) || t.includes(`${m}±${h}`) || t.includes(`${m} +/- ${h}`)))) missing = [];
    }
    if (missing.length) { console.log(`  ✗ numbers.${n.field}: ${missing.join(', ')} ${n.unit} not on ${n.source}`); bad++; } else ok++;
  }
  for (const a of r.when?.as_recorded || []) {
    const s = src[a.source]; const text = s && await pageText(s.url);
    if (!text) { skip++; continue; }
    const nums = (a.value.match(/\d[\d,.]*\d|\d/g) || []).map(x => x.replace(/,/g, '')).filter(x => x.length >= 3);
    const missing = nums.filter(x => !text.includes(x) && !has(text, +x));
    if (missing.length) { console.log(`  ✗ as_recorded "${a.value.slice(0, 70)}": ${missing.join(', ')} not on ${a.source}`); bad++; } else ok++;
  }
  console.log(`  ${ok} confirmed, ${bad} not found, ${skip} unreachable`);
}
