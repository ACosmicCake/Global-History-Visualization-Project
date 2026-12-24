// Builds the best-guess motion of the cratons before 1,800 Ma, older than any plate model, from the measured poles and published joins in atlas/cratons.json (its "basis" lists the studies).
//
//   viewer/assets/paleo-crust.png  Red: the age the viewer uses, in units of 20 million years (0 for no crust). Green: which craton in cratons.json the spot belongs to. Blue: the age build-crust.mjs found.
//                                  Red is blue except where crust younger than 1,880 Ma, or of no known age, is on the 1,800 Ma map: there the map is a stand-in for coasts nobody knows, and the land wears back
//                                  toward the older crust between 1,800 and 2,100 Ma instead of vanishing at once. Every spot goes with a craton: its own, or the nearest.
//   viewer/paleo/cratons.json      Each craton's rotation every 20 million years, as a quaternion [w, x, y, z] acting on its 1,800 Ma position (geographic unit vectors, x toward 0 E, z north).
//                                  1,800 Ma is no rotation, so the motion joins CAO2024 there, and starts at the speed that model ends with.
//
// A pole fixes a craton's latitude and heading, but not its longitude or polarity. Those, small shifts within each pole's error, and the ages with no evidence at all are chosen by simulated annealing (seeded, so
// a rerun gives the same answer): the least motion that keeps the cratons from overlapping and honours the joins. Between ages the motion is a smooth curve with no stops at the measured ages.
// The report at the end compares every pole with the finished path, including poles that were not used because the craton was joined to another at that age.
//
// Usage: node atlas/tools/build-cratons.mjs [steps] [seed]   (after build-crust.mjs; the search can settle in different places, so compare the cost of a few seeds and make the best the default)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './lib.mjs';

const VIEWER = path.resolve(ROOT, '..', 'viewer'), W = 360, H = 180, UNIT = 20, T0 = 1800, T1 = 3500, STEP = 20, GONE = 2100;
const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'cratons.json'), 'utf8')), N = src.cratons.length, indexOf = new Map(src.cratons.map((c, i) => [c.name, i]));
const rad = d => (d * Math.PI) / 180, deg = r => (r * 180) / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const xyz = (lon, lat) => [Math.cos(rad(lat)) * Math.cos(rad(lon)), Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat))];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };
const between = (a, b) => deg(Math.acos(clamp(dot(a, b), -1, 1)));
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
const inv = q => [q[0], -q[1], -q[2], -q[3]];
const turn = (q, v) => { const [w, x, y, z] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])]; };
const about = (axis, a) => { const s = Math.sin(rad(a) / 2); return [Math.cos(rad(a) / 2), axis[0] * s, axis[1] * s, axis[2] * s]; };
const expq = v => { const a = Math.hypot(...v); return a < 1e-12 ? [1, 0, 0, 0] : about(v.map(x => x / a), a); };   // a rotation as axis times degrees
const logq = q => { const s = q[0] < 0 ? -1 : 1, n = Math.hypot(q[1], q[2], q[3]); if (n < 1e-12) return [0, 0, 0]; const a = deg(2 * Math.atan2(n, s * q[0])); return [q[1], q[2], q[3]].map(v => (s * v * a) / n); };
const part = (a, b, f) => qmul(expq(logq(qmul(b, inv(a))).map(v => v * f)), a);
const move = (a, b) => { const w = 1 + dot(a, b); if (w > 1e-9) { const q = [w, ...cross(a, b)], n = Math.hypot(...q); return q.map(v => v / n); } return about(unit(cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), 180); };
const cellOf = v => { const lon = deg(Math.atan2(v[1], v[0])), lat = deg(Math.asin(clamp(v[2], -1, 1))); return clamp(Math.floor(90 - lat), 0, H - 1) * W + ((Math.floor(lon + 180) % W) + W) % W; };
const centreOf = i => xyz(-180 + (i % W) + 0.5, 90 - Math.floor(i / W) - 0.5);
let seed = Number(process.argv[3]) || 2; const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

// ---------- PNG in and out
function readPng(file) {
  const png = fs.readFileSync(file), w = png.readUInt32BE(16), h = png.readUInt32BE(20), type = png[25], ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[type], idat = [];
  for (let o = 8; o < png.length;) { const len = png.readUInt32BE(o), t = png.toString('latin1', o + 4, o + 8); if (t === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + len)); o += len + 12; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), row = w * ch, px = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const v = raw[y * (row + 1) + 1 + x], a = x >= ch ? px[y * row + x - ch] : 0, b = y ? px[(y - 1) * row + x] : 0, c = x >= ch && y ? px[(y - 1) * row + x - ch] : 0;
      let p = 0; if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1; else if (f === 4) { const e = a + b - c, pa = Math.abs(e - a), pb = Math.abs(e - b), pc = Math.abs(e - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * row + x] = (v + p) & 255;
    }
  }
  return { w, h, ch, px };
}
const crcTable = Array.from({ length: 256 }, (_, k) => { let c = k; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
function writeRgb(file, rgb) {
  const rows = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) { rows[y * (W * 3 + 1)] = 0; rows.set(rgb.subarray(y * W * 3, (y + 1) * W * 3), y * (W * 3 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}

// ---------- which craton each spot of the 1,800 Ma map belongs to
const crustFile = path.join(VIEWER, 'assets', 'paleo-crust.png'), crust = readPng(crustFile), age = new Uint8Array(W * H);
const found = crust.ch > 2 && crust.px.some((v, k) => k % crust.ch === 2 && v) ? 2 : 0;   // blue once this has run, red straight from build-crust.mjs
for (let i = 0; i < W * H; i++) age[i] = crust.px[i * crust.ch + found];
const morph = JSON.parse(fs.readFileSync(path.join(VIEWER, 'paleo', 'morph.json'), 'utf8')), last = morph.times.length - 1;
const grid = new Int32Array(W * H); { let at = 0; for (let i = 0; i < morph.grid.length; i += 2) { grid.fill(morph.grid[i], at, at + morph.grid[i + 1]); at += morph.grid[i + 1]; } }
// the model's rotation of each craton at 1,800 Ma, from the plate most of it rides on, and how fast that plate was turning then
const model = [], pace = [], centres = [], id = new Uint8Array(W * H);
src.cratons.forEach((c, k) => {
  const cells = []; for (let i = 0; i < W * H; i++) { const lon = -180 + (i % W) + 0.5, lat = 90 - Math.floor(i / W) - 0.5; if (grid[i] >= 0 && morph.plates[grid[i]].q[last] && c.boxes.some(([w, e, s, n]) => lon >= w && lon <= e && lat >= s && lat <= n)) cells.push(i); }
  const tally = new Map(); for (const i of cells) tally.set(grid[i], (tally.get(grid[i]) || 0) + 1);
  const plate = morph.plates[[...tally].sort((a, b) => b[1] - a[1])[0][0]], q = unit(plate.q[last]), was = unit(plate.q[last - 1]);
  model.push(q); pace.push(logq(qmul(q, inv(was))).map(v => v / (morph.times[last] - morph.times[last - 1])));
  // a box can catch slivers the model carries far away; those are left to whichever craton they end up beside
  let sum = [0, 0, 0];
  for (const i of cells) { const p = unit(morph.plates[grid[i]].q[last]); if (Math.hypot(...logq(qmul(p, inv(q)))) > 25) continue; for (const [fx, fy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const v = turn(p, xyz(-180 + (i % W) + fx, 90 - Math.floor(i / W) - fy)), g = cellOf(v); if (age[g]) id[g] = k + 1; sum = sum.map((s, j) => s + v[j]); } }
  centres.push(unit(sum));
});
const beside = i => { const y = Math.floor(i / W), x = i - y * W; return [y * W + (x + 1) % W, y * W + (x + W - 1) % W, y ? i - W : -1, y < H - 1 ? i + W : -1].filter(j => j >= 0); };
{ // the rest of the crust goes with the nearest craton. The distance is measured from a slightly displaced spot, so that where cratons part the break is ragged like a coast, not straight like the boxes
  const inner = i => beside(i).every(j => id[j] === id[i] && beside(j).every(h => id[h] === id[i])), owned = []; for (let i = 0; i < W * H; i++) if (id[i] && inner(i)) owned.push({ v: centreOf(i), id: id[i] });
  for (let k = 1; k <= N; k++) if (!owned.some(o => o.id === k)) for (let i = 0; i < W * H; i++) if (id[i] === k) owned.push({ v: centreOf(i), id: k });
  const waves = Array.from({ length: 24 }, (_, n) => ({ way: unit([normal(), normal(), normal()]), size: 9 * 1.12 ** n, phase: random() * 6.283, push: unit([normal(), normal(), normal()]).map(v => (v * 0.045) / 1.09 ** n) }));
  const sway = v => { const o = v.slice(); for (const w of waves) { const s = Math.sin(dot(v, w.way) * w.size + w.phase); for (let d = 0; d < 3; d++) o[d] += w.push[d] * s * 0.5; } return unit(o); };
  for (let i = 0; i < W * H; i++) if (age[i]) { const v = sway(centreOf(i)); let best = -2; for (const o of owned) { const d = dot(o.v, v); if (d > best) { best = d; id[i] = o.id; } } } else id[i] = 0;
}
// ---------- the age the viewer uses: land that is only a stand-in wears back toward the older crust
const shown = age.slice(), YOUNG = T0 / UNIT + 4; let worn = 0;
{
  const steps = new Int16Array(W * H).fill(-1), queue = [], FAR = 14;
  for (let i = 0; i < W * H; i++) if (age[i] >= GONE / UNIT) { steps[i] = 0; queue.push(i); }
  for (let h = 0; h < queue.length; h++) for (const j of beside(queue[h])) if (steps[j] < 0 && age[j]) { steps[j] = steps[queue[h]] + 1; queue.push(j); }
  for (let i = 0; i < W * H; i++) if (age[i] >= T0 / UNIT && age[i] < GONE / UNIT) { const d = steps[i] < 0 ? FAR : Math.min(FAR, steps[i]), least = Math.round(GONE / UNIT - ((GONE / UNIT - YOUNG) * d) / FAR); if (age[i] < YOUNG) { shown[i] = least; worn++; } }
}
const rgb = new Uint8Array(W * H * 3); for (let i = 0; i < W * H; i++) { rgb[i * 3] = shown[i]; rgb[i * 3 + 1] = id[i]; rgb[i * 3 + 2] = age[i]; }

// ---------- the ages where each craton's position is set
// A pose takes a craton from today's coordinates to where it stood. The state holds what the evidence leaves open: a longitude, a polarity and a shift for a pole, everything for a free age.
const UP = [0, 0, 1], state = [], keys = src.cratons.map((c, k) => {
  const joins = (c.joins || []).map(j => ({ ...j, parent: indexOf.get(j.with) })), within = t => joins.some(j => t >= j.from && t <= j.to), list = [];
  if (!within(T0)) list.push({ t: T0, kind: 'model' });
  for (const j of joins) { list.push({ t: j.from, kind: 'join', join: j }, { t: j.to, kind: 'join', join: j }); if (j.fit === 'poles' || j.fit === 'margin') { j.s = j.fit === 'poles' ? { lon: 0, flip: 1, off: [0, 0, 0] } : { q: [1, 0, 0, 0] }; state.push({ k, s: j.s, join: j }); } }
  for (const [t, lat, lon, err, unitName, source] of c.poles || []) if (!within(t)) { const s = { lon: 0, flip: 1, off: [0, 0, 0] }, key = { t, kind: 'pole', pole: xyz(lon, lat), err, s, unitName, source }; list.push(key); state.push({ k, s, key }); }
  for (const t of c.free) if (!within(t)) { const s = { q: [1, 0, 0, 0] }, key = { t, kind: 'free', s }; list.push(key); state.push({ k, s, key }); }
  list.sort((a, b) => a.t - b.t); list.joins = joins; return list;
});
const order = []; { const done = new Set(), visit = k => { if (done.has(k)) return; done.add(k); for (const j of keys[k].joins) visit(j.parent); order.push(k); }; for (let k = 0; k < N; k++) visit(k); }
const heirs = keys.map((_, k) => { const hit = new Set([k]); for (const o of order) if (keys[o].joins.some(j => hit.has(j.parent))) hit.add(o); return order.filter(o => hit.has(o)); });
const poleOf = (k, t) => { const p = src.cratons[k].poles.find(p => p[0] === t); return xyz(p[2], p[1]); };
const fromPole = (pole, s) => qmul(expq(s.off), qmul(about(UP, s.lon), move(pole, [0, 0, s.flip])));
const track = keys.map(() => null);
function fitOf(k, j) {
  if (j.fit === 'model') return qmul(inv(model[j.parent]), model[k]);
  if (j.fit === 'margin') return j.s.q;
  if (j.fit === 'poles') { const a = poleOf(j.parent, j.at), b = poleOf(k, j.at); return qmul(expq(j.s.off), qmul(about(a, j.s.lon), move(b, a.map(v => v * j.s.flip)))); }
  if (j.with === 'Kaapvaal') return VAALBARA;
  return about(xyz(j.fit[1], j.fit[0]), j.fit[2]);
}
function poseAt(k, t) {
  const tr = track[k], j = tr.joins.find(j => t >= j.from && t <= j.to); if (j) return qmul(poseAt(j.parent, t), j.q);
  const ks = tr.keys; let i = 0; while (i < ks.length - 2 && t > ks[i + 1].t) i++;
  const a = ks[i], b = ks[i + 1], h = b.t - a.t, f = clamp((t - a.t) / h, 0, 1);
  // a cubic curve through the two positions, leaving and arriving at the paces there
  const p1 = qmul(expq(a.w.map(v => (v * h) / 3)), a.q), p2 = qmul(expq(b.w.map(v => (-v * h) / 3)), b.q), l = part(a.q, p1, f), m = part(p1, p2, f), n = part(p2, b.q, f);
  return part(part(l, m, f), part(m, n, f), f);
}
function layOut(k) {
  const joins = keys[k].joins.map(j => ({ from: j.from, to: j.to, parent: j.parent, q: fitOf(k, j) }));
  const ks = keys[k].map(key => { const q = key.kind === 'model' ? model[k] : key.kind === 'pole' ? fromPole(key.pole, key.s) : key.kind === 'free' ? key.s.q : qmul(poseAt(indexOf.get(key.join.with), key.t), fitOf(k, key.join)); return { t: key.t, q, key }; });
  const pace1 = ks.slice(1).map((b, i) => logq(qmul(b.q, inv(ks[i].q))).map(v => v / (b.t - ks[i].t)));
  ks.forEach((x, i) => {
    let w; const a = pace1[i - 1], b = pace1[i];
    if (x.key.kind === 'join') { const p = indexOf.get(x.key.join.with), t0 = Math.max(T0, x.t - 1), t1 = Math.min(T1, x.t + 1); w = logq(qmul(poseAt(p, t1), inv(poseAt(p, t0)))).map(v => v / (t1 - t0)); }
    else if (!a) w = x.key.kind === 'model' ? pace[k] : b;
    else if (!b) w = a;
    else { const ha = x.t - ks[i - 1].t, hb = ks[i + 1].t - x.t; w = a.map((v, d) => (v * hb + b[d] * ha) / (ha + hb)); }
    const most = 1.25 * Math.min(a ? Math.hypot(...a) : 9, b ? Math.hypot(...b) : 9), n = Math.hypot(...w); x.w = n > most && x.key.kind !== 'join' ? w.map(v => (v * most) / n) : w;
  });
  track[k] = { keys: ks, joins };
}
// Vaalbara: Pilbara in Kaapvaal's frame, from the two absolute rotations in Salminen et al. 2019, table 6
const VAALBARA = qmul(inv(about(xyz(33.51, 13.87), -152.01)), about(xyz(58.01, 7.31), -206.97));

// ---------- what a good answer looks like
const spots = src.cratons.map(() => []);   // crust about every 4 degrees, in today's coordinates of its craton, with its age
for (let y = 2; y < H; y += 3) { const every = Math.max(3, Math.round(3 / Math.max(0.05, Math.cos(rad(90 - y - 0.5))))); for (let x = 1; x < W; x += every) { const i = y * W + x; if (id[i]) spots[id[i] - 1].push({ v: turn(inv(model[id[i] - 1]), centreOf(i)), ma: shown[i] * UNIT }); } }
const home = centres.map((c, k) => turn(inv(model[k]), c)), checks = []; for (let t = T0 + 40; t <= T1; t += t < 2800 ? 40 : 140) checks.push(t);
const placed = keys.map(() => null);
function place(k) {
  placed[k] = checks.map(t => { const q = poseAt(k, t), c = turn(q, home[k]), v = spots[k].filter(s => s.ma >= t).map(s => turn(q, s.v)); let far = 1; for (const p of v) far = Math.min(far, dot(p, c)); return { c, v, far: Math.acos(clamp(far, -1, 1)) }; });
}
const CLOSE = Math.cos(rad(2.6));
const joinedAt = (a, b, t) => { const root = k => { const j = track[k].joins.find(j => t >= j.from && t <= j.to); return j ? root(j.parent) : k; }; return root(a) === root(b); };
function clash(a, b) {   // spots of one craton lying on another, over all ages
  let s = 0;
  checks.forEach((t, i) => {
    const A = placed[a][i], B = placed[b][i]; if (!A.v.length || !B.v.length || Math.acos(clamp(dot(A.c, B.c), -1, 1)) > A.far + B.far + 0.05) return;
    if (joinedAt(a, b, t) && (keys[a].joins.concat(keys[b].joins)).every(j => t < j.from || t > j.to || Array.isArray(j.fit) || j.fit === 'model')) return;   // a published fit is taken as it is
    for (const p of A.v) for (const q of B.v) if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] > CLOSE) { s++; break; }
  });
  return s;
}
const gap = (a, b, t) => { const pick = k => { const q = poseAt(k, t); return spots[k].filter(s => s.ma >= t).map(s => turn(q, s.v)); }, A = pick(a), B = pick(b); let best = -1; for (const p of A) for (const q of B) best = Math.max(best, dot(p, q)); return deg(Math.acos(clamp(best, -1, 1))); };
const offPole = (k, t, lat, lon) => { const p = between(turn(poseAt(k, t), xyz(lon, lat)), UP); return Math.min(p, 180 - p); };
const DRIFT = t => (t < 2800 ? 0.22 : 0.07);   // degrees per million years expected where there is no evidence: about 2.5 cm a year, and slower where even the plates are in doubt
function effort(k) {
  let e = 0; const ks = track[k].keys;
  for (let i = 1; i < ks.length; i++) {
    const a = ks[i - 1], b = ks[i], h = b.t - a.t; if (track[k].joins.some(j => a.t >= j.from && b.t <= j.to)) continue;
    const r = logq(qmul(b.q, inv(a.q))).map(v => v / h), c = unit(turn(a.q, home[k]).map((v, d) => v + turn(b.q, home[k])[d])), spin = dot(r, c), speed = Math.sqrt(Math.max(0, dot(r, r) - spin * spin)), want = b.key.kind === 'free' || a.key.kind === 'free' ? DRIFT(a.t) : 0;
    e += h * ((speed - want) ** 2 * 4 + spin * spin * 2) + h * 60 * Math.max(0, Math.hypot(speed, spin * 0.8) - 1.2) ** 2;
  }
  for (const s of state) if (s.k === k && s.s.off) e += (Math.hypot(...s.s.off) / (s.key?.err ?? 6)) ** 2 * 2;
  for (const [t, lat, lon, err] of src.cratons[k].poles || []) if (track[k].joins.some(j => t >= j.from && t <= j.to)) e += 0.03 * Math.max(0, offPole(k, t, lat, lon) - err) ** 2;   // a pole from an age when the craton was joined to another
  for (const j of keys[k].joins) if (j.fit === 'margin' || j.fit === 'poles') {
    e += 3 * Math.max(0, gap(k, j.parent, j.from + 40) - 5) ** 2;
    const c = turn(inv(model[j.parent]), centres[j.parent]), p = turn(fitOf(k, j), home[k]); e += 0.5 * Math.max(0, deg(Math.asin(clamp(p[2], -1, 1))) - deg(Math.asin(c[2])) + 6) ** 2;   // south of its centre, in today's coordinates
  }
  return e;
}
const pacts = [...src.near.map(([a, b, t]) => ({ a: indexOf.get(a), b: indexOf.get(b), t })), ...src.apart.map(([a, b, t, d]) => ({ a: indexOf.get(a), b: indexOf.get(b), t, d }))];
const pact = p => (p.d ? 0.12 * (between(turn(poseAt(p.a, p.t), home[p.a]), turn(poseAt(p.b, p.t), home[p.b])) - p.d) ** 2 : 0.4 * Math.max(0, gap(p.a, p.b, p.t) - 7) ** 2);

// ---------- start with each age as close as it can be to the next younger one, then anneal
for (const k of order) {
  layOut(k);
  for (const s of state.filter(s => s.k === k && s.join)) { if (s.join.fit === 'margin') s.s.q = qmul(inv(model[s.join.parent]), qmul(expq([0, 0, 0]), model[k])); let best = null; if (s.join.fit === 'poles') for (const flip of [1, -1]) for (let lon = 0; lon < 360; lon += 5) { s.s.lon = lon; s.s.flip = flip; const d = between(turn(fitOf(k, s.join), home[k]), turn(inv(model[s.join.parent]), centres[s.join.parent])); if (!best || d < best.d) best = { d, lon, flip }; } if (best) { s.s.lon = best.lon; s.s.flip = best.flip; } }
  let prev = null;
  for (const key of keys[k]) {
    if (key.kind === 'model') prev = model[k];
    else if (key.kind === 'join') prev = qmul(poseAt(key.join.parent, key.t), fitOf(k, key.join));
    else if (key.kind === 'free') prev = key.s.q = prev || model[k];
    else { let best = null; for (const flip of [1, -1]) for (let lon = 0; lon < 360; lon += 3) { const q = fromPole(key.pole, { ...key.s, lon, flip }), d = Math.hypot(...logq(qmul(q, inv(prev || model[k])))); if (!best || d < best.d) best = { d, lon, flip, q }; } key.s.lon = best.lon; key.s.flip = best.flip; prev = best.q; }
  }
  layOut(k); place(k);
}
const efforts = keys.map((_, k) => effort(k)), clashes = keys.map((_, a) => keys.map((_, b) => (b > a ? clash(a, b) : 0))), OVER = 3; let pactCost = pacts.map(pact);
const total = () => efforts.reduce((s, v) => s + v, 0) + OVER * clashes.flat().reduce((s, v) => s + v, 0) + pactCost.reduce((s, v) => s + v, 0);
const stepCount = Number(process.argv[2]) || 45000; let cost = total(), best = null; console.log('start', cost.toFixed(0));
const keep = () => state.map(s => structuredClone(s.s)), restore = saved => { state.forEach((s, i) => Object.assign(s.s, structuredClone(saved[i]))); };
for (let n = 0; n < stepCount; n++) {
  const heat = 40 * (1 - n / stepCount) ** 2 + 0.05, reach = 4 + 26 * (1 - n / stepCount), s = state[Math.floor(random() * state.length)], old = structuredClone(s.s), r = random();
  if (s.s.q) s.s.q = qmul(expq([normal(), normal(), normal()].map(v => v * reach * (r < 0.1 ? 3 : 0.6))), s.s.q);
  else if (r < 0.06) { s.s.flip = -s.s.flip; s.s.lon = random() * 360; }
  else if (r < 0.12) s.s.lon = random() * 360;
  else if (r < 0.35) { const most = Math.min(15, s.key?.err ?? 6), v = s.s.off.map(x => x + normal() * most * 0.4), m = Math.hypot(...v); s.s.off = m > most ? v.map(x => (x * most) / m) : v; }
  else s.s.lon += normal() * reach;
  const hit = heirs[s.k], wasTrack = hit.map(k => track[k]), wasPlaced = hit.map(k => placed[k]), wasEffort = efforts.slice(), wasClash = clashes.map(c => c.slice()), wasPact = pactCost;
  for (const k of hit) { layOut(k); efforts[k] = effort(k); }
  let now = efforts.reduce((a, v) => a + v, 0);
  let ok = now < cost + heat * 12;
  if (ok) {
    for (const k of hit) place(k);
    for (const k of hit) for (let b = 0; b < N; b++) if (b !== k) { const [x, y] = k < b ? [k, b] : [b, k]; if (hit.includes(b) && b < k) continue; clashes[x][y] = clash(x, y); }
    pactCost = pacts.map((p, i) => (hit.includes(p.a) || hit.includes(p.b) ? pact(p) : wasPact[i])); now = total(); ok = now < cost || random() < Math.exp((cost - now) / heat);
  }
  if (ok) { cost = now; if (!best || cost < best.cost) best = { cost, saved: keep() }; }
  else { Object.assign(s.s, old); hit.forEach((k, i) => { track[k] = wasTrack[i]; placed[k] = wasPlaced[i]; efforts[k] = wasEffort[k]; }); wasClash.forEach((c, i) => { clashes[i] = c; }); pactCost = wasPact; }
  if (n % 10000 === 0) console.log('step', n, 'cost', cost.toFixed(0), 'best', best?.cost.toFixed(0));
}
restore(best.saved); for (const k of order) { layOut(k); place(k); }

// ---------- write it out
const times = []; for (let t = T0; t <= T1; t += STEP) times.push(t);
const out = { _note: 'Written by atlas/tools/build-cratons.mjs from atlas/cratons.json: a best guess at how the cratons moved before 1,800 Ma, not a reconstruction.', basis: src.basis, times, cratons: [] };
const paths = keys.map((_, k) => { const q = times.map(t => qmul(poseAt(k, t), inv(model[k]))); q[0] = [1, 0, 0, 0]; for (let i = 1; i < q.length; i++) if (q[i].reduce((s, v, d) => s + v * q[i - 1][d], 0) < 0) q[i] = q[i].map(v => -v); return q; });
paths.forEach((q, k) => out.cratons.push({ name: src.cratons[k].name, q: q.map(r => r.map(v => Math.round(v * 1e4) / 1e4)) }));
fs.writeFileSync(path.join(VIEWER, 'paleo', 'cratons.json'), JSON.stringify(out)); writeRgb(crustFile, rgb);

// ---------- how well it did
const at = v => `${deg(Math.asin(clamp(v[2], -1, 1))).toFixed(0)},${deg(Math.atan2(v[1], v[0])).toFixed(0)}`;
console.log('\nmeasured poles against the finished path (degrees off, and the error allowed)');
src.cratons.forEach((c, k) => { for (const [t, lat, lon, err, name] of c.poles || []) { const off = offPole(k, t, lat, lon), used = keys[k].some(x => x.t === t && x.kind === 'pole'); console.log(`  ${c.name.padEnd(15)} ${t}  ${off.toFixed(0).padStart(3)} of ${String(err).padStart(4)}  ${used ? '' : 'not used '}${name}`); } });
console.log('\nfastest motion of each craton (cm a year, at its centre) and where it stood');
src.cratons.forEach((c, k) => { let top = 0, when = 0; for (let i = 1; i < times.length; i++) { const v = between(turn(paths[k][i], centres[k]), turn(paths[k][i - 1], centres[k])) / STEP * 11.1; if (v > top) { top = v; when = times[i - 1]; } } console.log(`  ${c.name.padEnd(15)} ${top.toFixed(1).padStart(5)} at ${when}   ${[1800, 1900, 2000, 2100, 2200, 2440, 2620, 2780, 3500].map(t => `${t}: ${at(turn(poseAt(k, t), home[k]))}`).join('  ')}`); });
console.log('\noverlaps left (spots of crust, summed over', checks.length, 'ages)'); for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) { const s = clash(a, b); if (s > 1) console.log(`  ${src.cratons[a].name} / ${src.cratons[b].name}: ${s}`); }
console.log('\npacts'); for (const p of pacts) console.log(`  ${src.cratons[p.a].name} / ${src.cratons[p.b].name} at ${p.t}: edges ${gap(p.a, p.b, p.t).toFixed(0)}, centres ${between(turn(poseAt(p.a, p.t), home[p.a]), turn(poseAt(p.b, p.t), home[p.b])).toFixed(0)}${p.d ? ` (wanted ${p.d})` : ''}`);
console.log('\ncost', best.cost.toFixed(0), '; crust spots', spots.reduce((s, v) => s + v.length, 0), '; cells of stand-in land that wear back', worn, 'of', age.reduce((s, v) => s + (v > 0), 0), '; cratons.json', fs.statSync(path.join(VIEWER, 'paleo', 'cratons.json')).size, 'bytes; paleo-crust.png', fs.statSync(crustFile).size);
