// Unit tests for the viewer's time model (app/time.js): year formatting, scales, the time window and the filters.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { state } from '../app/state.js';
import * as time from '../app/time.js';

const fresh = { t: -500, alt: 2.4, pins: [], off: new Set(), impOff: new Set(), paleoMa: null };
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

test('fmtSpan', () => {
  assert.equal(time.fmtSpan(19e6), '19 million years');
  assert.equal(time.fmtSpan(303), '303 years');
  assert.equal(time.fmtSpan(1), '1 year');
  assert.equal(time.fmtSpan(1234), '1,200 years');
});

test('windowNow: the stretch under the lit band, wider in years where the strip covers more of them', () => {
  state.t = -500;
  const w = time.windowNow();
  assert.ok(w.from < -500 && w.to > -500 && w.to - w.from < 600);
  assert.ok(time.inWindow({ start: -499, until: -490 }));
  assert.ok(time.inWindow({ start: -3000, until: 100 }));   // under way at the date
  assert.ok(!time.inWindow({ start: 1000, until: 1100 }));
  state.t = -2e8;
  assert.ok(time.windowNow().to - time.windowNow().from > 1e7);
});

test('domainOn: every topic shows until some are chosen, then only those; an importance level can be off', () => {
  const p = { domains: ['wars_conflict', 'people'], importance: 3 };
  assert.equal(time.domainOn(p), true);
  state.topics.add('disease');
  assert.equal(time.domainOn(p), false);
  state.topics.add('people');
  assert.equal(time.domainOn(p), true);
  state.topics.clear(); state.impOff.add(3);
  assert.equal(time.domainOn(p), false);
  state.impOff.clear();
});

test('minImportance: a crowded date thins the least important, never past the filters', () => {
  const at = (n, importance) => Array.from({ length: n }, (_, i) => ({ id: `${importance}-${i}`, start: -500, until: -500, lat: 1, lon: 1, importance, domains: [] }));
  state.pins = at(10, 1);
  assert.equal(time.minImportance(), 1);
  state.pins = [...at(200, 1), ...at(200, 2), ...at(100, 3), ...at(20, 5)];
  assert.equal(time.minImportance(), 3);
  state.pins.push(...at(300, 6));
  assert.equal(time.minImportance(), 6);
  state.pins.length -= 300;
  state.impOff.add(6); state.impOff.add(5); state.impOff.add(4); state.impOff.add(3);
  assert.equal(time.minImportance(), 2);
});

test('minImportance: with every date showing, coming closer brings out the smaller entries', () => {
  state.impOff.clear();
  state.any = true;
  state.alt = 2; const far = time.minImportance();
  state.alt = 0.3; const close = time.minImportance();
  state.any = false;
  assert.ok(far > close);
});
