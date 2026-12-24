// The compact form of api/pins.json, shared by the data layer (api.mjs, which writes it) and the viewer (app/main.js,
// which reads it). A pin leaves out every field that holds its common value, and the viewer puts them back once after
// fetching, so the rest of the viewer reads the same fields as before. Tooltip teasers travel separately in
// api/teasers.json. Loaded as a classic script in the browser (window.AtlasPins) and with import in Node.
(function (root) {
  // field -> the value a pin has when the field is left out
  const DEFAULTS = { confidence: 'established', geometry: 'point', global: false, paleo: null };
  const LISTS = ['waypoints', 'regions', 'aliases'];   // left out when empty
  function compact(p) {
    const out = {};
    for (const [k, v] of Object.entries(p)) {
      if (k === 'summary' || k === 'outline' || v === undefined) continue;
      if (k in DEFAULTS && v === DEFAULTS[k]) continue;
      if (LISTS.includes(k) && Array.isArray(v) && !v.length) continue;
      if (k === 'end' && v === p.start) continue;
      if (k === 'until' && v === p.end) continue;
      out[k] = v;
    }
    if (!p.outline) out.full = true;   // full records are the few; outlines are the rule
    return out;
  }
  function expand(p) {
    for (const k in DEFAULTS) if (!(k in p)) p[k] = DEFAULTS[k];
    for (const k of LISTS) if (!p[k]) p[k] = [];
    if (!('end' in p)) p.end = p.start;
    if (!('until' in p)) p.until = p.end;
    p.outline = !p.full; delete p.full;
    return p;
  }
  // On the wire each field name is one letter, and words that repeat from pin to pin (regions, domains, dates of update)
  // are numbers into `tables`. This keeps the file near half the size, so it grows by about 0.25 KB per record.
  const KEYS = { id: 'i', title: 't', kind: 'k', scale: 's', importance: 'm', confidence: 'c', domains: 'd', start: 'b', end: 'e', until: 'u', display: 'y', lat: 'a', lon: 'o', updated: 'w', region: 'r', unc: 'n', waypoints: 'p', regions: 'g', aliases: 'l', steps: 'x', geometry: 'q', global: 'z', paleo: 'j', full: 'f', md: 'h' };
  const NAMES = Object.fromEntries(Object.entries(KEYS).map(([name, letter]) => [letter, name]));
  const TABLED = ['kind', 'scale', 'confidence', 'domains', 'updated', 'region', 'geometry'];
  function pack(payload) {
    const tables = Object.fromEntries(TABLED.map(k => [k, []])), seen = Object.fromEntries(TABLED.map(k => [k, new Map()]));
    const pins = payload.pins.map(p => {
      const out = {};
      for (const [k, v] of Object.entries(p)) {
        if (!seen[k]) { out[KEYS[k] || k] = v; continue; }
        const word = JSON.stringify(v);
        if (!seen[k].has(word)) { seen[k].set(word, tables[k].length); tables[k].push(v); }
        out[KEYS[k]] = seen[k].get(word);
      }
      return out;
    });
    return { ...payload, tables, pins };
  }
  function unpack({ tables, ...payload }) {
    if (!tables) return payload;
    const pins = payload.pins.map(p => {
      const out = {};
      for (const [k, v] of Object.entries(p)) {
        const name = NAMES[k] || k, table = tables[name], word = table ? table[v] : v;
        out[name] = table && Array.isArray(word) ? word.slice() : word;
      }
      return out;
    });
    return { ...payload, pins };
  }
  const api = { DEFAULTS, LISTS, compact, expand, pack, unpack };
  root.AtlasPins = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
