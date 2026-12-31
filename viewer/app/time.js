// Time: eons and geological periods, how a date is written, the stretch of time around the date shown, and which records
// it and the filters let through. Reads the shared state; no DOM. Where dates sit on the strip is in ages.js.
import { state } from './state.js';
import { EARTH, NOW, windowAt } from './ages.js';
export { EARTH, NOW };

// ICS chronostratigraphic chart (v2023/09): the Phanerozoic's periods, for the bands along the strip in deep time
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
  { name: 'Proterozoic', from: -2.5e9, to: -5.388e8, color: '#3c3557' },
  { name: 'Phanerozoic', from: -5.388e8, to: NOW, color: '#2c4a63' },
];
// ---------- how a date is written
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
  return `${Math.floor(y)} CE`;
}
export const fmtSpan = y =>
  y >= 1e6
    ? `${Math.round(y / 1e6).toLocaleString()} million years`
    : `${(y >= 1000 ? Math.round(y / 100) * 100 : Math.round(y)).toLocaleString()} year${Math.round(y) === 1 ? '' : 's'}`;

// ---------- what shows
// The stretch of time either side of the date whose records show: the lit band around the strip's needle.
export const windowNow = () => windowAt(state.t);
export const inWindow = (p, w = windowNow()) => p.until >= w.from && p.start <= w.to;
const dated = (p, w) => state.any || inWindow(p, w);
// Near a date every record shows, and importance sets how loud its pin is (see pinPx), until the window holds more
// than the globe can show at once: then the least important step out, as on a map seen from afar. Never past what the
// filters leave on.
export const CROWD = () => (typeof innerWidth !== 'undefined' && innerWidth <= 760 ? 160 : 260);
let crowdKey = '',
  crowdFloor = 1;
function crowd() {
  const w = windowNow(),
    key = `${w.from}|${w.to}|${state.pins.length}|${[...state.topics]}|${state.any}|${[...state.impOff]}|${[...state.regions]}|${[...state.kinds]}`;
  if (key === crowdKey) return crowdFloor;
  crowdKey = key;
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (const p of state.pins) if (p.lat != null && !p.global && domainOn(p) && dated(p, w)) n[p.importance || 0]++;
  let m = 1,
    above = n.reduce((a, b) => a + b, 0);
  while (m < 6 && above > CROWD()) above -= n[m++];
  return (crowdFloor = m);
}
export function minImportance() {
  let top = 6;
  while (top > 1 && state.impOff.has(top)) top--;
  // every date at once is thinned by height too, so coming closer brings out the smaller ones
  const a = state.alt,
    far = a > 1.2 ? 4 : a > 0.5 ? 3 : a > 0.2 ? 2 : 1;
  return Math.min(state.any ? far : crowd(), top);
}
export const rankOf = p => p.importance;
// the filters: a record shows if one of its topics is chosen, its importance level is on, and its region and kind are
// among those chosen (choosing none shows all)
export const domainOn = p =>
  (!state.topics.size || (p.domains || []).some(d => state.topics.has(d))) &&
  !state.impOff.has(p.importance || 0) &&
  (!state.regions.size || state.regions.has(p.region)) &&
  (!state.kinds.size || state.kinds.has(p.kind));
export const paleoOn = () => state.paleoMa != null && state.paleoMa >= 10;
