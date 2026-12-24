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

// a city's dot in pixels across: ten times the people make it a little over twice as wide
export const cityPx = n => Math.min(22, Math.max(2.5, 10 * (n / 1e6) ** 0.34));
// how many cities show from a height: the largest from afar, and more as the camera comes in
export const cityLimit = (alt, small) => Math.round((small ? 60 : 140) / Math.min(1, alt / 1.5) ** 2);

// a number of people in words, rounded to what an estimate can bear
export function fmtPeople(n) {
  const two = v => +v.toPrecision(2);
  if (n >= 999.5e6) return `${(n / 1e9).toFixed(1)} billion`;
  if (n >= 995e3) return `${two(n / 1e6).toLocaleString('en-US')} million`;
  return two(n).toLocaleString('en-US');
}
