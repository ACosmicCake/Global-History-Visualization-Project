// Earth's vital signs: temperature, CO2, sea level, day length, Moon distance and known genera at the date shown
// (paleo/vitals.json), as a panel and as a curve on the strip of time.
import { $ } from './dom.js';
import { state } from './state.js';
import { drawStrip } from './strip.js';
import { ageAt } from './ages.js';
import { render } from './main.js';
import { fmtPeople } from './people-data.js';

// Earth's vital signs (paleo/vitals.json, built by atlas/tools/build-vitals.mjs): each curve runs from today back as far as there are estimates.
// Reconstructed values carry a ≈ and are rounded to what they can bear; older than a curve's oldest estimate shows a dash, not a guess.
export let vitals = null;
export const VITAL_MIN_SPAN = { temp: 1, co2: 30, sea: 5, day: 0.2, moon: 2000, life: 100, people: 1e6 }; // the curve on the strip won't stretch less than this to fill its height, so a flat stretch stays flat
fetch('paleo/vitals.json')
  .then(r => r.json())
  .then(d => {
    vitals = d;
    render();
  })
  .catch(err => console.error('vitals', err));
// the time console's height depends on how its controls wrap, so the panel measures it rather than assuming
new ResizeObserver(() =>
  document.documentElement.style.setProperty(
    '--time-top',
    `${Math.round(document.documentElement.clientHeight - $('#time').getBoundingClientRect().top)}px`,
  ),
).observe($('#time'));
// The readout of Earth's vital signs is in Earth then; the curve along the strip is on unless the visitor turned it
// off in Layers (remembered). A row of the readout chooses which sign the curve draws.
const store = (k, v) => {
  try {
    if (v === undefined) return localStorage.getItem(k);
    localStorage.setItem(k, v);
  } catch {}
};
state.vitals = (store('atlas.vitals') ?? '1') === '1';
$('#vitals-toggle').setAttribute('aria-pressed', state.vitals);
$('#vitals-toggle').addEventListener('click', () => store('atlas.vitals', state.vitals ? '1' : '0'));
// rows that say nothing at the date step out: known genera after 10,000 BCE, and day length and the Moon's distance
// after a million years ago, where neither changes enough to show, and people before the first estimate
export const rowShown = k => (k === 'people' ? state.t >= -10000 : k === 'life' ? state.t < -10000 : k === 'day' || k === 'moon' ? state.t < -1e6 : true);
export function setCurve(k) {
  state.vitalCurve = k;
  if (!state.vitals) $('#vitals-toggle').click(); // choosing a curve shows it
  drawStrip();
}
export function vitalAt(s, ma) {
  const p = s.points;
  if (ma > p[p.length - 1][0]) return null;
  if (ma <= p[0][0]) return p[0][1];
  let a = 0,
    b = p.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (p[m][0] <= ma) a = m;
    else b = m;
  }
  return p[a][1] + ((p[b][1] - p[a][1]) * (ma - p[a][0])) / (p[b][0] - p[a][0]);
}
// the number alone, rounded for how well it is known at that age
export function vitalNumber(k, v, ma) {
  if (k === 'temp') return `${ma <= 1e-4 ? v.toFixed(1) : Math.round(v)}°C`;
  if (k === 'co2')
    return `${(ma <= 9e-6 ? Math.round(v) : ma <= 0.81 ? Math.round(v / 5) * 5 : Math.round(v / 50) * 50).toLocaleString()} ppm`;
  if (k === 'sea') {
    const m = ma <= 0.81 ? Math.round(v) : Math.round(v / 5) * 5;
    return `${m > 0 ? '+' : m < 0 ? '−' : ''}${Math.abs(m)} m`;
  }
  if (k === 'day') return `${v.toFixed(1)} h`;
  if (k === 'people') return fmtPeople(v);
  if (k === 'life') return (Math.round(v / 10) * 10).toLocaleString();
  return `${(Math.round(v / 1000) * 1000).toLocaleString()} km`;
}
export const vitalMeasured = (k, ma) => (k === 'temp' ? ma <= 1e-4 : k === 'co2' ? ma <= 9e-6 : ma <= 1e-4);
export const vitalText = (k, v, ma) => (v == null ? '—' : `${vitalMeasured(k, ma) ? '' : '≈ '}${vitalNumber(k, v, ma)}`);
// a sign that says nothing at the date gives way to the temperature
export function checkCurve() {
  if (!vitals || rowShown(state.vitalCurve)) return;
  state.vitalCurve = 'temp';
  drawStrip();
}
// the chosen sign over a stretch of time, as n values, with its lowest and highest
function curve(from, to, n) {
  const s = state.vitals && vitals?.series[state.vitalCurve];
  if (!s) return null;
  const ys = Array.from({ length: n }, (_, i) => vitalAt(s, (1950 - (from + ((to - from) * i) / (n - 1))) / 1e6)),
    known = ys.filter(v => v != null);
  return { s, ys, lo: Math.min(...known), hi: Math.max(...known), known: known.length > 0 };
}
// what the curve spans in the age the date is in, in words
export function curveRange() {
  const { from, to } = ageAt(state.t),
    c = curve(from, to, 200),
    k = state.vitalCurve;
  if (!c) return '';
  if (!c.known) return `${c.s.label}: no estimate this far back.`;
  const age = Math.max(0, (1950 - from) / 1e6);
  return `Along the strip: ${c.s.label}, ${vitalNumber(k, c.lo, age)} to ${vitalNumber(k, c.hi, age)} in this age`;
}
// the curve along one age of the strip, scaled to what the sign does in that age
export function drawVitalCurve(g, w, h, from, to) {
  const c = curve(from, to, Math.max(2, Math.ceil(w / 2)));
  if (!c?.known) return;
  const pad = Math.max(0, VITAL_MIN_SPAN[state.vitalCurve] - (c.hi - c.lo)) / 2,
    y0 = c.lo - pad,
    span = c.hi + pad - y0,
    Y = v => h - 3 - ((v - y0) / span) * (h - 6);
  g.beginPath();
  let pen = false;
  c.ys.forEach((v, i) => {
    if (v == null) return void (pen = false);
    g[pen ? 'lineTo' : 'moveTo']((i / (c.ys.length - 1)) * w, Y(v));
    pen = true;
  });
  g.strokeStyle = 'rgba(150,215,240,.75)';
  g.lineWidth = 1.25;
  g.lineJoin = 'round';
  g.stroke();
}
