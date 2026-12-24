// Tidies the city list of viewer/paleo/people.json: joins a city listed under two spellings and leaves out estimates that
// are plainly slips in the source. Nothing is corrected to a guessed number. build-people.mjs runs it on what it reads;
// run by itself it tidies the file in place, and doing so twice changes nothing.
// Usage: node atlas/tools/people-tidy.mjs
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib.mjs';

// a spelling in the source → the one shown. Two lines that end up with one name at one place become one city
const RENAME = {
  Ahmadabad: 'Ahmedabad', 'Al Ahsa': 'Al-Hasa', Beruit: 'Beirut', Japalpur: 'Jabalpur', Qum: 'Qom', 'Kanauji, Kanauj': 'Kannauj', Kanauji: 'Kannauj',
  Pataliputra: 'Patna', Perspolis: 'Persepolis', Weisbaden: 'Wiesbaden', Xian: "Xi'an",
};
// [city, year or null for the whole line, why]
const DROP = [
  ['Philadelphia', 1914, '17,600,000, between 1,418,000 in 1900 and 2,085,000 in 1925'],
  ['Montevideo', 2000, '13,303,000, after 1,430,000 in 1975; the authors of the dataset name it as implausible'],
  ['Algiers', 1925, '2,220,000, between 140,000 in 1900 and 430,000 in 1950'],
  ['Palermo', 1150, '125, between 90,000 in 1100 and 150,000 in 1200'],
  ['Delhi', 1375, '1,250,000, between 125,000 in 1354 and 125,000 in 1398'],
  ['Baghdad', 1150, '10,000, between 150,000 in 1100 and 100,000 in 1200'],
  ['Shangqi', null, 'placed at Shanghai, 700 km away'],
];

// cities: [name, lat, lon, [year, people, year, people…]]
export function tidy(cities) {
  const out = [];
  for (const [was, lat, lon, flat] of [...cities].sort((a, b) => b[3].length - a[3].length)) { // the longer list leads where two are joined
    const name = RENAME[was] || was;
    let est = flat.flatMap((y, i) => (i % 2 ? [] : [[y, flat[i + 1]]]));
    est = est.filter(([y]) => !DROP.some(d => d[0] === was && (d[1] === null || d[1] === y)));
    const same = out.find(c => c[0] === name && Math.abs(c[1] - lat) < 0.5 && Math.abs(c[2] - lon) < 0.5);
    if (same) same[3].push(...est.filter(([y]) => y < same[3][0][0] || y > same[3].at(-1)[0])), same[3].sort((a, b) => a[0] - b[0]);
    else if (est.length) out.push([name, lat, lon, est]);
  }
  for (const c of out) {
    // Modelski's figures for 2000 often count less of a city than Chandler's for 1975 (London 7.1 million after 10.5), so a
    // fall between the two says nothing: the 1975 one stands
    const [a, b] = c[3].slice(-2);
    if (b && b[0] === 2000 && a[0] >= 1950 && b[1] < a[1]) c[3].pop();
    c[3] = c[3].flat();
  }
  return out.sort((a, b) => a[0].localeCompare(b[0], 'en') || a[1] - b[1]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = path.resolve(ROOT, '..', 'viewer', 'paleo', 'people.json'), d = JSON.parse(fs.readFileSync(file, 'utf8')), n = d.cities.length;
  d.cities = tidy(d.cities);
  fs.writeFileSync(file, JSON.stringify(d));
  console.log(`${n} cities -> ${d.cities.length}, ${d.cities.reduce((s, c) => s + c[3].length / 2, 0)} estimates`);
}
