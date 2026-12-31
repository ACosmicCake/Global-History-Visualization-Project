// The viewer's data, shared by the live server (server.mjs) and the static build (build-static.mjs), so a local run
// and the published site serve exactly the same JSON: the pin list, and one full record per id.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pinsFormat from './pins-format.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// ATLAS_RECORDS points the data layer at another folder of records (the unit tests use viewer/test/fixtures/records).
export const RECORDS = process.env.ATLAS_RECORDS ? path.resolve(process.env.ATLAS_RECORDS) : path.resolve(HERE, '..', 'atlas', 'records');
const WIKI_LINKS = path.resolve(HERE, '..', 'atlas', 'wiki_links.json');
const WIKI_ALIASES = path.resolve(HERE, '..', 'atlas', 'wiki_aliases.json');
const CAUSES = path.resolve(HERE, '..', 'atlas', 'causes.json');

// Only the fields the engine needs for pins; the full record is fetched on click. The summary is only the hover
// tooltip's teaser, so it is cut to about two lines (it was most of the pin list's size).
const teaser = s => { s = String(s || ''); return s.length <= 180 ? s : s.slice(0, 180).replace(/\s+\S*$/, '') + '…'; };
// Month and day for "on this day", from the record's ISO date or else the date it displays ("24 May 1819", "July 4, 1776").
// Dates before the Gregorian calendar (1582) are left out rather than converted: a Julian date would land on the wrong day.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
function monthDay(r) {
  if (!['day', 'hour', 'minute'].includes(r.when?.precision)) return undefined;
  const pad = n => String(n).padStart(2, '0'), iso = String(r.when.start?.iso || '').match(/^(\d{4})-(\d\d)-(\d\d)/);
  if (iso) return +iso[1] >= 1582 ? `${iso[2]}-${iso[3]}` : undefined;
  if ((r.when.start?.year ?? 0) < 1582) return undefined;
  const d = String(r.when.display || ''), a = d.match(/^(\d{1,2}) ([A-Z][a-z]+),? \d{4}/), b = d.match(/^([A-Z][a-z]+) (\d{1,2}),? \d{4}/);
  const day = a?.[1] ?? b?.[2], month = MONTHS.indexOf((a?.[2] ?? b?.[1] ?? '').toLowerCase());
  return day && month >= 0 ? `${pad(month + 1)}-${pad(day)}` : undefined;
}
// The last year a record's pin shows while browsing. A record's dates stay as sourced, but "still standing" or "still going" is
// not what happened in every year since, and such pins filled the map at every later date. So a long-lived place, or
// anything still open today, shows from its start for 15% of its age, at least 20 years. People keep their whole lives;
// planet-wide records show as chips, not pins, so they keep their full span.
const THIS_YEAR = new Date().getUTCFullYear();
function shownUntil(r) {
  const start = r.when?.start?.year, end = r.when?.end?.year ?? start, global = (r.where?.uncertainty_km ?? 0) >= 5000 || r.where?.geometry?.type === 'global';
  if (global || r.kind === 'person') return end;
  const standing = r.kind === 'place' && end >= (end - start > 100 ? 1950 : THIS_YEAR - 1), stillGoing = end >= THIS_YEAR - 1 && end - start > 100;
  if (!standing && !stillGoing) return end;
  return Math.min(end, start + Math.max(20, (THIS_YEAR - start) * 0.15));
}
function pin(r) {
  return {
    id: r.id, title: r.title, summary: teaser(r.summary), kind: r.kind, scale: r.scale, importance: r.importance?.score ?? 1,
    confidence: r.confidence, domains: r.domains, start: r.when?.start?.year, end: r.when?.end?.year ?? r.when?.start?.year, until: shownUntil(r),
    display: r.when?.display, lat: r.where?.lat, lon: r.where?.lon, global: (r.where?.uncertainty_km ?? 0) >= 5000 || r.where?.geometry?.type === 'global', paleo: r.where?.paleo?.lat != null ? r.where.paleo : null,
    geometry: r.where?.geometry?.type, waypoints: (r.where?.geometry?.waypoints || []).map(w => ({ lat: w.lat, lon: w.lon, year: typeof w.year === 'number' ? w.year : null, date: w.date, label: w.label })),
    regions: (r.where?.geometry?.regions || []).map(g => ({ lat: g.lat, lon: g.lon, name: g.name })),
    outline: r.status === 'outline', steps: (r.animation?.beats || []).length || undefined, updated: r.updated, aliases: (r.aliases || []).map(a => a.name).filter(Boolean),
    region: r.regions?.[0], unc: r.where?.uncertainty_km, md: monthDay(r),
  };
}

// published records plus outlines (amendment A1); stubs and drafts stay out
const parsed = new Map();   // file name -> its last read: only files that changed are read again
let recordsVersion = 0;
export const recordsSeen = () => recordsVersion;
export function published() {
  const out = [], files = fs.readdirSync(RECORDS).filter(f => f.endsWith('.json'));
  if (files.length !== parsed.size) recordsVersion++;
  const here = new Set(files);
  for (const f of parsed.keys()) if (!here.has(f)) parsed.delete(f);
  for (const f of files) {
    const file = path.join(RECORDS, f), at = fs.statSync(file).mtimeMs; let seen = parsed.get(f);
    if (!seen || seen.at !== at) {
      let r;
      try { r = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (e) { if (process.env.CI) throw new Error(`${f}: ${e.message}`); console.error(`skipped ${f}: ${e.message}`); r = null; }
      seen = { at, r }; parsed.set(f, seen); recordsVersion++;
    }
    if (seen.r && (seen.r.status === 'published' || seen.r.status === 'outline') && !seen.r.merged_into) out.push(seen.r);
  }
  return out;
}
// Ids folded into another entry (atlas/tools/merge.mjs). They have no pin of their own; their old address opens that entry.
export function mergedIds(recs = published()) {
  const live = new Set(recs.map(r => r.id));
  return [...parsed.values()].filter(s => s.r?.merged_into && live.has(s.r.merged_into)).map(s => s.r.id);
}

// The pin list in its compact form (pins-format.js): common values left out, and no teasers, which load after the
// first render from teasersPayload. The viewer expands each pin back to the full pin() shape.
export function pinsPayload(recs = published()) {
  return { generated: new Date().toISOString(), count: recs.filter(r => r.status === 'published').length, outlines: recs.filter(r => r.status === 'outline').length, pins: recs.map(r => pinsFormat.compact(pin(r))) };
}
// id -> the short summary shown in the hover tooltip and the panel that opens before the full record arrives
export function teasersPayload(recs = published()) {
  return Object.fromEntries(recs.map(r => [r.id, teaser(r.summary)]));
}

const readLinks = () => { try { return JSON.parse(fs.readFileSync(WIKI_LINKS, 'utf8')); } catch { return {}; } };

// The search index, loaded the first time someone searches: other names (Wikidata labels and aliases, atlas/tools/aliases.mjs),
// the modern place name, and the whole summary. [id, names, place and summary]
export function searchPayload(recs = published()) {
  let wiki = {};
  try { wiki = JSON.parse(fs.readFileSync(WIKI_ALIASES, 'utf8')); } catch {}
  return recs.map(r => [r.id, (wiki[r.id] || []).join('\n'), `${r.where?.modern_name || ''} ${r.summary || ''}`]);
}

// Cause and effect. A record may say what it caused or was caused by; atlas/causes.json holds the links researched
// afterwards, apart from the records: { cause, effect, because, source }, with a source only where the reason comes from
// a web page rather than from the two entries' own text. Each pair is given once; the records' own links come first.
const readCauses = () => { try { return JSON.parse(fs.readFileSync(CAUSES, 'utf8')); } catch { return []; } };
export function causalLinks(recs = published(), extra = readCauses()) {
  const known = new Set(recs.map(r => r.id)), out = new Map(), add = (cause, effect, because, source) => {
    const key = `${cause}|${effect}`, had = out.get(key);
    if (cause === effect || !known.has(cause) || !known.has(effect)) return;
    if (!had) out.set(key, { cause, effect, ...(because ? { because } : {}), ...(source ? { source } : {}) });
    else if (!had.because && because) had.because = because;
  };
  // where both entries give a reason, the one in the entry that was caused stands
  for (const r of recs) for (const x of r.related || []) if (x.type === 'caused_by') add(x.id, r.id, x.because);
  for (const r of recs) for (const x of r.related || []) if (x.type === 'caused' || x.type === 'consequence') add(r.id, x.id, x.because);
  for (const c of extra) add(c.cause, c.effect, c.because, c.source);
  return [...out.values()];
}
// what the viewer loads the first time someone follows a chain of causes: [cause, effect, because]
export const causesPayload = (recs = published()) => causalLinks(recs).map(c => [c.cause, c.effect, c.because || '']);

// Connections a record doesn't list itself: the other side of each link in other records (A "caused" B also shows on B
// as "caused by" A), and other records named word for word in its summary. Worked out here, so no record file changes.
const OPPOSITE = { caused: 'caused_by', caused_by: 'caused', part_of: 'has_part', has_part: 'part_of', related: 'related', same_place: 'same_place', same_person: 'same_person', contemporary: 'contemporary', consequence: 'caused_by' };
const GENERIC_TITLE = /^(the )?[a-z]+( [a-z]+)?$/;   // one or two ordinary lowercase words would match too much
const WEAK = new Set(['related', 'contemporary', 'same_place', 'same_person']);   // a listed link that says less than "caused"
export function linkIndex(recs = published(), causes = causalLinks(recs)) {
  const extra = new Map(), add = (id, link) => (extra.get(id) || extra.set(id, []).get(id)).push(link);
  const listed = new Map(recs.map(r => [r.id, new Set((r.related || []).map(x => x.id))]));
  const seen = new Set(), link = (from, to, type, because) => {
    const key = `${from}|${to}`;
    if (from === to || !listed.has(from) || !listed.has(to) || listed.get(from).has(to) || seen.has(key)) return;
    seen.add(key); add(from, { id: to, type, ...(because ? { because } : {}) });
  };
  // causes first, so a pair a record only calls "related" is shown as cause and effect (recordPayload drops the weaker link)
  const types = new Map(recs.map(r => [r.id, new Map((r.related || []).map(x => [x.id, x.type]))])), cause = (from, to, type, { because, source }) => {
    const has = types.get(from).get(to), key = `${from}|${to}`;
    if ((has && !WEAK.has(has)) || seen.has(key)) return;
    seen.add(key); add(from, { id: to, type, ...(because ? { because } : {}), ...(source ? { source } : {}) });
  };
  for (const c of causes) { cause(c.cause, c.effect, 'caused', c); cause(c.effect, c.cause, 'caused_by', c); }
  for (const r of recs) for (const x of r.related || []) link(x.id, r.id, OPPOSITE[x.type] || 'related', x.because);
  const named = recs.map(r => [r.id, r.title.toLowerCase()]).filter(([, t]) => t.length >= 9 && !GENERIC_TITLE.test(t));
  for (const r of recs) {
    const text = ` ${String(r.summary || '').toLowerCase()} `;
    for (const [id, t] of named) if (id !== r.id && text.includes(t)) { link(r.id, id, 'mentions'); link(id, r.id, 'mentioned_in'); }
  }
  return extra;
}
// Building the index reads every summary against every title, which takes seconds. The live server keeps it ready, and checks for changes after answering, so nobody waits on a click.
let linkCache = { at: 0, index: null, version: -1 };
export function warmLinks() { const recs = published(); if (linkCache.version !== recordsVersion) linkCache = { at: Date.now(), index: linkIndex(recs), version: recordsVersion }; else linkCache.at = Date.now(); }
const liveLinkIndex = () => {
  if (!linkCache.index) warmLinks();
  else if (Date.now() - linkCache.at > 15000) { linkCache.at = Date.now(); setTimeout(warmLinks, 0); }
  return linkCache.index;
};

// `reviewer_note` is the private process note: how the record was checked, which tool did what. Visitors get
// `visitor_note`, what remains uncertain about the history itself: the record's own field when it has one, otherwise
// the reviewer note with the process clauses dropped and first-person wording made neutral. No text is added, so a
// note about process alone leaves nothing to show.
const PROCESS = new RegExp([
  'Coordinator\\b', 'Link to', 'Link\\b', 'Drafted by', 'pipeline', 'machine-checked', 'WebFetch', 'spotcheck', 'HTTP \\d', '\\b40[34]\\b', '\\bqueue\\b', 'as_recorded', 'on upgrade', '\\breviewer\\b', 'Review wording', '\\bplaceholders?\\b', 'Rewritten \\d', 'Reworked from', 'withdrawn draft', 'dropped \\(', 'not researched', 'Beat dated',
  '\\bbatch\\b', 'blocked', 'could not (be )?(open|fetch|read|reach)', 'returned \\d', 'truncated', 'script-driven', '\\bOCR\\b', 'mirror', 'snippet', 'fetch',
  'search (page|lead)', '\\bgate\\b', '\\bsummary\\b', '\\bthe id\\b', '\\bid year\\b', '(3D|\\bno|\\bNo) model', 'model[- ](quality|written|block)', 'Linear \\(shape', '^Shape:', '\\bmesh',
  'confidence set', '\\bshape\\b', 'footprint', '\\bphases\\b', 'no_mesh', 'per instructions', 'unopened', 'record ID', 'P625', 'Coordinates now', 'atlas yet', '\\blinks?\\b', '\\boutline\\b', 'skipped', '^(Removed|Replaced|Tightened|Corrected|Reworded)\\b', 'was read\\b', 'read through', 'not opened', '\\bcitable\\b', '\\bclaimed\\b', 'lookup key',
].join('|'));
const NEUTRAL = [
  [/\b(?:pages?|sources?) I opened\b|\bopened (?:pages?|sources?)\b|\b(?:pages?|sources?) opened\b/g, m => (/pages\b|sources\b/.test(m) ? 'sources consulted' : 'source consulted')],
  [/\bI use(d)?\b/g, 'this record uses'], [/\bI follow(ed)?\b/g, 'this record follows'], [/\bI kept\b/g, 'this record keeps'], [/\bI show(ed)?\b/g, 'this record shows'], [/\bI record(ed)?\b/g, 'this record gives'],
  [/\bproxy\b/gi, 'stand-in'], [/\bcentroid\b/gi, 'centre'], [/^Least sure( of)?:\s*/, ''],
];
function neutralClause(c) {
  if (PROCESS.test(c)) return null;
  for (const [from, to] of NEUTRAL) c = c.replace(from, to);
  return /\b(I|my|opened)\b/.test(c) ? null : c.trim();   // anything still first-person is about the agent's own work
}
export function visitorNote(r) {
  if (typeof r.visitor_note === 'string') return r.visitor_note.trim() || null;
  const clean = String(r.reviewer_note || '').replace(/[{}]?\s*<\/?br\s*\/?>/gi, ' ').replace(/\}\s*$/, '');
  const out = clean.split(/(?<=[.!?])\s+(?=[A-Z("])/).map(s => {
    const parts = s.replace(/[.!?]$/, '').split(/;\s+/).map(neutralClause).filter(Boolean);
    if (!parts.length) return null;
    const t = parts.join('; ');
    return t[0].toUpperCase() + t.slice(1) + '.';
  }).filter(Boolean);
  return out.join(' ') || null;
}

// One record as visitors see it, with its English Wikipedia article attached (atlas/tools/wiki.mjs link): further
// reading, never one of its sources. Internal bookkeeping (changelog, author, parent_reconciliation, reviewer_note)
// stays out. Returns null for an unknown id or a record that is not published.
export function recordPayload(id, links = readLinks(), index = liveLinkIndex(), merged = false) {
  if (!/^-?[a-z0-9-]+$/.test(id)) return null;
  const p = path.join(RECORDS, `${id}.json`);
  if (!fs.existsSync(p)) return null;
  const r = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (r.merged_into) return merged ? null : recordPayload(r.merged_into, links, index, true); // one step, so never a loop
  if (r.status !== 'published' && r.status !== 'outline') return null;
  const { changelog, author, parent_reconciliation, reviewer_note, ...pub } = r;
  pub.visitor_note = visitorNote(r);
  const more = index.get(id);
  if (more) { const better = new Set(more.map(x => x.id)); pub.related = [...(r.related || []).filter(x => !better.has(x.id)), ...more]; }
  if (links[id]) pub.wiki = links[id];
  return pub;
}
export { readLinks, pin, shownUntil, monthDay };
