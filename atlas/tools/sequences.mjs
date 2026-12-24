// Check authored sequences against what the player (viewer/sequence.js) can draw. The gate only checks that a beat has an
// action and a caption; this checks that the action draws what it says: known verbs, places it can find, borders that exist
// at the date, dates that can be read and run in order, and pictures that are in the record.
// Usage: node atlas/tools/sequences.mjs [<id> ...] [--full] [--summary]    (default: every record with a sequence)
//   --full: full records only   --summary: counts, then the records with the most problems
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, allRecords } from './lib.mjs';

const VIEWER = path.resolve(ROOT, '..', 'viewer');
class Stub {}
const sandbox = { window: { THREE: { Matrix4: Stub, Vector3: Stub } }, matchMedia: () => ({ matches: false }) };   // only its parsers run here
vm.runInNewContext(fs.readFileSync(path.join(VIEWER, 'sequence.js'), 'utf8'), sandbox);
const { parseAction, spanYear, STORY } = sandbox.window.Sequence;
const SCENES = /^(scene\.|impact\.sequence$|overlay\.wave$|layer\.ocean$|layer\.plates\.scrub$|layer\.scrub$)/;
const FILES = fs.readdirSync(path.join(VIEWER, 'site', 'borders')).map(f => parseInt(f, 10)).filter(Number.isFinite).sort((a, b) => a - b);
const borders = new Map();
export function politiesAt(year) {
  const y = Math.max(-3400, Math.min(2024, Math.floor(year))), bin = FILES.filter(b => b <= y).pop();
  if (!borders.has(bin)) borders.set(bin, JSON.parse(fs.readFileSync(path.join(VIEWER, 'site', 'borders', `${bin}.json`), 'utf8')).features);
  return borders.get(bin).filter(f => f[1] <= y && f[2] >= y).map(f => f[0]);
}
const nums = (a, n) => Array.isArray(a) && a.length >= n && a.length % 2 === 0 && a.every(Number.isFinite);

// error: the player would draw something other than what the beat says. weak: it plays, but shows little.
export function lintSequence(r) {
  const error = [], weak = [], beats = r.animation?.beats || [], wp = r.where?.geometry?.waypoints || [], deep = r.when?.start?.year < -1e6;
  const seen = new Set(), verbs = new Set(); let last = -Infinity;
  beats.forEach((b, i) => {
    const E = m => error.push(`beat ${i + 1}: ${m}`), { name, params: p } = parseAction(b.action), y = spanYear(b.span);
    const at = Number.isFinite(p.lat) && Number.isFinite(p.lon) ? [p.lat, p.lon] : nums(p.at, 2) ? p.at : nums(p.anchor, 2) ? p.anchor : null;
    verbs.add(name); seen.add(String(at || (p.names || p.to || p.points || 'home')));
    if (y == null && !(i && /^\s*\+/.test(b.span))) E(`the date "${b.span}" can't be read`);
    else if (y != null) { if (y < last - 1) weak.push(`beat ${i + 1}: goes back in time`); last = Math.max(last, y); }
    if (STORY.test(name)) {
      if (name === 'polity.show') {
        const year = p.as_of ?? y, there = year == null ? [] : politiesAt(year);
        for (const n of [].concat(p.names || [])) if (!there.includes(String(n))) E(`no border named "${n}" in ${year == null ? '?' : Math.floor(year)}`);
        if (!p.names?.length) E('polity.show names no polity');
      } else if (name === 'chart.bars') { if (!(p.labels?.length >= 2 && p.labels.length === p.values?.length && p.values.every(Number.isFinite))) E('chart.bars needs matching labels and values'); }
      else {
        const pts = p.at || p.points || p.to;
        if (!nums(pts, name === 'route.draw' ? 4 : 2)) E(`${name} needs a list of lat, lon pairs`);
        else for (let k = 0; k < pts.length; k += 2) if (Math.abs(pts[k]) > 90 || Math.abs(pts[k + 1]) > 180) E(`${name}: ${pts[k]}, ${pts[k + 1]} is not a place`);
        if (p.labels && pts && p.labels.length !== pts.length / 2) E(`${name}: ${p.labels.length} labels for ${pts.length / 2} places`);
      }
    } else if (SCENES.test(name) || p.waypoints_ma || (name === 'layer.climate' && /darkness/.test(p.effect))) { /* a scene */ }
    else if (/numbers|counter/.test(name)) { if (!Array.isArray(p.range) && !Number.isFinite(p.value)) E('the counter has no number'); }
    else if (/path|trace|route|march|voyage|migrat/.test(name)) { if (wp.length < 2) E(`${name}, but the record has no route`); }
    else if (/region|fill|area|front/.test(name)) { if (!p.radius_km && !p.radius_m) E(`${name} names an area the player can't find, so it draws a 200 km circle`); }
    else if (name === 'pulse') { /* a ring at its place, 60 km when no size is given */ }
    else if (/^(marker|pin|camera|label)\./.test(name)) { if (!at && !nums(p.to, 2)) E(`${name} has no place the player can find`); }
    else if (name !== 'caption.only' && name !== 'caption') E(`${name} is not drawn: only a ring shows`);
    if (b.media != null && !r.media?.[b.media]) E(`no picture ${b.media} in this record`);
    if (String(b.caption).split(/\s+/).length > 45) weak.push(`beat ${i + 1}: caption over 45 words`);
  });
  if (r.tier !== 'outline' && beats.length) {
    if ([...verbs].every(v => /^(pulse|region\.fill|numbers\.counter)$/.test(v)) && !deep) weak.push('only rings, discs and counters');
    if (beats.length >= 4 && seen.size === 1 && !verbs.has('path.trace')) weak.push('every beat is at the same place');
  }
  return { error, weak };
}

if (process.argv[1]?.endsWith('sequences.mjs')) {
  const args = process.argv.slice(2), ids = args.filter(a => !a.startsWith('--')), out = [];
  for (const r of allRecords()) {
    if (!r.animation || (ids.length && !ids.includes(r.id)) || (args.includes('--full') && r.tier === 'outline')) continue;
    out.push({ r, ...lintSequence(r) });
  }
  const bad = out.filter(o => o.error.length), weak = out.filter(o => o.weak.length);
  if (!args.includes('--summary')) for (const o of out) if (o.error.length || o.weak.length) console.log(`${o.r.id} (${o.r.status}, ${o.r.importance?.score}/5)\n${[...o.error.map(e => `  ✗ ${e}`), ...o.weak.map(e => `  ! ${e}`)].join('\n')}`);
  console.log(`${out.length} sequences: ${bad.length} with errors (${bad.reduce((n, o) => n + o.error.length, 0)} beats), ${weak.length} weak`);
  if (args.includes('--summary')) for (const o of [...bad].sort((a, b) => b.error.length - a.error.length).slice(0, 60)) console.log(`${String(o.error.length).padStart(3)}  ${o.r.id} (${o.r.status}, ${o.r.importance?.score}/5)`);
  process.exit(ids.length && bad.length ? 1 : 0);
}
