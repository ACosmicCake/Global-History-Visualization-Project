import test from 'node:test';
import assert from 'node:assert/strict';
import { branches, causeGraph, chainThrough, holds, turn } from '../shared/causes.mjs';

const pin = (id, start, importance = 3) => ({ id, start, importance });
const pins = [pin('root', 1700), pin('far', 1750, 5), pin('near', 1899, 5), pin('war', 1900, 5), pin('peace', 1905), pin('slump', 1910, 1), pin('late', 1950)];
const links = [['root', 'near', 'r'], ['near', 'war', 'n'], ['far', 'war', 'f'], ['war', 'peace', 'p'], ['war', 'slump', 's'], ['late', 'war', 'x'], ['war', 'unknown', 'u']];
const g = causeGraph(links, pins);

test('a chain runs back to the first cause and on to the last result, nearest and weightiest first', () => {
  assert.deepEqual(chainThrough(g, 'war'), ['root', 'near', 'war', 'peace']);
  assert.equal(g.because('near', 'war'), 'n');
});

test('a cause that began after its effect, and an entry that is not on the globe, stay out of a chain', () => {
  assert.deepEqual(g.causes('war'), ['near', 'far']);
  assert.deepEqual(g.effects('war'), ['peace', 'slump']);
});

test('a step offers the other causes or results, and taking one rebuilds that side only', () => {
  const ids = chainThrough(g, 'war');
  assert.deepEqual(branches(g, ids, 'war', 1), [{ id: 'far', of: 'war' }]);
  assert.deepEqual(branches(g, ids, 'war', 2), []);
  assert.deepEqual(branches(g, ids, 'war', 3), [{ id: 'slump', of: 'war' }]);
  assert.deepEqual(turn(g, ids, 'war', 1, 'far'), ['far', 'war', 'peace']);
  assert.deepEqual(turn(g, ids, 'war', 3, 'slump'), ['root', 'near', 'war', 'slump']);
});

test('links in a circle end the chain instead of going round', () => {
  const round = causeGraph([['a', 'b', ''], ['b', 'a', '']], [pin('a', 1), pin('b', 1)]);
  assert.deepEqual(chainThrough(round, 'a'), ['b', 'a']);
});

test('a chain in a link holds only while each entry still leads to the next', () => {
  assert.ok(holds(g, ['far', 'war', 'slump']));
  assert.ok(!holds(g, ['root', 'war']));
  assert.ok(!holds(g, ['war']));
});
