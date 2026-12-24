// The narrator's reading text (viewer/app/spoken.js). Usage: node --test viewer/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sentences, spoken } from '../app/spoken.js';

test('what a voice stumbles on is written out', () => {
  assert.equal(spoken('Built c. 1105 CE, 57 m wide.'), 'Built around 1105 CE, 57 metres wide.');
  assert.equal(spoken('From 1494–1528 it covered 2.5 km².'), 'From 1494 to 1528 it covered 2.5 square kilometres.');
  assert.equal(spoken('Paris → Rome, 515 km'), 'Paris to Rome, 515 kilometres');
  assert.equal(spoken('5 °C warmer, with more CO₂'), '5 degrees Celsius warmer, with more carbon dioxide');
  assert.equal(spoken('announced as “the proper sounds”'), 'announced as the proper sounds');
  assert.equal(spoken('In 1960 men, 3 more'), 'In 1960 men, 3 more');
  assert.equal(spoken(null), '');
});

test('one utterance a sentence, and an initial or an abbreviation ends none', () => {
  assert.deepEqual(sentences('Songhai Empire. It grew. Then it fell in 1591.'), ['Songhai Empire.', 'It grew.', 'Then it fell in 1591.']);
  assert.deepEqual(sentences('The surgeon C. W. Long used ether at St. Paul.'), ['The surgeon C. W. Long used ether at St. Paul.']);
  assert.deepEqual(sentences('About 17%. Élan followed.'), ['About 17%.', 'Élan followed.']);
});
