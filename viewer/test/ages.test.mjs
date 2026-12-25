// Unit tests for the strip of time (app/ages.js): every date has one place on it, and every place one date.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGES, EARTH, NOW, ageAt, clampT, layAges, presentT, stripWidth, tOf, windowAt, xOf } from '../app/ages.js';

test('the ages follow one another with no gap, from the Earth forming to today', () => {
  assert.equal(AGES.length, 14);
  assert.equal(AGES[0].from, EARTH);
  AGES.forEach((a, i) => i && assert.equal(a.from, AGES[i - 1].to));
  assert.ok(AGES.at(-1).to > NOW);
});
test('a date and its place on the strip lead back to each other', () => {
  for (const t of [EARTH, -4e9, -2.519e8, -6.6e7, -126000, -9700, -3299, -499, 1, 1066, 1914, 1945, 2020]) assert.ok(Math.abs(tOf(xOf(t)) - t) <= Math.abs(t) * 1e-9 + 1e-6, `${t}`);
});
test('later is always further right', () => {
  let last = -1;
  for (const a of AGES) for (const f of [0, 0.3, 0.9]) {
    const x = xOf(a.from + f * (a.to - a.from));
    assert.ok(x > last);
    last = x;
  }
});
test('an age with more records is wider', () => {
  layAges(Array.from({ length: 200 }, () => ({ start: 1000 })));
  const middle = AGES.find(a => a.name === 'Middle Ages'), early = AGES[0];
  assert.equal(middle.count, 200);
  assert.ok(middle.width > early.width);
  assert.equal(stripWidth, AGES.reduce((n, a) => n + a.width, 0));
  layAges();
});
test('ageAt names the age of a date', () => {
  assert.equal(ageAt(-499).name, 'Classical world');
  assert.equal(ageAt(500).name, 'Middle Ages');
  assert.equal(ageAt(-1.5e8).name, 'Dinosaurs');
  assert.equal(ageAt(NOW).name, 'Since 1945');
});
test('the strip ends today and at the start of the Earth', () => {
  // The clock moves between the two readings, so "today" is compared to within half a minute.
  const isToday = t => assert.ok(Math.abs(t - presentT()) < 1e-6, `${t}`);
  isToday(clampT(9999));
  assert.equal(clampT(-9e9), EARTH);
  isToday(tOf(1e9));
  assert.equal(tOf(-50), EARTH);
  assert.equal(presentT(new Date(Date.UTC(2025, 0, 1))), 2025);
});
test('the window holds its date', () => {
  for (const t of [-3e9, -499, 1945, NOW]) { const w = windowAt(t); assert.ok(w.from <= t && w.to >= t && w.to > w.from); }
});
