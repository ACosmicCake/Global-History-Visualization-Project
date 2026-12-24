// Time: the clock's zoom (how many years the ruler spans), the scales that zoom falls in (levels), eons and geological
// periods, year formatting, the time window around the date shown, and which records a zoom and the filters let
// through. Reads the shared state; no DOM.
import { state } from './state.js';
import { SCALE_START, EARTH_FORMED, PHANEROZOIC_START } from '../shared/labels.mjs';

export const NOW = new Date().getUTCFullYear();
export const EARTH = EARTH_FORMED;
export const LEVELS = [
  { key: 'deep_time', name: 'Deep time', from: EARTH, to: NOW },
  { key: 'life', name: 'Life', from: SCALE_START.life, to: NOW },
  { key: 'human_origins', name: 'Human origins', from: SCALE_START.human_origins, to: NOW },
  { key: 'prehistory', name: 'Prehistory', from: SCALE_START.prehistory, to: NOW },
  { key: 'civilization', name: 'Civilization', from: SCALE_START.civilization, to: NOW },
  { key: 'modern', name: 'Modern', from: SCALE_START.modern, to: NOW },
  { key: 'event', name: 'One year', from: null, to: null },
];
for (const l of LEVELS) l.span = l.key === 'event' ? 1 : l.to - l.from;
export const SCALE_INDEX = Object.fromEntries(LEVELS.map((l, i) => [l.key, i]));
// The clock is one ruler that zooms. Its span sets which scale is in force (the narrowest whose span still covers it),
// and the scale decides which records exist at this zoom, as a map shows towns only close in: a battle at Civilization's
// zoom, an extinction from anywhere.
export const MIN_SPAN = 1,
  MAX_SPAN = NOW - EARTH;
export function levelForSpan(span) {
  let i = 0;
  while (i < LEVELS.length - 1 && LEVELS[i + 1].span >= span * 0.999) i++;
  return i;
}
// The clock sets its own zoom from the date: the ruler spans about one and a half times the distance from the date
// to today (plus a floor of a few decades), so the recent centuries always get room and deep time still fits. Today
// sits at the right end, the date about a third of the way in. Pinch, the wheel and the era bands zoom it further in
// or out: state.zoomK multiplies the clock's own span, and stays while the clock is dragged.
export const AUTO = 1.5,
  NEAR = 40; // years: the shortest distance the clock zooms to, so today itself has a ruler of 60 years
export const autoSpan = (t, k = 1) => Math.min(MAX_SPAN, Math.max(MIN_SPAN, autoBase(t) * k));
export const autoBase = t => AUTO * (NOW - Math.min(t, NOW) + NEAR); // the clock's own span, before the limits
// the scale in force: the narrowest that reaches back to the date at the clock's own zoom, and wider or narrower as
// the clock is zoomed out or in; a ruler of a year or so is the One year view
export const levelAt = span => (span <= 1.5 ? LEVELS.length - 1 : Math.min(LEVELS.length - 2, levelForSpan(Math.max(2, span / AUTO - NEAR))));
// ICS chronostratigraphic chart (v2023/09): the Phanerozoic's periods, for the bands along the ruler in deep time
export const PERIODS = [
  { name: 'Cambrian', from: -538.8e6, to: -485.4e6, color: '#4b5a3a' },
  { name: 'Ordovician', from: -485.4e6, to: -443.8e6, color: '#2f5a50' },
  { name: 'Silurian', from: -443.8e6, to: -419.2e6, color: '#3d5a5a' },
  { name: 'Devonian', from: -419.2e6, to: -358.9e6, color: '#5a4a32' },
  { name: 'Carboniferous', from: -358.9e6, to: -298.9e6, color: '#35505a' },
  { name: 'Permian', from: -298.9e6, to: -251.9e6, color: '#5a3a34' },
  { name: 'Triassic', from: -251.9e6, to: -201.4e6, color: '#4e3b5a' },
  { name: 'Jurassic', from: -201.4e6, to: -145e6, color: '#2f4f63' },
  { name: 'Cretaceous', from: -145e6, to: -66e6, color: '#3e5a3a' },
  { name: 'Paleogene', from: -66e6, to: -23.03e6, color: '#5a4b33' },
  { name: 'Neogene', from: -23.03e6, to: -2.58e6, color: '#5a5233' },
  { name: 'Quaternary', from: -2.58e6, to: NOW, color: '#3f4a5e' },
];
export const EONS = [
  // ICS chronostratigraphic chart, eon boundaries
  { name: 'Hadean', from: EARTH, to: -4.031e9, color: '#3a1f2b' },
  { name: 'Archean', from: -4.031e9, to: -2.5e9, color: '#4a2a3c' },
  { name: 'Proterozoic', from: -2.5e9, to: PHANEROZOIC_START, color: '#3c3557' },
  { name: 'Phanerozoic', from: PHANEROZOIC_START, to: NOW, color: '#2c4a63' },
];
// ---------- time formatting & levels
export function fmtYear(y, short = false) {
  if (y == null) return '';
  const a = -y;
  if (a >= 1e9) return short ? `${(a / 1e9).toFixed(2)} Ga` : `${(a / 1e9).toFixed(2)} billion years ago`;
  if (a >= 1e6) return short ? `${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)} Ma` : `${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)} million years ago`;
  if (a > 12000) {
    // the years before 1 CE, plus the 2,000 since: 21,000 BCE is 23,000 years ago. Older dates are too rough for it to matter
    const ago = Math.round((a < 1e5 ? a + 2000 : a) / 1000);
    return short ? `${ago} ka` : `${ago.toLocaleString()},000 years ago`;
  }
  if (y < 1) return `${(1 - Math.floor(y)).toLocaleString()} BCE`; // astronomical year -324.7 is within 325 BCE
  if (LEVELS[state.level].key === 'event' && !short) {
    const d = new Date(Date.UTC(Math.floor(y), 0, 1) + (y % 1) * 365.25 * 864e5);
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }
  return `${Math.floor(y)} CE`;
}
export const fmtSpan = y =>
  y >= 1e6
    ? `${Math.round(y / 1e6).toLocaleString()} million years`
    : `${(y >= 1000 ? Math.round(y / 100) * 100 : Math.round(y)).toLocaleString()} years`;
// The stretch of time on the ruler: its span around the date, which sits a third of the way in except near either
// end, where the ruler stops at the Earth's formation and at today. At a year or less it is the calendar year of the date.
export function range() {
  if (LEVELS[state.level].key === 'event') {
    const y = Math.floor(state.t);
    return { from: y, to: y + 1 };
  }
  // the date a third of the way in, so more of the ruler lies toward today; at the clock's own zoom that puts today
  // at the right end
  const span = Math.min(MAX_SPAN, state.span),
    from = Math.max(EARTH, Math.min(state.t + (span * 2) / 3, NOW) - span);
  return { from, to: from + span };
}
// a scale's own fixed bounds (Deep time: the Earth's age to today; Modern: 1500 to today)
export const scaleRange = i => (LEVELS[i].key === 'event' ? { from: Math.floor(state.t), to: Math.floor(state.t) + 1 } : { from: LEVELS[i].from, to: LEVELS[i].to });
export function dateWindow() {
  const { from, to } = range(),
    w = windowHalf(from, to);
  return { from: state.t - w, to: state.t + w };
}
// The present has few records of its own, so at today's date a thin view opens out to the whole period (worked out once per render).
export const SPARSE_TODAY = 60;
export const wholeNow = () => state.whole || state.autoWhole;
export function checkToday() {
  state.autoWhole = false;
  if (state.whole || LEVELS[state.level].key === 'event' || state.t < NOW - 1) return;
  const w = dateWindow();
  state.autoWhole =
    state.pins.filter(p => p.lat != null && !p.global && inLevel(p) && domainOn(p) && p.until >= w.from && p.start <= w.to).length <
    SPARSE_TODAY;
}
export function windowNow() {
  const { from, to } = range();
  if (wholeNow() || LEVELS[state.level].key === 'event') return { from, to };
  return dateWindow();
}
// How far from the date shown a record may lie and still show: a fixed share of the ruler, so zooming the clock in
// narrows it (about 300 years either side on the ten-thousand-year ruler, 15 on the five-hundred-year one). It is drawn
// as the band around the needle.
export const WINDOW = 0.025;
export function windowHalf(from, to) {
  return (to - from) * WINDOW;
}
// Near a date every record shows, and importance sets how loud its pin is (see pinPx), until the window holds more
// than the globe can show at once: then the least important step out, as on a map seen from afar. A whole period
// also thins them by the camera's height (spec 11.1). Never past what the filters leave on.
export const CROWD = () => (typeof innerWidth !== 'undefined' && innerWidth <= 760 ? 160 : 260);
let crowdKey = '',
  crowdFloor = 1;
function crowd() {
  const w = windowNow(),
    key = `${w.from}|${w.to}|${state.level}|${state.pins.length}|${[...state.off]}|${[...state.impOff]}|${[...state.regions]}|${[...state.kinds]}|${!!state.fullOnly}`;
  if (key === crowdKey) return crowdFloor;
  crowdKey = key;
  const n = [0, 0, 0, 0, 0, 0];
  for (const p of state.pins) if (p.lat != null && !p.global && inLevel(p) && domainOn(p) && p.until >= w.from && p.start <= w.to) n[p.importance || 0]++;
  let m = 1,
    above = n.reduce((a, b) => a + b, 0);
  while (m < 5 && above > CROWD()) above -= n[m++];
  return (crowdFloor = m);
}
export function minImportance() {
  let top = 5;
  while (top > 1 && state.impOff.has(top)) top--;
  const busy = crowd();
  if (!wholeNow()) return Math.min(busy, top);
  const a = state.alt,
    floor = a > 2.1 ? 4 : a > 1.2 ? 3 : a > 0.6 ? 2 : 1;
  return Math.min(Math.max(floor, busy), top);
}
// The coarsest scale a record shows on. Its `scale` sets this, with two corrections so that browsing to a date finds
// what happened then: nothing is kept to the One-year view or to a scale whose span doesn't reach it, and modern
// records of note also show on Civilization, where the time window around a recent date is already narrow.
export function scaleIndex(p) {
  let i = Math.min(SCALE_INDEX[p.scale] ?? 5, 5);
  if (i === 5 && p.importance >= 4) i = 4;
  while (i > 0 && p.until < LEVELS[i].from) i--;
  return i;
}
export const inLevel = p => scaleIndex(p) <= state.level;
export const rankOf = p => p.importance;
// the Domains & layers filters: a record shows if any of its domains is on, its importance level is on, and its
// region and kind are among those chosen (choosing none shows all)
export const domainOn = p =>
  (!(p.domains || []).length || (p.domains || []).some(d => !state.off.has(d))) &&
  !state.impOff.has(p.importance || 0) &&
  (!state.fullOnly || !p.outline) &&
  (!state.regions.size || state.regions.has(p.region)) &&
  (!state.kinds.size || state.kinds.has(p.kind));
export const paleoOn = () => state.paleoMa != null && state.paleoMa >= 10;
