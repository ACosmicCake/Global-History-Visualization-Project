// Builds viewer/assets/paleo-crust.png: how old the continental crust is under each spot of the 1,800 Ma map, so the globe can show the crust that already existed before the plate model starts.
//
// No plate model reaches past 1,800 Ma (CAO2024, the oldest in morph.json), and nobody can say where the continents lay before that. What can be said is which crust is older. So older than
// 1,800 Ma the globe holds the continents where they stood at 1,800 Ma and takes away the crust that hadn't formed yet, going back, until only the oldest cratons are left and then none.
// Positions there are a placeholder, and the viewer says so. Only crust that survives today can be shown, so early Earth looks emptier than it was.
//
// The ages come from Hasterok et al. 2022, New maps of global geological provinces and tectonic plates, Earth-Science Reviews 231, 104069 (Zenodo 6586972, CC BY 4.0):
//   point_data/igneous_dates.shp  455,696 dated igneous rocks (avg_age, Ma). Each 1-degree cell takes the 80th percentile of the dates within about 1 degree of it: most of a region's dates
//                                 are later intrusions, so a high percentile says more about when the crust formed than the median does, without trusting a single outlier.
//   cratons.shp                   the provinces with Archean basement (older than 2,500 Ma). Inside them a cell is at least 2,500 Ma old.
// Cells with no dates nearby take the nearest dated cell within 4 degrees. Crust that the plate model already has at 1,800 Ma is at least 1,800 Ma old, so nothing on the 1,800 Ma map is missing
// just past it. Each cell is then carried to where it stood at 1,800 Ma with its rotation in morph.json.
//
// The image is 360 x 180 (1-degree cells, north at the top, starting at 180 W), one channel: 0 where there is no crust, else the age in units of 20 million years (1 to 255).
// Afterwards run atlas/tools/build-cratons.mjs, which adds the craton channel.
// Usage: node atlas/tools/build-crust.mjs <folder holding Hasterok's global_tectonics, unzipped>   (run after build-world.mjs, which writes morph.json)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './lib.mjs';

const dir = process.argv[2];
if (!dir) { console.error('usage: build-crust.mjs <hasterok folder>'); process.exit(1); }
const VIEWER = path.resolve(ROOT, '..', 'viewer'), W = 360, H = 180, UNIT = 20, QUANTILE = 0.8, ARCHEAN = 2500;
const find = name => { const hit = []; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.toLowerCase() === name) hit.push(p); } }; walk(dir); if (!hit.length) throw new Error(`no ${name} under ${dir}`); return hit[0]; };

// ---------- a small reader for ESRI shapefiles (.shp geometry, .dbf attributes)
function readDbf(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(4), headLen = b.readUInt16LE(8), recLen = b.readUInt16LE(10), fields = [];
  for (let o = 32; b[o] !== 0x0d; o += 32) fields.push({ name: b.toString('latin1', o, o + 11).replace(/\0.*$/, ''), len: b[o + 16] });
  return { n, field(name) {
    let off = 1; const f = fields.find(x => { if (x.name.toLowerCase() === name.toLowerCase()) return true; off += x.len; return false; });
    if (!f) throw new Error(`no field ${name} in ${file}: ${fields.map(x => x.name).join(', ')}`);
    return i => b.toString('latin1', headLen + i * recLen + off, headLen + i * recLen + off + f.len).trim();
  } };
}
function readShp(file) {
  const b = fs.readFileSync(file), end = b.readUInt32BE(24) * 2, out = [];
  for (let o = 100; o + 8 <= end;) {
    const len = b.readUInt32BE(o + 4) * 2, c = o + 8, type = b.readInt32LE(c);
    if (type === 1) out.push({ x: b.readDoubleLE(c + 4), y: b.readDoubleLE(c + 12) });
    else if (type === 5) {
      const parts = b.readInt32LE(c + 36), pts = b.readInt32LE(c + 40), starts = [];
      for (let i = 0; i < parts; i++) starts.push(b.readInt32LE(c + 44 + i * 4));
      const p0 = c + 44 + parts * 4, rings = starts.map((s, i) => { const e = i + 1 < parts ? starts[i + 1] : pts, r = []; for (let k = s; k < e; k++) r.push([b.readDoubleLE(p0 + k * 16), b.readDoubleLE(p0 + k * 16 + 8)]); return r; });
      out.push({ rings, box: [b.readDoubleLE(c + 4), b.readDoubleLE(c + 12), b.readDoubleLE(c + 20), b.readDoubleLE(c + 28)] });
    } else out.push(null);
    o = c + len;
  }
  return out;
}
const cellOf = (lon, lat) => Math.min(H - 1, Math.max(0, Math.floor(90 - lat))) * W + ((Math.floor(lon + 180) % W) + W) % W;

// ---------- dated igneous rocks, binned by cell
const shp = find('igneous_dates.shp'), pts = readShp(shp), age = readDbf(shp.replace(/\.shp$/i, '.dbf')).field('avg_age');
const bins = Array.from({ length: W * H }, () => []);
let used = 0;
pts.forEach((p, i) => { const a = parseFloat(age(i)); if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(a) || a <= 0 || a > 4100) return; bins[cellOf(p.x, p.y)].push(a); used++; });
console.log('igneous dates used', used, 'of', pts.length);
const dated = new Float32Array(W * H).fill(-1);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const near = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy; if (yy >= 0 && yy < H) near.push(...bins[yy * W + ((x + dx + W) % W)]); }
  if (near.length < 3) continue;
  near.sort((a, b) => a - b); dated[y * W + x] = near[Math.min(near.length - 1, Math.floor(near.length * QUANTILE))];
}
// ---------- Archean basement
const cratons = readShp(find('cratons.shp')).filter(Boolean), archean = new Uint8Array(W * H);
const inside = (lon, lat, rings) => { let n = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi) n = !n; } return n; };
for (const c of cratons) for (let y = 0; y < H; y++) { const lat = 90 - y - 0.5; if (lat < c.box[1] || lat > c.box[3]) continue; for (let x = 0; x < W; x++) { const lon = -180 + x + 0.5; if (lon >= c.box[0] && lon <= c.box[2] && inside(lon, lat, c.rings)) archean[y * W + x] = 1; } }
console.log('cratons', cratons.length, 'covering', archean.reduce((s, v) => s + v, 0), 'cells');

// ---------- each cell of today's map: its plate in morph.json, its age, and where it stood at 1,800 Ma
const morph = JSON.parse(fs.readFileSync(path.join(VIEWER, 'paleo', 'morph.json'), 'utf8')), last = morph.times.length - 1;
const grid = new Int32Array(W * H); { let at = 0; for (let i = 0; i < morph.grid.length; i += 2) { grid.fill(morph.grid[i], at, at + morph.grid[i + 1]); at += morph.grid[i + 1]; } }
// nearest dated cell within 4 degrees, for cells with a plate
const filled = dated.slice(), steps = new Int8Array(W * H).fill(-1), queue = [];
for (let i = 0; i < W * H; i++) if (dated[i] >= 0) { steps[i] = 0; queue.push(i); }
for (let h = 0; h < queue.length; h++) { const i = queue[h]; if (steps[i] >= 4) continue; const y = Math.floor(i / W), x = i - y * W; for (const j of [y * W + (x + 1) % W, y * W + (x + W - 1) % W, y ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && steps[j] < 0) { steps[j] = steps[i] + 1; filled[j] = filled[i]; queue.push(j); } }
const turn = (q, v) => { const [w, x, y, z] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])]; };
// the 1,800 Ma map as build-world drew it, so the floor applies to crust that is actually shown there
const world = (() => {
  const png = fs.readFileSync(path.join(VIEWER, 'assets', 'paleo-world.png')), w = png.readUInt32BE(16), h = png.readUInt32BE(20), idat = [];
  for (let o = 8; o < png.length;) { const len = png.readUInt32BE(o), type = png.toString('latin1', o + 4, o + 8); if (type === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + len)); o += len + 12; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (w + 1)], row = raw.subarray(y * (w + 1) + 1, (y + 1) * (w + 1)); for (let x = 0; x < w; x++) { const a = x ? px[y * w + x - 1] : 0, b = y ? px[(y - 1) * w + x] : 0, c = x && y ? px[(y - 1) * w + x - 1] : 0, v = row[x]; let p; if (f === 0) p = 0; else if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1; else { const e = a + b - c, pa = Math.abs(e - a), pb = Math.abs(e - b), pc = Math.abs(e - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } px[y * w + x] = (v + p) & 255; } }
  const k = 109 + (morph.max - 540) / 10 - 1, ox = (k % 11) * W, oy = Math.floor(k / 11) * H, out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out[y * W + x] = px[(oy + y) * w + ox + x];
  return out;
})();
const ages = new Float32Array(W * H), count = new Float32Array(W * H);
let carried = 0, floored = 0;
for (let c = 0; c < W * H; c++) {
  const id = grid[c], q = id >= 0 ? morph.plates[id].q[last] : null; if (!q) continue;
  const y = Math.floor(c / W), x = c - y * W;
  let a = filled[c] >= 0 ? filled[c] : 0; if (archean[c]) a = Math.max(a, ARCHEAN);
  // read at four points per cell, so the turned grid leaves no holes
  for (const [fx, fy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
    const lon = ((-180 + x + fx) * Math.PI) / 180, lat = ((90 - y - fy) * Math.PI) / 180, p = turn(q, [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]);
    const g = cellOf((Math.atan2(p[1], p[0]) * 180) / Math.PI, (Math.asin(Math.max(-1, Math.min(1, p[2]))) * 180) / Math.PI);
    const shown = world[g] >= 128; let b = a; if (shown && b < morph.max) { b = morph.max; floored++; }
    if (b > ages[g]) ages[g] = b; count[g]++;
  }
  carried++;
}
// any cell of land on the 1,800 Ma map that no rock landed on takes its neighbours' age, and at least 1,800 Ma
for (let pass = 0; pass < 3; pass++) { const was = ages.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const g = y * W + x; if (was[g] || world[g] < 128) continue; let best = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const yy = y + dy; if (yy >= 0 && yy < H) best = Math.max(best, was[yy * W + ((x + dx + W) % W)]); } ages[g] = Math.max(best, morph.max); } }
const img = new Uint8Array(W * H); for (let g = 0; g < W * H; g++) img[g] = ages[g] > 0 ? Math.max(1, Math.min(255, Math.round(ages[g] / UNIT))) : 0;

// ---------- write the PNG
const crcTable = Array.from({ length: 256 }, (_, k) => { let c = k; for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
const rows = Buffer.alloc((W + 1) * H); for (let y = 0; y < H; y++) { rows[y * (W + 1)] = 0; for (let x = 0; x < W; x++) rows[y * (W + 1) + 1 + x] = img[y * W + x]; }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 0;
const out = path.join(VIEWER, 'assets', 'paleo-crust.png');
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
const area = min => { let s = 0, all = 0; for (let y = 0; y < H; y++) { const c = Math.cos(((90 - y - 0.5) * Math.PI) / 180); for (let x = 0; x < W; x++) { all += c; if (ages[y * W + x] >= min) s += c; } } return ((s / all) * 100).toFixed(1) + '%'; };
console.log('cells carried', carried, 'of', W * H, '; quarter-cells raised to the model age because the 1,800 Ma map shows them', floored, 'of', carried * 4);
console.log('share of the globe with crust at least as old as 1.8, 2.0, 2.5, 3.0, 3.5, 4.0 Ga:', [1800, 2000, 2500, 3000, 3500, 4000].map(area).join(' '));
console.log('paleo-crust.png', fs.statSync(out).size, 'bytes');
