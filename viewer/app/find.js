// Finding records by words or a date: titles and other names first, then places and summaries. No DOM, so it is tested
// on its own (test/find.test.mjs).
import { NOW } from './time.js';

export const fold = t =>
  String(t ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const words = t => fold(t).replace(/['’]s\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const STOP = new Set(['the', 'of', 'and', 'in', 'a', 'an', 'on', 'to']);

// "1945", "500 BCE", "66 million years ago" as an astronomical year, or null
export function parseDate(q) {
  let m;
  if ((m = q.match(/^(\d+(?:\.\d+)?)\s*(ga|billion(?: years(?: ago)?)?)$/))) return -m[1] * 1e9;
  if ((m = q.match(/^(\d+(?:\.\d+)?)\s*(ma|mya|million(?: years(?: ago)?)?)$/))) return -m[1] * 1e6;
  if ((m = q.match(/^(\d+(?:\.\d+)?)\s*(ka|thousand(?: years(?: ago)?)?)$/))) return (m[1] < 100 ? 2000 : 0) - m[1] * 1e3; // 23 ka is 21,000 BCE
  if ((m = q.match(/^(\d{1,7})\s*(bce|bc)$/))) return 1 - +m[1];
  if ((m = q.match(/^(?:(?:ad|ce)\s*)?(\d{1,4})(?:\s*(?:ad|ce))?$/))) return +m[1] <= NOW ? +m[1] : null;
  return null;
}

// What a person may type to go to a date: all of the above, and "18th century", "5th century BCE", "1960s", "2,500 years
// ago", "c. 1500" or "today", as well as every date the way the strip writes it
export function parseWhen(raw) {
  const q = fold(raw)
    .replace(/,/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:c\.|ca\.?|circa|about|around|~|the|in)\s*(?=\d)/, '');
  let m;
  if (/^(today|now|present)$/.test(q)) return NOW;
  if ((m = q.match(/^(\d+(?:\.\d+)?)\s*(?:years? ago|ya|bp)$/))) return +m[1] < 1e5 ? NOW - m[1] : -m[1]; // older dates are too rough for the 2,000 years since to matter
  if ((m = q.match(/^(\d+(?:\.\d+)?)\s*(kya|bya)$/))) return parseDate(`${m[1]} ${m[2] === 'kya' ? 'ka' : 'ga'}`);
  if ((m = q.match(/^(\d{1,3})(?:st|nd|rd|th) (?:century|c\.?)(?: (bce|bc|ce|ad))?$/)) && +m[1] > 0) {
    const y = /^b/.test(m[2] || '') ? 1 - m[1] * 100 : (m[1] - 1) * 100 + 1;
    return y <= NOW ? y : null;
  }
  if ((m = q.match(/^(\d{2,3}0)s$/))) return +m[1] <= NOW ? +m[1] : null;
  return parseDate(q);
}

// How well a name fits the query: the whole name, the phrase as whole words, the phrase as the start of a word (still
// being typed), or every word somewhere in it
function fit(name, q, qw) {
  if (name === q) return 1;
  const padded = ` ${name} `;
  if (padded.includes(` ${q} `)) return name.startsWith(q) ? 0.72 : 0.68;
  if (padded.includes(` ${q}`)) return 0.5;
  return qw.length && qw.every(w => padded.includes(` ${w}`)) ? 0.4 : 0;
}
const folded = new WeakMap(); // pin → its title and other names, folded once
function namesOf(p) {
  if (!folded.has(p)) folded.set(p, { title: words(p.title.replace(/\s*\([^)]*\)/g, '')) || words(p.title), full: words(p.title), aliases: (p.aliases || []).map(words) });
  return folded.get(p);
}
// The records a query finds, best first. The fit of the name counts most, then how much the record matters and whether
// it has a full story, so "egypt" gives Ancient Egypt before the 2011 revolution. A year finds what began then, then
// what was under way. `index` (id → { names, text }) adds other names and summaries once it has loaded.
export function find(pins, raw, index = null) {
  const q = words(raw);
  if (q.length < 2) return [];
  const forms = [...new Set([q, q.replace(/\b3\b/g, 'iii').replace(/\b2\b/g, 'ii').replace(/\b1\b/g, 'i')])].map(f => [f, f.split(' ').filter(w => !STOP.has(w))]),
    year = parseDate(fold(raw).trim().replace(/,/g, ''));
  const hits = [];
  for (const p of pins) {
    const n = namesOf(p),
      x = index?.get(p.id);
    let s = 0;
    for (const [f, fw] of forms) {
      s = Math.max(s, 100 * fit(n.title, f, fw), 90 * fit(n.full, f, fw), ...n.aliases.map(a => 92 * fit(a, f, fw)), ...(x?.names || []).map(a => 88 * fit(a, f, fw)));
      if (!s && f.length >= 3 && fw.length && x && fw.every(w => x.text.includes(` ${w}`))) s = 8;
    }
    if (year != null && p.start <= year + 0.999 && p.end >= year && p.end - p.start <= 50) s = Math.max(s, Math.floor(p.start) === year ? 60 : 30);
    if (s) hits.push([s + (p.importance || 0) * 5 + (p.outline ? 0 : 6), p]);
  }
  return hits.sort((a, b) => b[0] - a[0] || a[1].start - b[1].start).map(h => h[1]);
}
// the search index as it arrives (rows of id, names one per line, text) → the map find() reads
export const readIndex = rows => new Map(rows.map(([id, names, text]) => [id, { names: String(names).split('\n').map(words).filter(Boolean), text: ` ${fold(text)}` }]));
