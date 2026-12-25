// How many people lived where, worked out from paleo/people.json (built by atlas/tools/build-people.mjs). No DOM, so it
// can be tested on its own. The estimates are sparse, and what lies between two of them is only drawn while they stand
// close enough together to join.
const GAP = 400, // two estimates further apart than this are not joined
  FADE = 100, // how long a city lingers past an estimate that leads nowhere, in years
  RECENT = 1970; // a city last counted since then still stands today

// a city's population at a year, and how firmly it can be shown: { n, a }, or null where there is no estimate near.
// est is [year, people, year, people…], oldest first
export function cityAt(est, y) {
  const last = est.length - 2;
  if (y < est[0]) return null; // nothing is guessed before the first estimate
  let i = 0;
  while (i < last && est[i + 2] <= y) i += 2;
  const y0 = est[i],
    n0 = est[i + 1];
  if (i < last && est[i + 2] - y0 <= GAP) {
    const f = (y - y0) / (est[i + 2] - y0);
    return { n: Math.exp(Math.log(n0) + (Math.log(est[i + 3]) - Math.log(n0)) * f), a: 1 }; // cities grow by a share of their size
  }
  if (i === last && y0 >= RECENT) return { n: n0, a: 1 };
  const a = 1 - (y - y0) / FADE;
  return a > 0 ? { n: n0, a } : null;
}

// the two population maps either side of a year and how far between them it lies; null before the first
export function framesAt(years, y) {
  if (y < years[0]) return null;
  let i = years.length - 1;
  while (years[i] > y) i--;
  const j = Math.min(years.length - 1, i + 1);
  return { a: years[i], b: years[j], f: j === i ? 0 : (y - years[i]) / (years[j] - years[i]) };
}

// ---------- people as dots. A population map is a grid of half degrees, from the north-west corner; each grey level is the
// logarithm of people per km², from 0.1 (just above 0) to 10,000 (255), and 0 is nobody
export const MAP_W = 720,
  MAP_H = 360,
  PER_DOT = 250000;
const DENSITY = Float64Array.from({ length: 256 }, (_, v) => (v ? 10 ** ((v / 255) * 5 - 1) : 0));
const cellArea = row => 111.195 ** 2 * 0.25 * Math.cos(((89.75 - row / 2) * Math.PI) / 180); // km²
// a number from 0 to 1 that is always the same for the same n, so a dot keeps its place whenever it is drawn
const chance = n => {
  let h = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
};
// The dots of two maps, laid out together: where each stands, how many dots' worth of people its cell holds in each map
// (held, in pairs), and how many the cell must hold for it to show (need). A cell with too few people for a dot of its
// own shows one by chance, as likely as it is full, so the dots add up to the world's people.
export function crowdOf(a, b) {
  const lat = [],
    lon = [],
    need = [],
    held = [];
  for (let row = 0, k = 0; row < MAP_H; row++) {
    const dots = cellArea(row) / PER_DOT;
    for (let col = 0; col < MAP_W; col++, k++) {
      if (!a[k] && !b[k]) continue;
      const na = DENSITY[a[k]] * dots,
        nb = DENSITY[b[k]] * dots,
        most = Math.max(na, nb);
      for (let i = 0, at = 1 - chance(k * 1024); at < most; i++, at++) {
        lat.push(90 - (row + chance(k * 1024 + i * 2 + 1)) / 2);
        lon.push(-180 + (col + chance(k * 1024 + i * 2 + 2)) / 2);
        need.push(at);
        held.push(na, nb);
      }
    }
  }
  return { lat, lon, need: Float32Array.from(need), held: Float32Array.from(held) };
}
// a dot's size in pixels: finer the more of them crowd a globe of this radius on the screen, so the busiest lands do not fill in solid
export const crowdPx = (dots, radius) => 3 * Math.min(1.25, Math.max(0.4, ((2500 * (radius / 450) ** 2) / Math.max(1, dots)) ** 0.25));

// and how firmly it is drawn: where the dots are at their finest and still touch, they let the land show through
export const crowdDim = (dots, radius) => Math.min(1, Math.max(0.5, 1.6 * ((2500 * (radius / 450) ** 2) / Math.max(1, dots)) ** 0.25));

// a city's ring in pixels across: ten times the people make it about twice as wide
export const cityPx = n => Math.min(13, Math.max(2.5, 7 * (n / 1e6) ** 0.3));
// how many cities show from a height: the largest from afar, and more as the camera comes in
export const cityLimit = (alt, small) => Math.round((small ? 60 : 140) / Math.min(1, alt / 1.5) ** 2);

// a number of people in words, rounded to what an estimate can bear
export function fmtPeople(n) {
  const two = v => +v.toPrecision(2);
  if (n >= 999.5e6) return `${(n / 1e9).toFixed(1)} billion`;
  if (n >= 995e3) return `${two(n / 1e6).toLocaleString('en-US')} million`;
  return two(n).toLocaleString('en-US');
}
