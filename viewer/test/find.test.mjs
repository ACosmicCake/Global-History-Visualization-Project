// Unit tests for search (app/find.js): what a visitor most likely means comes first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { find, parseDate, parseWhen, readIndex } from '../app/find.js';
import { NOW, fmtYear } from '../app/time.js';

const pin = (title, start, importance, full = false, end = start, aliases = []) => ({ id: title, title, start, end, importance, outline: !full, aliases });
const pins = [
  pin('Egyptian Revolution of 2011 (25 January Revolution)', 2011, 2),
  pin('Egyptian Book of the Dead', -1549, 1),
  pin('Muhammad Ali of Egypt', 1805, 3, false, 1849),
  pin('New Kingdom of Egypt', -1569, 4, false, -1068),
  pin('Ancient Egypt', -3100, 5, true, -29, ['Kemet']),
  pin('Battle of Hastings', 1066, 4),
  pin('Founding of Marrakesh', 1070, 3),
  pin('Viking Age', 793, 5, true, 1066),
  pin('East African campaign (First World War)', 1914, 2, false, 1918),
  pin('World War I', 1914, 5, true, 1918, ['First World War', 'The Great War']),
  pin('World War II', 1939, 5, true, 1945, ['WWII', 'WW2']),
];
const first = (q, n = 1, index) => find(pins, q, index).slice(0, n).map(p => p.title);

test('a place name puts its main record first', () => assert.deepEqual(first('egypt', 2), ['Ancient Egypt', 'New Kingdom of Egypt']));
test('a year puts what happened that year first', () => assert.deepEqual(first('1066'), ['Battle of Hastings']));
test('a phrase puts the records it names first', () => assert.deepEqual(first('world war', 2), ['World War I', 'World War II']));
test('numbers match Roman numerals, and other names count', () => {
  assert.deepEqual(first('world war 2'), ['World War II']);
  assert.deepEqual(first('ww2'), ['World War II']);
  assert.deepEqual(first('great war'), ['World War I']);
  assert.deepEqual(first('kemet'), ['Ancient Egypt']);
});
test('a word still being typed finds its record', () => assert.deepEqual(first('hasti'), ['Battle of Hastings']));
test('summaries are searched last', () => {
  const index = readIndex([['Founding of Marrakesh', '', 'Founded in Hastings week'], ['Battle of Hastings', '', '']]);
  assert.deepEqual(first('hastings', 2, index), ['Battle of Hastings', 'Founding of Marrakesh']);
});
test('nothing for one letter or no match', () => {
  assert.deepEqual(find(pins, 'e'), []);
  assert.deepEqual(find(pins, 'zzz'), []);
});
test('dates in words', () => {
  assert.equal(parseDate('500 bce'), -499);
  assert.equal(parseDate('66 million years ago'), -66e6);
  assert.equal(parseDate('1945'), 1945);
  assert.equal(parseDate('9999'), null);
});

test('go to a year reads the ways people write a date', () => {
  const is = (q, y) => assert.equal(parseWhen(q), y, q);
  is('1066', 1066);
  is(' 10,000 BCE ', -9999);
  is('100,000 BCE', -99999);
  is('c. 1500', 1500);
  is('AD 79', 79);
  is('18th century', 1701);
  is('the 5th century BC', -499);
  is('1st century', 1);
  is('1960s', 1960);
  is('2,500 years ago', NOW - 2500);
  is('200,000 years ago', -200000);
  is('66 million years ago', -66e6);
  is('4.5 bya', -4.5e9);
  is('today', NOW);
  for (const q of ['', 'rome', '9999', '0th century', '30th century', '3000s']) is(q, null);
});
test('every date the strip writes can be typed back', () => {
  for (const t of [-3e9, -6.6e7, -4.5e5, -58000, -20000, -9999, -499, 1, 1066]) {
    const text = fmtYear(t),
      y = parseWhen(text.replace(/ CE$/, ''));
    assert.equal(fmtYear(y), text);
  }
});
