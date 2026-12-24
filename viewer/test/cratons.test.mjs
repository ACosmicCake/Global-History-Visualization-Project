// The best-guess motion before 1,800 Ma (viewer/paleo/cratons.json) has to join the plate model, move at a believable speed and agree with the measured poles it is built on (atlas/cratons.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const paths = read('../paleo/cratons.json'), src = read('../../atlas/cratons.json'), morph = read('../paleo/morph.json');
const rad = d => (d * Math.PI) / 180, deg = r => (r * 180) / Math.PI;
const xyz = (lon, lat) => [Math.cos(rad(lat)) * Math.cos(rad(lon)), Math.cos(rad(lat)) * Math.sin(rad(lon)), Math.sin(rad(lat))];
const turn = ([w, x, y, z], v) => { const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])]; };
const at = (q, t) => { const ts = paths.times, i = Math.min(ts.length - 2, ts.findIndex((v, k) => k + 1 < ts.length && t <= ts[k + 1])), f = (t - ts[i]) / (ts[i + 1] - ts[i]), m = q[i].map((v, d) => v + (q[i + 1][d] - v) * f), n = Math.hypot(...m); return m.map(v => v / n); };

test('every craton starts where the plate model leaves it and turns smoothly', () => {
  assert.equal(paths.times[0], 1800);
  assert.deepEqual(paths.cratons.map(c => c.name), src.cratons.map(c => c.name));
  for (const c of paths.cratons) {
    assert.deepEqual(c.q[0], [1, 0, 0, 0]);
    assert.equal(c.q.length, paths.times.length);
    for (let i = 1; i < c.q.length; i++) {
      assert.ok(Math.abs(Math.hypot(...c.q[i]) - 1) < 1e-3, `${c.name} at ${paths.times[i]}: not a rotation`);
      const angle = deg(2 * Math.acos(Math.min(1, c.q[i].reduce((s, v, d) => s + v * c.q[i - 1][d], 0))));
      assert.ok(angle / (paths.times[i] - paths.times[i - 1]) < 2.2, `${c.name} turns ${angle.toFixed(0)} degrees by ${paths.times[i]}`);
    }
  }
});

test('each measured pole used lands on the pole, within its error', () => {
  const cells = []; for (let i = 0; i < morph.grid.length; i += 2) for (let n = 0; n < morph.grid[i + 1]; n++) cells.push(morph.grid[i]);
  src.cratons.forEach((c, k) => {
    // the model's rotation of the craton at 1,800 Ma: the plate most of its boxes ride on
    const tally = new Map(); cells.forEach((p, i) => { const lon = -180 + (i % 360) + 0.5, lat = 90 - Math.floor(i / 360) - 0.5; if (p >= 0 && morph.plates[p].q.at(-1) && c.boxes.some(([w, e, s, n]) => lon >= w && lon <= e && lat >= s && lat <= n)) tally.set(p, (tally.get(p) || 0) + 1); });
    const q = morph.plates[[...tally].sort((a, b) => b[1] - a[1])[0][0]].q.at(-1);
    for (const [t, lat, lon, err, unit] of c.poles || []) {
      if ((c.joins || []).some(j => t >= j.from && t <= j.to)) continue;   // joined to another craton at the time, so placed by the join
      const off = 90 - Math.abs(deg(Math.asin(Math.max(-1, Math.min(1, turn(at(paths.cratons[k].q, t), turn(q, xyz(lon, lat)))[2])))));
      assert.ok(off <= err + 3, `${c.name} ${unit}: ${off.toFixed(1)} degrees off, ${err} allowed`);
    }
  });
});
