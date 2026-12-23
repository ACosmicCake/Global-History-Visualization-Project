// The address bar: the date, scale, open record and tour live in the hash, so a link restores the view and Back closes a record.
import { EARTH, LEVELS, NOW, range } from './time.js';
import { DEFAULT_T, state } from './state.js';
import { loadTours } from './tours.js';
import { customTour } from './mytour.js';
import { closePanel, openRecord } from './panel.js';
import { $, show } from './dom.js';
import { dataReady, goTo, levelFor, render, setLevel } from './main.js';

// ---------- the address bar: #t=1945&l=modern&r=<record id>&tour=<id>. Opening or closing a record adds a history entry,
// so Back returns to the record before; moving through time only updates the current entry.
let urlTimer = 0,
  restoring = true; // nothing is written until the records have loaded, or the opening view would overwrite a shared link
export const setRestoring = on => {
  restoring = on;
};
export function stateHash() {
  const h = new URLSearchParams(),
    level = LEVELS[state.level].key;
  if (state.selected || state.t !== DEFAULT_T || level !== 'civilization') {
    h.set('t', String(+state.t.toPrecision(7)));
    h.set('l', level);
  }
  if (state.selected) h.set('r', state.selected);
  if (state.tour) h.set('tour', state.tour.id);
  if (state.tour?.custom) {
    // a visitor's own tour carries its stops and name, so the link plays it anywhere (mytour.js)
    h.set('stops', state.tour.stops.join(','));
    h.set('name', state.tour.title);
  }
  const out = h.toString();
  return out ? `#${out}` : '';
}
export function writeURL(push) {
  clearTimeout(urlTimer);
  if (restoring) return;
  const h = stateHash();
  try {
    localStorage.setItem('atlas.last', JSON.stringify({ t: state.t, l: LEVELS[state.level].key })); // where a visit with no link resumes
  } catch {}
  if (h !== location.hash) history[push ? 'pushState' : 'replaceState'](null, '', h || location.pathname + location.search);
}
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
    tour = h.get('tour');
  restoring = true;
  try {
    if (!Number.isNaN(t)) state.t = Math.min(Math.max(t, EARTH), NOW + 1);
    if (l >= 0) setLevel(l, true);
    // a date with no scale (#t=1500) opens on a scale that reaches it, not on whichever scale was showing
    else if (!Number.isNaN(t) && (state.t < range().from || state.t > range().to)) setLevel(levelFor(state.t), true);
    else render();
    if (tour === 'mine') {
      const stops = (h.get('stops') || '').split(',').filter(Boolean);
      if (state.tour?.stops.join(',') !== stops.join(',')) state.tour = customTour(stops, h.get('name'), r);
    } else if (tour && state.tour?.id !== tour) {
      const x = (await loadTours()).find(k => k.id === tour);
      if (x) state.tour = { id: tour, title: x.title, stops: x.stops, lines: x.lines, i: Math.max(0, x.stops.indexOf(r)) };
    }
    if (!tour) state.tour = null;
    if (r && r !== state.selected) await (Number.isNaN(t) ? goTo(r) : openRecord(r));
    else if (!r && state.selected) closePanel();
  } finally {
    restoring = false;
  }
}
addEventListener('popstate', applyHash);
// Escape closes the open record only when nothing in front of it took the key: a menu, list, search box or dialog
// closed by the same press calls preventDefault, so one press closes one thing. Checked once every listener has run.
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || $('#panel').hidden) return;
  setTimeout(() => {
    if (!e.defaultPrevented && !$('#panel').hidden) closePanel();
  });
});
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
  setLevel(l, true);
  return true;
}
