// Builds what the globe shows of where people lived, 10,000 BCE to today (viewer/app/people.js):
//   viewer/assets/population/<year>.png  people per km² on a half-degree grid, one map for each year in MAPS
//   viewer/paleo/people.json             those years, and the cities with their population estimates
//   the "people" curve in viewer/paleo/vitals.json: everyone alive, the sum of each HYDE map
// Sources, both CC BY 4.0. Keep the downloads outside the repo:
//   population.nc: HYDE 3.3 (Klein Goldewijk, Utrecht University, doi:10.24416/UU01-94FNH0), from the unmodified mirror at
//     zenodo.org/records/23208896
//   the city CSVs: Reba, Reitsma and Seto 2016, Scientific Data 3:160034, figshare 2059494 (Chandler), 2059497 (Modelski,
//     ancient) and 2059500 (Modelski, modern)
// The NetCDF file needs an HDF5 reader, h5wasm, installed outside the repo too (npm install h5wasm --prefix <folder>).
// Usage: node atlas/tools/build-people.mjs <population.nc> <folder with h5wasm> <chandler.csv> <modelskiAncient.csv> <modelskiModern.csv>
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib.mjs';

const [nc, reader, chandler, ancient, modern] = process.argv.slice(2);
if (!modern) { console.error('usage: build-people.mjs <population.nc> <folder with h5wasm> <chandler.csv> <modelskiAncient.csv> <modelskiModern.csv>'); process.exit(1); }
const VIEWER = path.resolve(ROOT, '..', 'viewer');
// close enough together that people never seem to jump, and few enough to stay small. HYDE's own steps are 1,000 years
// before 1 CE, then 100, then 10 from 1700
const MAPS = [-10000, -9000, -8000, -7000, -6000, -5000, -4000, -3000, -2000, -1000, 0, 200, 400, 600, 800, 1000, 1200, 1300, 1400, 1500, 1600, 1700, 1750, 1800, 1850, 1900, 1930, 1950, 1970, 1990, 2010, 2020];

// ---------- the cities
function csv(file) {
  const rows = [], text = fs.readFileSync(file, 'latin1').replace(/^ï»¿/, '');
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}
// the years are columns, BC_2250 or AD_800; BC n is the astronomical year 1 - n
const yearOf = h => { const m = /^(BC|AD)_?(\d+)$/i.exec(h.trim()); return m && (m[1].toUpperCase() === 'BC' ? 1 - +m[2] : +m[2]); };
function readCities(file) {
  const [head, ...rows] = csv(file), col = n => { const i = head.findIndex(h => h.trim().toLowerCase() === n); if (i < 0) throw new Error(`${file}: no column ${n}`); return i; };
  const years = head.map(yearOf), [C, LA, LO] = [col('city'), col('latitude'), col('longitude')], out = [];
  for (const r of rows) {
    const lat = parseFloat(r[LA]), lon = parseFloat(r[LO]), name = (r[C] || '').trim();
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue; // the authors could not place it
    const est = years.flatMap((y, i) => { const n = parseFloat(String(r[i] ?? '').replace(/,/g, '')); return y != null && n > 0 ? [[y, n]] : []; });
    if (est.length) out.push({ name, lat, lon, est });
  }
  if (!out.length) throw new Error(`${file}: no cities read`);
  return out;
}
const fold = s => s.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
const near = (a, b) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180)) < 0.5;
// one city, one line: Chandler's estimates where there are any, Modelski's before and after them. The two count a city
// differently, so their estimates are never mixed within a period
const cities = [];
for (const c of [...readCities(chandler), ...readCities(ancient), ...readCities(modern)]) {
  const same = cities.find(d => fold(d.name) === fold(c.name) && near(c, d));
  if (!same) { cities.push({ ...c, est: [...c.est] }); continue; }
  const ys = same.est.map(e => e[0]), first = Math.min(...ys), last = Math.max(...ys);
  same.est.push(...c.est.filter(([y]) => y < first || y > last));
}
for (const c of cities) c.est.sort((a, b) => a[0] - b[0]);
cities.sort((a, b) => fold(a.name) < fold(b.name) ? -1 : 1);

// ---------- the maps
const { default: h5wasm } = await import(pathToFileURL(path.join(path.resolve(reader), 'node_modules', 'h5wasm', 'dist', 'node', 'hdf5_hl.js')));
await h5wasm.ready;
const f = new h5wasm.File(nc, 'r'), pop = f.get('population');
if (!pop) throw new Error(`no variable "population" among ${f.keys()}`);
const lat = f.get('lat').value, lon = f.get('lon').value, [T, H, W] = pop.shape, fill = Number(pop.attrs._FillValue?.value ?? NaN);
if (H !== 2160 || W !== 4320) throw new Error(`unexpected grid ${pop.shape}`);
if (Math.abs(lon[0] + 180) > 0.1) throw new Error(`unexpected longitudes from ${lon[0]}`);
const north = lat[0] > lat[1], years = yearsOf(f.get('time'));
function yearsOf(time) {
  const units = String(time.attrs.units?.value ?? ''), v = [...time.value].map(Number);
  console.log(`time: ${v.length} steps, ${v[0]} to ${v[v.length - 1]}, units "${units}"`);
  const m = /^(days|years) since (-?\d+)/.exec(units);
  const perYear = /^(365_day|noleap)$/.test(String(time.attrs.calendar?.value ?? '')) ? 365 : 365.2425; // HYDE counts years of 365 days, with no leap days
  const ys = !m ? v : v.map(x => Math.round(m[1] === 'days' ? +m[2] + x / perYear : +m[2] + x));
  if (Math.abs(ys[0] + 10000) > 1 || ys[ys.length - 1] < 2015) throw new Error(`cannot read the years: ${ys[0]} to ${ys[ys.length - 1]}`);
  return ys.map(y => (y === -9999 ? -10000 : y));
}
const GW = 720, GH = 360, S = W / GW, KM2 = 6371.0072 ** 2 * (Math.PI / 360) * 1; // a half-degree strip's area, times the difference of its sines
const outDir = path.join(VIEWER, 'assets', 'population');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const points = [], made = [];
for (let t = 0; t < T; t++) {
  const raw = pop.slice([[t, t + 1], [], []]), sum = new Float64Array(GW * GH);
  let all = 0;
  for (let y = 0; y < H; y++) {
    const row = north ? y : H - 1 - y, gy = Math.floor(y / S);
    for (let x = 0; x < W; x++) {
      const n = Number(raw[row * W + x]);
      if (!(n > 0) || n === fill || n > 1e9) continue;
      all += n;
      sum[gy * GW + Math.floor(x / S)] += n;
    }
  }
  points.push([years[t], all]);
  if (!MAPS.includes(years[t])) continue;
  const grey = new Uint8Array(GW * GH);
  for (let y = 0; y < GH; y++) {
    const area = KM2 * (Math.sin((90 - y / 2) * Math.PI / 180) - Math.sin((90 - (y + 1) / 2) * Math.PI / 180));
    for (let x = 0; x < GW; x++) {
      const d = sum[y * GW + x] / area;
      if (d > 0.1) grey[y * GW + x] = Math.min(255, Math.max(1, Math.round((Math.log10(d) + 1) / 5 * 255))); // 0.1 to 10,000 people per km², by its logarithm
    }
  }
  fs.writeFileSync(path.join(outDir, `${years[t]}.png`), png(grey, GW, GH));
  made.push(years[t]);
}
f.close();
const missing = MAPS.filter(y => !made.includes(y));
if (missing.length) throw new Error(`HYDE has no map for ${missing}; its years are ${years.join(' ')}`);

function png(grey, w, h) { // 8-bit greyscale
  const px = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w + 1); px[o] = 2; // PNG filter: difference from the row above
    for (let x = 0; x < w; x++) px[o + 1 + x] = (grey[y * w + x] - (y ? grey[(y - 1) * w + x] : 0)) & 255;
  }
  const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(zlib.crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(px, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- written out
const r2 = v => +v.toFixed(2);
fs.writeFileSync(path.join(VIEWER, 'paleo', 'people.json'), JSON.stringify({
  source: 'Maps: HYDE 3.3 (Klein Goldewijk, Utrecht University), CC BY 4.0. Cities: Chandler and Modelski, digitised by Reba, Reitsma and Seto 2016, CC BY 4.0.',
  maps: made,
  cities: cities.map(c => [c.name, r2(c.lat), r2(c.lon), c.est.flatMap(([y, n]) => [y, Math.round(n)])]),
}));
const vitalsFile = path.join(VIEWER, 'paleo', 'vitals.json'), vitals = JSON.parse(fs.readFileSync(vitalsFile, 'utf8'));
vitals.series.people = { label: 'People', unit: '', digits: 0, points: points.map(([y, n]) => [+((1950 - y) / 1e6).toFixed(6), +n.toPrecision(3)]).sort((a, b) => a[0] - b[0]), source: 'Everyone alive, summed from the maps of HYDE 3.3 (Klein Goldewijk, Utrecht University). A reconstruction: before about 1700 it rests on few counts, and other estimates differ widely.' };
fs.writeFileSync(vitalsFile, JSON.stringify(vitals));
const size = p => (fs.statSync(p).size / 1024).toFixed(0);
console.log(`${made.length} maps, ${made.map(y => +size(path.join(outDir, `${y}.png`))).reduce((a, b) => a + b, 0)} KB; ${cities.length} cities, ${cities.reduce((n, c) => n + c.est.length, 0)} estimates, people.json ${size(path.join(VIEWER, 'paleo', 'people.json'))} KB`);
for (const [y, n] of points) if ([-10000, 0, 1000, 1500, 1800, 1900, 2000, 2020].includes(y)) console.log(`${y}: ${(n / 1e6).toFixed(0)} million people`);
