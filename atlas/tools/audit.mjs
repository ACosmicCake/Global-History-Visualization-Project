// Ground-up quality audit of the whole atlas. Needs no network.
// Checks every record for data problems, and every animated record's sequence against what the viewer can really play:
// it loads viewer/sequence.js itself, so a span or verb is judged by the same parser the globe uses.
// It also lists the 4-5 topics that still lack a full record, ranked by importance and reader demand.
// Usage: node atlas/tools/audit.mjs [--json out.json] [--md out.md] [--ids a,b,c]
// Prints a digest. Exit code is always 0: this is a worklist, not a gate (check-all.mjs is the gate).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT, allRecords, words, normName, readJSON, today } from './lib.mjs';
import { gate } from './gate.mjs';

const VIEWER = path.resolve(ROOT, '..', 'viewer');
const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };

// ---------- the viewer's own parsers
// THREE is only touched at draw time, apart from a few scratch objects made at load: any class name gives a blank object
const THREE = new Proxy({}, { get: () => function () { return new Proxy({}, { get: () => () => {} }); } });
const sandbox = { window: { THREE }, matchMedia: () => ({ matches: false }), performance: { now: () => 0 }, requestAnimationFrame: () => 0, console };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(VIEWER, 'sequence.js'), 'utf8'), sandbox);
const { parseAction, spanYear } = sandbox.window.Sequence;
const deep = JSON.parse(fs.readFileSync(path.join(VIEWER, 'deeptime.json'), 'utf8'));
// what the player really draws for a beat, mirroring runBeat and sceneFor in sequence.js
const isPt = a => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite);
function effect(name, params, wp, sceneHere) {
  if (sceneHere || name.startsWith('scene.') || (/scrub/.test(name) && Number.isFinite(params.from_ma)) || Array.isArray(params.waypoints_ma) || name === 'impact.sequence' || name === 'overlay.wave' || name === 'layer.ocean' || (name === 'layer.climate' && /darkness/.test(String(params.effect)))) return 'scene';
  if (/arc|arrow|flow|spread/.test(name) && Array.isArray(params.to) && params.to.length >= 2 && params.to.length % 2 === 0 && params.to.every(Number.isFinite) && (isPt(params.from) || Number.isFinite(params.lat))) return 'arc';
  if (wp >= 2 && (/path|trace|route|march|voyage|migrat/.test(name) || (/person|marker/.test(name) && Array.isArray(params.to)))) return 'path';
  if (/numbers|counter/.test(name)) return 'counter';
  if (/region|fill|area|front/.test(name)) return 'region';
  return 'pulse';
}
const PLAIN = /^(pulse|marker\.pulse|caption(\.only)?|camera\.\w+|marker\.pin|pin\.pulse|points?\.pulse|label\.\w+|layer\.\w+)$/;   // verbs that mean a pulse or a caption anyway
const recs = allRecords(), byId = new Map(recs.map(r => [r.id, r])), queue = new Map((readJSON('queue.json', { items: [] }).items || []).map(q => [q.id, q]));
const only = opt('--ids') ? new Set(opt('--ids').split(',')) : null;
const issues = [];      // { id, level: 'fix'|'check', area, msg }
const add = (id, level, area, msg) => issues.push({ id, level, area, msg });
const isFull = r => !r.tier && r.status !== 'stub';
const yearOf = w => (w && typeof w.year === 'number' ? w.year : null);

// ---------- 1. data checks, every record
const titleSeen = new Map();
for (const r of recs) {
  if (only && !only.has(r.id)) continue;
  if (r.status === 'stub') continue;
  const g = gate(r);
  for (const f of g.fail) add(r.id, 'fix', 'gate', f);
  const s = yearOf(r.when?.start), e = yearOf(r.when?.end);
  if (s == null) add(r.id, 'fix', 'when', 'no start year');
  if (s != null && e != null && e < s) add(r.id, 'fix', 'when', `end ${e} is before start ${s}`);
  const lat = r.where?.lat, lon = r.where?.lon;
  if (!(Number.isFinite(lat) && Number.isFinite(lon))) add(r.id, 'fix', 'where', 'no home coordinates');
  else if (Math.abs(lat) > 90 || Math.abs(lon) > 180) add(r.id, 'fix', 'where', `coordinates out of range (${lat}, ${lon})`);
  else if (lat === 0 && lon === 0 && r.where?.geometry?.type !== 'global') add(r.id, 'fix', 'where', 'home pin is 0,0');
  for (const x of r.related || []) {
    if (!byId.has(x.id)) add(r.id, 'fix', 'links', `links to unknown record ${x.id}`);
    else if (x.id === r.id) add(r.id, 'fix', 'links', 'links to itself');
  }
  const key = normName(r.title).replace(/^(the|a)\s+/, '');
  if (titleSeen.has(key)) add(r.id, 'check', 'duplicate', `same title as ${titleSeen.get(key)}`);
  else titleSeen.set(key, r.id);
  // a full record should be the richer of the pair; an outline with no sources at all is a hole
  if (r.tier === 'outline' && !(r.sources || []).length) add(r.id, 'fix', 'sources', 'outline with no sources');
}

// ---------- 2. sequence checks, every record with beats
const seqStats = [];
for (const r of recs) {
  if (only && !only.has(r.id)) continue;
  const beats = r.animation?.beats; if (!Array.isArray(beats) || !beats.length) continue;
  const full = isFull(r), srcIds = new Set((r.sources || []).map(s => s.id));
  const wp = (r.where?.geometry?.waypoints || []).filter(w => !w.via), regions = r.where?.geometry?.regions || [];
  const s = yearOf(r.when?.start), e = yearOf(r.when?.end) ?? s;
  const scene = deep.scenes?.[r.id];
  const site = r.kind === 'place';   // a monument's beats all happen at the monument; its model phases wait for the 3D models
  const places = new Set(), years = [], rich = new Set();
  let atHome = 0, unparsed = 0, prev = -Infinity, backwards = 0; let lastStop = -1;
  beats.forEach((b, i) => {
    const tag = `beat ${i + 1}`;
    const { name, params } = parseAction(b.action);
    const ef = effect(name, params, wp.length, scene && i === (scene.beat || 0));
    if (ef !== 'pulse') rich.add(ef);
    const ownPlace = Number.isFinite(params.lat) && Number.isFinite(params.lon) || isPt(params.at) || isPt(params.anchor);
    if (ef === 'pulse' && !PLAIN.test(name)) add(r.id, full && !ownPlace && !site ? 'fix' : 'check', 'sequence', `${tag}: "${name}" is drawn as a plain pulse${ownPlace ? '' : ' with no place of its own'}`);
    if (full && !site && (ef === 'region' || (ef === 'pulse' && PLAIN.test(name))) && !ownPlace && !isPt(params.to) && !wp.length && regions.length)
      add(r.id, 'fix', 'sequence', `${tag}: no place of its own, so the player puts it at region ${(i % regions.length) + 1} by turn, not where it happened`);
    if (/path|trace|route|march|voyage|migrat/.test(name) && ef === 'pulse' && wp.length < 2) add(r.id, 'fix', 'sequence', `${tag}: ${name} but the record has fewer than 2 waypoints, so it plays as a pulse`);
    if (ef === 'path' && Number.isFinite(params.stop) && (params.stop < 0 || params.stop >= wp.length)) add(r.id, 'fix', 'sequence', `${tag}: path.trace stop ${params.stop} is past the route's last stop (${wp.length - 1}; route-shape "via" points are not counted)`);
    if (ef === 'path' && Number.isFinite(params.stop) && params.stop <= lastStop) add(r.id, 'check', 'sequence', `${tag}: path.trace stop ${params.stop} does not move the route on`);
    if (ef === 'path') lastStop = Number.isFinite(params.stop) ? params.stop : wp.length - 1;
    const y = spanYear(b.span);
    const relative = /^\s*\+/.test(String(b.span));   // "+10m / +1d": time inside one moment, the clock is meant to stay put
    if (y == null && !relative) { unparsed++; add(r.id, 'fix', 'sequence', `${tag}: span "${b.span}" does not parse, so the clock does not move`); }
    else if (y == null) {}
    else {
      years.push(y);
      // a bare year ("1953 / present") is read as 1 January: it is not out of order after a later day in the same year
      const coarse = /^\s*-?\d+\s*(\/|$)/.test(String(b.span)) ? 1 : /^\s*-?\d+-\d\d\s*(\/|$)/.test(String(b.span)) ? 1 / 12 : 0.01;
      // deep prehistory: a step back of under 2% of the age (1,400 years at 70,000 years ago) barely moves the clock
      if (y < prev - Math.max(coarse, Math.abs(prev) > 1e4 ? Math.abs(prev) * 0.02 : 0)) { backwards++; add(r.id, 'fix', 'sequence', `${tag}: span "${b.span}" is earlier than the beat before it`); }
      prev = Math.max(prev, y);
      if (s != null && full) {
        const pad = Math.max(5, Math.abs(e - s) * 0.25, Math.abs(s) * 0.02);
        if (y < s - pad && !b.context) add(r.id, 'check', 'sequence', `${tag}: ${b.span} is well before the record starts (${s})`);
      }
    }
    // where the beat happens, the way the player decides it
    let at = null;
    if (Number.isFinite(params.lat) && Number.isFinite(params.lon)) at = `${(+params.lat).toFixed(2)},${(+params.lon).toFixed(2)}`;
    else if (Array.isArray(params.at) || Array.isArray(params.anchor) || Array.isArray(params.to)) at = JSON.stringify(params.at || params.anchor || params.to);
    else if (/path|trace|route|march|voyage|migrat/.test(name) && wp.length >= 2) at = 'route';
    else if (scene && i === (scene.beat || 0)) at = 'scene';
    else if (/^scene\.|^scrub|impact\.sequence/.test(name)) at = 'scene:' + name;
    else if (wp.length) at = 'waypoint?';
    // a counter keeps the camera where it is and only writes a number, so it has no place to get wrong
    else if (/numbers|counter/.test(name)) at = null;
    else if (regions.length) at = 'region' + (i % regions.length);
    // an area of 3,000 km or more round the home pin is a whole-region or whole-planet beat, not a pin pulse
    else if (/region|fill|area|front/.test(name) && (+params.radius_km || (+params.radius_m || 0) / 1000) >= 3000) at = 'global:' + (params.radius_km || params.radius_m);
    else { at = 'home'; atHome++; }
    // the same pin at a very different scale (crater, then gulf, then planet) still moves the camera: count it as a new view
    const rad = +params.radius_km || (+params.radius_m || 0) / 1000;
    if (at) places.add(at + (rad ? '@' + Math.round(Math.log10(rad)) : ''));
    if (Number.isFinite(params.lat) && (Math.abs(params.lat) > 90 || Math.abs(params.lon) > 180)) add(r.id, 'fix', 'sequence', `${tag}: coordinates out of range`);
    const cw = words(b.caption);
    if (!cw) add(r.id, 'fix', 'sequence', `${tag}: no caption`);
    else if (cw > (full ? 25 : 30)) add(r.id, 'fix', 'sequence', `${tag}: caption is ${cw} words (max ${full ? 25 : 30})`);
    if (b.source && !srcIds.has(b.source)) add(r.id, 'fix', 'sequence', `${tag}: source ${b.source} is not in the record`);
    if (!b.source) add(r.id, 'fix', 'sequence', `${tag}: no source`);
  });
  const caps = beats.map(b => normName(b.caption));
  if (new Set(caps).size < caps.length) add(r.id, 'fix', 'sequence', 'two beats have the same caption');
  const cons = beats.map(b => b.consequence === true);
  if (full && !cons.some(Boolean)) add(r.id, 'fix', 'sequence', 'no consequence beat');
  if (full && cons.some(Boolean) && !cons[cons.length - 1]) add(r.id, 'check', 'sequence', 'the last beat is not a consequence beat');
  if (scene && (scene.beat || 0) >= beats.length) add(r.id, 'fix', 'sequence', `deeptime scene is set for beat ${scene.beat} but there are only ${beats.length}`);
  if (full) {
    if (beats.length < 5) add(r.id, 'check', 'sequence', `only ${beats.length} beats (a full record should tell the event in 5-12)`);
    if (beats.length > 14) add(r.id, 'check', 'sequence', `${beats.length} beats: too long to watch (aim for 5-12)`);
    // a record placed on the whole globe (no site survives, as for LUCA) can only be shown planet-wide: a check, not a fix
    const globe = r.where?.geometry?.type === 'global';
    if (atHome >= 2 && !site) add(r.id, globe ? 'check' : 'fix', 'sequence', `${atHome} beats have no place of their own and all pulse at the home pin`);
    if (places.size <= 1 && beats.length >= 3 && !site) add(r.id, globe ? 'check' : 'fix', 'sequence', 'every beat plays at the same place');
    // do the beats reach across the event, or stop early?
    if (s != null && e != null && e - s > 0 && years.length >= 2) {
      const lo = Math.min(...years), hi = Math.max(...years), cover = (Math.min(hi, e) - Math.max(lo, s)) / (e - s);
      if (cover < 0.5) add(r.id, 'check', 'sequence', `the beats cover only ${Math.round(Math.max(0, cover) * 100)}% of the event's span (${s} to ${e})`);
    }
    if (!rich.size && beats.length >= 4) add(r.id, 'check', 'sequence', 'every beat is a pulse: no route, arc, region, counter or scene shows how the event unfolded');
  }
  seqStats.push({ id: r.id, full, beats: beats.length, places: places.size, rich: rich.size, unparsed, backwards });
}

// ---------- 3. what is still missing: 4-5 topics without a full record, ranked by importance x demand
const backlog = recs.filter(r => r.tier === 'outline' && r.importance?.score >= 4).map(r => {
  const q = queue.get(r.id) || {};
  const demand = q.demand ?? 50, sig = q.significance ?? 50;
  return { id: r.id, title: r.title, score: r.importance.score, demand, sig, year: yearOf(r.when?.start), regions: r.regions || [], rank: r.importance.score * 20 + demand * 0.6 + sig * 0.2 };
}).sort((a, b) => b.rank - a.rank);
const stubs = recs.filter(r => r.status === 'stub').map(r => r.id);

// ---------- 4. balance: full records by era and region, against the 5/5 topics there
const ERA = y => y == null ? '?' : y < -1e8 ? 'deep time' : y < -3e5 ? 'human origins' : y < -3000 ? 'prehistory' : y < 500 ? 'ancient' : y < 1500 ? 'medieval' : y < 1800 ? 'early modern' : y < 1945 ? 'modern' : 'contemporary';
const bal = {};
for (const r of recs) {
  if (r.status === 'stub' || !(r.importance?.score >= 5)) continue;
  const k = ERA(yearOf(r.when?.start)); bal[k] = bal[k] || { five: 0, full: 0 };
  bal[k].five++; if (isFull(r)) bal[k].full++;
}

// ---------- output
const byArea = {}; for (const x of issues) { const k = `${x.level}:${x.area}`; byArea[k] = (byArea[k] || 0) + 1; }
const recsWith = lvl => new Set(issues.filter(x => x.level === lvl).map(x => x.id)).size;
const fullSeq = seqStats.filter(x => x.full);
const out = { date: today(), records: recs.length, full: recs.filter(isFull).length, outlines: recs.filter(r => r.tier === 'outline').length, stubs, byArea, issues, seqStats, backlog, balance: bal };
if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(out, null, 1));

const lines = [`# Atlas audit, ${out.date}`, '', `${out.records} records: ${out.full} full, ${out.outlines} outlines, ${stubs.length} stubs.`,
  `${recsWith('fix')} records have something to fix, ${recsWith('check')} have something to check by eye.`, '', '## Issues by area', '',
  ...Object.entries(byArea).sort((a, b) => b[1] - a[1]).map(([k, n]) => `- ${k}: ${n}`), '',
  '## Sequences of full records', '', `${fullSeq.length} full records have sequences. Median ${median(fullSeq.map(x => x.beats))} beats at ${median(fullSeq.map(x => x.places))} distinct places; ${fullSeq.filter(x => !x.rich).length} use only pulses.`, '',
  '## 5/5 coverage by era (full records / 5-5 topics)', '', ...Object.entries(bal).map(([k, v]) => `- ${k}: ${v.full} / ${v.five}`), '',
  `## Next full records (top 40 of ${backlog.length} outlines rated 4-5, by importance and demand)`, '',
  ...backlog.slice(0, 40).map(b => `- ${b.id} (${b.score}/5, demand ${b.demand})`), '',
  '## Every issue', '', ...groupBy(issues, x => x.id).map(([id, xs]) => `- **${id}**\n${xs.map(x => `  - ${x.level === 'fix' ? '✗' : '?'} ${x.area}: ${x.msg}`).join('\n')}`)];
if (opt('--md')) fs.writeFileSync(opt('--md'), lines.join('\n') + '\n');
if (only) { for (const [id, xs] of groupBy(issues, x => x.id)) { console.log(id); for (const x of xs) console.log(`  ${x.level === 'fix' ? '✗' : '?'} ${x.area}: ${x.msg}`); } if (!issues.length) console.log('no issues'); }
else console.log(lines.slice(0, lines.indexOf('## Every issue')).join('\n'));

function median(a) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
function groupBy(a, f) { const m = new Map(); for (const x of a) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m]; }
