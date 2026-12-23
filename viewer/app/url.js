// The address bar: the date, scale, the card on top of the drawer and the tour live in the hash, so a link restores the
// view; each card opened is a history entry, so Back steps back through the drawer.
import { EARTH, LEVELS, NOW } from './time.js';
import { DEFAULT_T, state } from './state.js';
import { loadTours } from './tours.js';
import { customTour } from './mytour.js';
import { $, show } from './dom.js';
import { dataReady, jumpTo, levelFor, render, setLevel, setSpan } from './main.js';
import { cardFromHash, cardHash, drawerOpen, restoreStack, setWriter, snapshotFor, stamp } from './drawer.js';

// ---------- the address bar: #t=1945&l=modern&r=<record id>&tour=<id>, or v=<list>&… for a card that is not a record.
// Opening a card or closing the drawer adds a history entry, so Back returns to the card before; moving through time
// only updates the current entry.
let urlTimer = 0,
  restoring = true; // nothing is written until the records have loaded, or the opening view would overwrite a shared link
export const setRestoring = on => {
  restoring = on;
};
export function stateHash() {
  const h = new URLSearchParams(),
    level = LEVELS[state.level].key;
  const card = cardHash();
  const zoomed = Math.abs(state.span / LEVELS[state.level].span - 1) > 0.01; // the clock zoomed between two scales' spans
  if (card.length || state.t !== DEFAULT_T || level !== 'civilization' || zoomed) {
    h.set('t', String(+state.t.toPrecision(7)));
    h.set('l', level);
    if (zoomed) h.set('z', String(+state.span.toPrecision(4)));
  }
  for (const [k, v] of card) h.set(k, v);
  if (state.tour) h.set('tour', state.tour.id);
  if (state.tour?.custom) {
    // a visitor's own tour carries its stops and name, so the link plays it anywhere (mytour.js)
    h.set('stops', state.tour.stops.join(','));
    h.set('name', state.tour.title);
  }
  const out = h.toString();
  return out ? `#${out}` : '';
}
// `entry` is the drawer's note for this history entry (which copy of its stack it shows); a new entry is pushed only
// when asked, and the time moving keeps the entry's note
export function writeURL(push, entry = history.state) {
  clearTimeout(urlTimer);
  if (restoring) return;
  const h = stateHash();
  try {
    localStorage.setItem('atlas.last', JSON.stringify({ t: state.t, l: LEVELS[state.level].key, z: state.span })); // where a visit with no link resumes
  } catch {}
  if (push || h !== location.hash || entry !== history.state) history[push ? 'pushState' : 'replaceState'](entry, '', h || location.pathname + location.search);
}
setWriter(writeURL);
export function queueURL() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => writeURL(false), 400);
}
export async function applyHash() {
  await dataReady;
  const h = new URLSearchParams(location.hash.slice(1)),
    r = h.get('r'),
    t = parseFloat(h.get('t')),
    l = LEVELS.findIndex(x => x.key === h.get('l')),
    z = parseFloat(h.get('z')),
    tour = h.get('tour');
  restoring = true;
  try {
    if (!Number.isNaN(t)) state.t = Math.min(Math.max(t, EARTH), NOW + 1);
    if (z > 0) setSpan(Math.min(NOW - EARTH, Math.max(1, z)));
    else if (l >= 0) setLevel(l);
    // a date with no zoom (#t=1500) opens at the zoom of the scale it belongs to, not whichever was showing
    else if (!Number.isNaN(t)) setLevel(levelFor(state.t));
    else render();
    if (tour === 'mine') {
      const stops = (h.get('stops') || '').split(',').filter(Boolean);
      if (state.tour?.stops.join(',') !== stops.join(',')) state.tour = customTour(stops, h.get('name'), r);
    } else if (tour && state.tour?.id !== tour) {
      const x = (await loadTours()).find(k => k.id === tour);
      if (x) state.tour = { id: tour, title: x.title, stops: x.stops, lines: x.lines, i: Math.max(0, x.stops.indexOf(r)) };
    }
    if (!tour) state.tour = null;
    // Back or Forward to an entry of this visit shows the stack it had; a link opened fresh shows its one card
    const snap = snapshotFor(history.state?.s);
    if (snap) restoreStack(snap);
    else {
      const card = cardFromHash(h);
      if (card?.type === 'record' && Number.isNaN(t)) jumpTo(card.id); // a link with a record but no date goes to its date
      if (card || drawerOpen()) restoreStack(card ? [card] : []);
    }
  } finally {
    restoring = false;
  }
  if (!snapshotFor(history.state?.s)) stamp(); // so a card opened from here can come back to this one
}
addEventListener('popstate', applyHash);
export function flash(msg) {
  const n = $('#notice');
  n.textContent = msg;
  show(n, true);
  setTimeout(() => render(), 2500);
}
// A returning visitor with no link resumes at the date and scale they left
export function resumeLast() {
  let last = null;
  try {
    last = JSON.parse(localStorage.getItem('atlas.last') || 'null');
  } catch {}
  const l = LEVELS.findIndex(x => x.key === last?.l);
  if (l < 0 || !Number.isFinite(last.t)) return false;
  state.t = Math.min(last.t, NOW + 1);
  if (last.z > 0) setSpan(Math.min(NOW - EARTH, Math.max(1, last.z)));
  else setLevel(l);
  return true;
}
