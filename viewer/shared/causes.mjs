// Following causes: which entry comes before or after another in a chain of cause and effect. Plain functions over the
// links in api/causes.json, with no DOM, so they are tested on their own (viewer/test/causes.test.mjs).

// links: [cause, effect, because]; pins: [{ id, start, importance }].
// A chain moves forward in time, so a link whose cause began after its effect is left to the entry's own list.
export function causeGraph(links, pins) {
  const pin = new Map(pins.map(p => [p.id, p])),
    before = new Map(),
    after = new Map(),
    reasons = new Map(),
    put = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v);
  for (const [cause, effect, because] of links) {
    const a = pin.get(cause),
      b = pin.get(effect);
    if (!a || !b || a.start > b.start) continue;
    put(before, effect, cause);
    put(after, cause, effect);
    reasons.set(`${cause}|${effect}`, because);
  }
  // the likeliest way on first: weighty, close in time, and with more to follow behind it
  const sort = m => {
    for (const [id, list] of m) {
      const from = pin.get(id),
        score = x => (pin.get(x).importance || 1) - 1.6 * Math.log10(1 + Math.abs(pin.get(x).start - from.start)) + (m.has(x) ? 0.5 : 0),
        s = new Map(list.map(x => [x, score(x)]));
      list.sort((x, y) => s.get(y) - s.get(x) || (x < y ? -1 : 1));
    }
  };
  sort(before);
  sort(after);
  return {
    causes: id => before.get(id) || [],
    effects: id => after.get(id) || [],
    because: (cause, effect) => reasons.get(`${cause}|${effect}`),
  };
}

// on from an entry, one link at a time, never through an entry already in the chain
function walk(next, id, used) {
  const out = [];
  for (let at = id; ; ) {
    at = next(at).find(x => !used.has(x));
    if (!at) return out;
    used.add(at);
    out.push(at);
  }
}
// the whole chain through one entry, in order of time: back to where it began, and on to what it led to
export function chainThrough(g, id) {
  const used = new Set([id]),
    back = walk(g.causes, id, used).reverse();
  return [...back, id, ...walk(g.effects, id, used)];
}
// the other ways through step i of a chain that was opened from `from`: other causes of the step after it, or other
// things the step before it led to
export function branches(g, ids, from, i) {
  const at = ids.indexOf(from);
  if (i === at) return [];
  const [of, list] = i < at ? [ids[i + 1], g.causes(ids[i + 1])] : [ids[i - 1], g.effects(ids[i - 1])];
  return list.filter(x => !ids.includes(x)).map(id => ({ id, of }));
}
// take one of them: the chain keeps its part on the opened entry's side and goes on from there
export function turn(g, ids, from, i, id) {
  if (i < ids.indexOf(from)) {
    const keep = ids.slice(i + 1);
    return [...walk(g.causes, id, new Set([id, ...keep])).reverse(), id, ...keep];
  }
  const keep = ids.slice(0, i);
  return [...keep, id, ...walk(g.effects, id, new Set([id, ...keep]))];
}
// a chain named in a link holds only if each entry still led to the next
export const holds = (g, ids) => ids.length > 1 && new Set(ids).size === ids.length && ids.every((id, i) => !i || g.effects(ids[i - 1]).includes(id));
