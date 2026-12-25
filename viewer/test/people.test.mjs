// The people on the globe: what is drawn between a city's estimates, and what is not
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_H, MAP_W, PER_DOT, cityAt, cityLimit, cityPx, crowdOf, crowdPx, fmtPeople, framesAt } from '../app/people-data.js';

test('a city shows from its first estimate, and never before', () => {
  assert.equal(cityAt([100, 50000, 200, 70000], 99), null);
  const c = cityAt([100, 50000, 200, 70000], 100);
  assert.ok(Math.round(c.n) === 50000 && c.a === 1);
});
test('between two near estimates it grows by a share of its size', () => {
  const c = cityAt([1000, 10000, 1200, 40000], 1100);
  assert.ok(Math.abs(c.n - 20000) < 1 && c.a === 1);
});
test('estimates too far apart are not joined: it fades, is gone, and returns', () => {
  const est = [-2000, 60000, 800, 90000];
  assert.equal(cityAt(est, -1950).a, 0.5);
  assert.equal(cityAt(est, -1000), null);
  assert.deepEqual(cityAt(est, 800), { n: 90000, a: 1 });
});
test('a last estimate fades in the past but holds to today when recent', () => {
  assert.equal(cityAt([1200, 80000], 1400), null);
  assert.deepEqual(cityAt([1950, 1e6, 2000, 2e6], 2026), { n: 2e6, a: 1 });
});
test('coming closer brings out more cities', () => {
  assert.equal(cityLimit(3, false), 140);
  assert.ok(cityLimit(0.5, false) > 1000 && cityLimit(1.9, true) < cityLimit(1.9, false));
});
test('the maps either side of a date', () => {
  assert.equal(framesAt([-10000, 0, 1000], -10001), null);
  assert.deepEqual(framesAt([-10000, 0, 1000], 500), { a: 0, b: 1000, f: 0.5 });
  assert.deepEqual(framesAt([-10000, 0, 1000], 2026), { a: 1000, b: 1000, f: 0 });
});
test('rings grow with the city and numbers are rounded', () => {
  assert.ok(cityPx(1e4) < cityPx(1e5) && cityPx(1e5) < cityPx(1e6) && cityPx(1e9) === 13);
  assert.deepEqual([4321, 451234, 1234567, 300123456, 999.9e6, 8.04e9].map(fmtPeople), ['4,300', '450,000', '1.2 million', '300 million', '1.0 billion', '8.0 billion']);
});

// a map of one even density, in the grey levels the files use
const evenly = perKm2 => new Uint8Array(MAP_W * MAP_H).fill(Math.round(((Math.log10(perKm2) + 1) / 5) * 255));
const showing = (c, map) => [...c.need].filter((n, i) => c.held[i * 2 + map] > n).length;
test('the dots add up to the people on the map', () => {
  const c = crowdOf(evenly(1), evenly(10)),
    sphere = 4 * Math.PI * 6371 ** 2;
  [1, 10].forEach((d, map) => {
    const real = 10 ** ((evenly(d)[0] / 255) * 5 - 1);
    assert.ok(Math.abs((showing(c, map) * PER_DOT) / (sphere * real) - 1) < 0.06, `${showing(c, map)} dots`);
  });
});
test('a dot keeps its place whichever maps it is laid out from, and stays in its cell', () => {
  const place = c => new Set(c.lat.map((lat, i) => `${lat} ${c.lon[i]}`)),
    few = place(crowdOf(evenly(1), evenly(1))),
    many = place(crowdOf(evenly(10), evenly(20)));
  assert.ok(few.size > 100 && [...few].every(p => many.has(p)));
  const one = new Uint8Array(MAP_W * MAP_H);
  one[100 * MAP_W + 200] = 255;
  const c = crowdOf(one, one);
  assert.ok(c.need.length > 50 && c.lat.every(v => v <= 40 && v >= 39.5) && c.lon.every(v => v >= -80 && v <= -79.5));
});
test('nobody on the map, no dots', () => assert.equal(crowdOf(new Uint8Array(MAP_W * MAP_H), new Uint8Array(MAP_W * MAP_H)).need.length, 0));
test('dots get finer as they crowd, and on a small globe', () => {
  assert.ok(crowdPx(30000, 450) < crowdPx(2000, 450) && crowdPx(30000, 250) < crowdPx(30000, 450));
});
