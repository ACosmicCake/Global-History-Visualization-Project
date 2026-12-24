// Builds the best-guess motion of the cratons before 1,800 Ma, older than any plate model, from the keyframes in atlas/cratons.json (its "basis" lists the studies they follow).
//
//   viewer/assets/paleo-crust.png  gains its craton channel: red stays the crust's age (build-crust.mjs), green says which craton in cratons.json the spot belongs to (0 for none, which stays put).
//                                  Each craton is picked out by its boxes on today's map and carried to 1,800 Ma with its rotation in morph.json; crust next to a craton, up to 8 degrees away, goes with it.
//   viewer/paleo/cratons.json      Each craton's rotation at each keyframe, as a quaternion [w, x, y, z] acting on its 1,800 Ma position (geographic unit vectors, x toward 0 E, z north).
//                                  1,800 Ma is no rotation, so the motion joins CAO2024 there. A keyframe moves the craton's centre along the shortest path to where it is given, then turns it about that centre.
//
// Usage: node atlas/tools/build-cratons.mjs   (after build-crust.mjs)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from './lib.mjs';

const VIEWER = path.resolve(ROOT, '..', 'viewer'), W = 360, H = 180, REACH = 8;
const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'cratons.json'), 'utf8'));
const rad = d => (d * Math.PI) / 180, deg = r => (r * 180) / Math.PI;
const xyz = (lon, lat) => [Math.cos(rad(lat)) * Math.cos(rad(lon)), Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat))];
const unit = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
const turn = (q, v) => { const [w, x, y, z] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])]; };
const cellOf = v => { const lon = deg(Math.atan2(v[1], v[0])), lat = deg(Math.asin(Math.max(-1, Math.min(1, v[2])))); return Math.min(H - 1, Math.max(0, Math.floor(90 - lat))) * W + ((Math.floor(lon + 180) % W) + W) % W; };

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
for (let i = 0; i < W * H; i++) age[i] = crust.px[i * crust.ch];
const morph = JSON.parse(fs.readFileSync(path.join(VIEWER, 'paleo', 'morph.json'), 'utf8')), last = morph.times.length - 1;
const grid = new Int32Array(W * H); { let at = 0; for (let i = 0; i < morph.grid.length; i += 2) { grid.fill(morph.grid[i], at, at + morph.grid[i + 1]); at += morph.grid[i + 1]; } }
const id = new Uint8Array(W * H), sums = src.cratons.map(() => [0, 0, 0]);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const lon = -180 + x + 0.5, lat = 90 - y - 0.5, k = src.cratons.findIndex(c => c.boxes.some(([w, e, s, n]) => lon >= w && lon <= e && lat >= s && lat <= n));
  if (k < 0) continue;
  const p = grid[y * W + x], q = p >= 0 ? morph.plates[p].q[last] : null; if (!q) continue;
  for (const [fx, fy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const v = turn(q, xyz(-180 + x + fx, 90 - y - fy)), g = cellOf(v); if (age[g]) { id[g] = k + 1; } sums[k] = sums[k].map((s, i) => s + v[i]); }
}
{ // crust beside a craton goes with it
  const steps = new Int8Array(W * H).fill(-1), queue = [];
  for (let i = 0; i < W * H; i++) if (id[i]) { steps[i] = 0; queue.push(i); }
  for (let h = 0; h < queue.length; h++) { const i = queue[h]; if (steps[i] >= REACH) continue; const y = Math.floor(i / W), x = i - y * W; for (const j of [y * W + (x + 1) % W, y * W + (x + W - 1) % W, y ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && steps[j] < 0 && age[j]) { steps[j] = steps[i] + 1; id[j] = id[i]; queue.push(j); } }
}
const rgb = new Uint8Array(W * H * 3); for (let i = 0; i < W * H; i++) { rgb[i * 3] = age[i]; rgb[i * 3 + 1] = id[i]; }
writeRgb(crustFile, rgb);

// ---------- each craton's rotation at each keyframe
const centres = sums.map(unit), out = { _note: 'Written by atlas/tools/build-cratons.mjs from atlas/cratons.json: a best guess at how the cratons moved before 1,800 Ma, not a reconstruction.', basis: src.basis, times: src.times, cratons: [] };
const about = (axis, a) => { const s = Math.sin(rad(a) / 2); return [Math.cos(rad(a) / 2), axis[0] * s, axis[1] * s, axis[2] * s]; };
const move = (a, b) => { const ax = cross(a, b), w = 1 + dot(a, b); return w < 1e-9 ? [0, ...unit(cross(a, [0, 0, 1]))] : unit([w, ...ax]); };
src.cratons.forEach((c, k) => {
  const c0 = centres[k], q = src.times.map(t => {
    if (t === src.times[0]) return [1, 0, 0, 0];
    const [lat, lon, spin] = c.at[t], c1 = xyz(lon, lat);
    return qmul(about(c1, spin), move(c0, c1)).map(v => Math.round(v * 1e5) / 1e5);
  });
  for (let i = 1; i < q.length; i++) if (dot(q[i].slice(1), q[i - 1].slice(1)) + q[i][0] * q[i - 1][0] < 0) q[i] = q[i].map(v => -v);
  const share = id.reduce((s, v) => s + (v === k + 1), 0);
  out.cratons.push({ name: c.name, q });
  const fast = q.slice(1).map((v, i) => { const a = q[i], d = Math.abs(a[0] * v[0] + a[1] * v[1] + a[2] * v[2] + a[3] * v[3]); return (deg(2 * Math.acos(Math.min(1, d))) / ((src.times[i + 1] - src.times[i]) / 10)).toFixed(1); });
  console.log(c.name.padEnd(16), 'cells', String(share).padStart(5), ' 1,800 Ma centre', deg(Math.asin(c0[2])).toFixed(0).padStart(4), deg(Math.atan2(c0[1], c0[0])).toFixed(0).padStart(5), ' degrees per 10 My', fast.join(' '));
});
fs.writeFileSync(path.join(VIEWER, 'paleo', 'cratons.json'), JSON.stringify(out));
console.log('cratons.json', fs.statSync(path.join(VIEWER, 'paleo', 'cratons.json')).size, 'bytes; paleo-crust.png', fs.statSync(crustFile).size, 'bytes; spots with no craton', id.reduce((s, v, i) => s + (!v && age[i] > 0), 0), 'of', age.reduce((s, v) => s + (v > 0), 0));
