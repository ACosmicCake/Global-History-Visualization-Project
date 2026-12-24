// Unit tests for the viewer's time model (app/time.js): year formatting, scales, the time window and the filters.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { state } from '../app/state.js';
import * as time from '../app/time.js';

const fresh = { level: 4, span: 12026, t: -500, whole: false, autoWhole: false, alt: 2.4, pins: [], off: new Set(), impOff: new Set(), paleoMa: null };
beforeEach(() => Object.assign(state, structuredClone({ ...fresh, off: [], impOff: [] }), { off: new Set(), impOff: new Set() }));

test('fmtYear: deep time in Ga, Ma and ka', () => {
  assert.equal(time.fmtYear(-4.54e9), '4.54 billion years ago');
  assert.equal(time.fmtYear(-4.54e9, true), '4.54 Ga');
  assert.equal(time.fmtYear(-6.6e7), '66.0 million years ago');
  assert.equal(time.fmtYear(-2.5e8, true), '250 Ma');
  assert.equal(time.fmtYear(-68000, true), '70 ka');
  assert.equal(time.fmtYear(-68000), '70,000 years ago');
  assert.equal(time.fmtYear(-21000), '23,000 years ago');   // 21,000 BCE
  assert.equal(time.fmtYear(-300000), '300,000 years ago');
  assert.equal(time.fmtYear(-11999), '12,000 BCE');
});

test('fmtYear: astronomical years become BCE, one off (year 0 is 1 BCE)', () => {
  assert.equal(time.fmtYear(0), '1 BCE');
  assert.equal(time.fmtYear(-499), '500 BCE');
  assert.equal(time.fmtYear(-500), '501 BCE');
  assert.equal(time.fmtYear(-324), '325 BCE');
  assert.equal(time.fmtYear(-324.7), '326 BCE');   // inside astronomical year -325
  assert.equal(time.fmtYear(1945.5), '1945 CE');
  assert.equal(time.fmtYear(null), '');
});

test('fmtYear: the One year scale shows a day', () => {
  state.level = 6;
  assert.equal(time.fmtYear(1945.5), '2 July 1945');
  assert.equal(time.fmtYear(1945.5, true), '1945 CE');
});

test('fmtSpan', () => {
  assert.equal(time.fmtSpan(19e6), '19 million years');
  assert.equal(time.fmtSpan(303), '303 years');
  assert.equal(time.fmtSpan(1234), '1,200 years');
});

test('range: the date sits a third of the way along the ruler, kept between the Earth forming and today; One year is the year of the date', () => {
  state.span = 1200; state.t = -5000;
  assert.deepEqual(time.range(), { from: -5400, to: -4200 });
  state.span = 12026;
  assert.deepEqual(time.range(), { from: time.NOW - 12026, to: time.NOW });
  state.t = 2000;
  assert.deepEqual(time.range(), { from: time.NOW - 12026, to: time.NOW });
  state.span = time.MAX_SPAN * 3; state.t = -2e9;
  assert.deepEqual(time.range(), { from: time.EARTH, to: time.NOW });
  state.level = 6; state.t = 1945.4;
  assert.deepEqual(time.range(), { from: 1945, to: 1946 });
});

test('autoSpan: the clock spans one and a half times the distance to today, so today ends the ruler', () => {
  assert.equal(time.autoSpan(1944), 1.5 * (time.NOW - 1944 + 40));
  assert.equal(time.autoSpan(time.NOW), 60);
  assert.equal(time.autoSpan(-4e9), time.MAX_SPAN);
  assert.equal(time.autoSpan(-499, 0.1), 0.15 * (time.NOW + 499 + 40));
  // at the clock's own zoom the scale in force is the one the date belongs to
  assert.equal(time.levelAt(time.autoSpan(1944)), 5);
  assert.equal(time.levelAt(time.autoSpan(1500)), 5);
  assert.equal(time.levelAt(time.autoSpan(-499)), 4);
  assert.equal(time.levelAt(time.autoSpan(-6.6e7)), 1);
  assert.equal(time.levelAt(time.autoSpan(time.NOW)), 5);
  assert.equal(time.levelAt(1), 6);
  for (let i = 0; i < 7; i++) assert.equal(time.levelAt(time.LEVELS[i].span), i);
});

test('levelForSpan: the zoom picks the scale whose span it is closest to', () => {
  for (let i = 0; i < 6; i++) assert.equal(time.levelForSpan(time.LEVELS[i].span), i);
  assert.equal(time.levelForSpan(1), 6);
  assert.equal(time.levelForSpan(time.MAX_SPAN), 0);
});

test('windowNow: a fixed share of the ruler either side of the date', () => {
  state.span = 12026; state.t = -500;
  const w = time.windowNow();
  assert.ok(Math.abs((w.to - w.from) / 2 - 12026 * time.WINDOW) < 1e-9);
  assert.ok(Math.abs((w.to + w.from) / 2 + 500) < 1e-9);
  state.span = 1000;
  assert.ok(Math.abs((time.windowNow().to - time.windowNow().from) / 2 - 1000 * time.WINDOW) < 1e-9);
});

test('scaleIndex: modern records of note also show on Civilization; nothing is kept to One year', () => {
  assert.equal(time.scaleIndex({ scale: 'modern', importance: 3, until: 1900 }), 5);
  assert.equal(time.scaleIndex({ scale: 'modern', importance: 4, until: 1900 }), 4);
  assert.equal(time.scaleIndex({ scale: 'event', importance: 1, until: 1900 }), 5);
  assert.equal(time.scaleIndex({ scale: 'modern', importance: 1, until: 1400 }), 4);   // before 1500: not on Modern
  assert.equal(time.scaleIndex({ scale: 'civilization', importance: 1, until: -2e5 }), 3);
});

test('domainOn: off when every domain is off, or its importance level is', () => {
  const p = { domains: ['wars_conflict', 'people'], importance: 3 };
  assert.equal(time.domainOn(p), true);
  state.off.add('wars_conflict');
  assert.equal(time.domainOn(p), true);
  state.off.add('people');
  assert.equal(time.domainOn(p), false);
  state.off.clear(); state.impOff.add(3);
  assert.equal(time.domainOn(p), false);
});

test('minImportance thins a whole period from afar, never past the filters', () => {
  assert.equal(time.minImportance(), 1);
  state.whole = true; state.alt = 2.4;
  assert.equal(time.minImportance(), 4);
  state.alt = 0.5;
  assert.equal(time.minImportance(), 1);
  state.alt = 2.4; state.impOff.add(5); state.impOff.add(4);
  assert.equal(time.minImportance(), 3);
});

test('checkToday opens a thin present out to the whole period', () => {
  state.t = time.NOW; state.level = 5;
  time.checkToday();
  assert.equal(state.autoWhole, true);
  state.t = 1900;
  time.checkToday();
  assert.equal(state.autoWhole, false);
});
