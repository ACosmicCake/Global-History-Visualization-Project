// The address bar: the date, the card on top of the drawer and the tour live in the hash, so a link restores the
// view; each card opened is a history entry, so Back steps back through the drawer.
import { clampT } from './ages.js';
import { DEFAULT_T, state } from './state.js';
import { loadTours, openTour } from './tours.js';
import { playersTo } from './player.js';
import { customTour } from './mytour.js';
import { chainFromLink, openChain } from './chain.js';
import { $, show } from './dom.js';
import { dataReady, jumpTo, render } from './main.js';
import { cardFromHash, cardHash, restoreStack, setWriter, snapshotFor, stamp } from './drawer.js';

// ---------- the address bar: #t=1945&r=<record id>&tour=<id>, or v=<list>&… for a card that is not a record.
// Opening a card or closing the drawer adds a history entry, so Back returns to the card before; moving through time
// only updates the current entry.
let urlTimer = 0,
  restoring = true; // nothing is written until the records have loaded, or the opening view would overwrite a shared link
export const setRestoring = on => {
  restoring = on;
};
export function stateHash() {
  const h = new URLSearchParams(),
    card = cardHash();
  if (card.length || state.t !== DEFAULT_T) h.set('t', String(+state.t.toPrecision(7)));
  for (const [k, v] of card) h.set(k, v);
  if (state.tour) h.set('tour', state.tour.id);
  if (state.tour?.custom) {
    // a visitor's own tour carries its stops and name, so the link plays it anywhere (mytour.js)
    h.set('stops', state.tour.stops.join(','));
    h.set('name', state.tour.title);
  }
  if (state.chain) {
    // a chain of causes: its entries in order, and the one it was opened from (chain.js)
    h.set('chain', state.chain.ids.join(','));
    h.set('from', state.chain.from);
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
    localStorage.setItem('atlas.last', JSON.stringify({ t: state.t })); // where a visit with no link resumes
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
    t = parseFloat(h.get('t')), // older links also carry a scale and a zoom, which the strip has no use for
    tour = h.get('tour');
  restoring = true;
  let go = null, // a tour the link names
    chain = null; // or a chain of causes
  try {
    playersTo(history.state?.p || 0); // Back closes a story or a tour first
    // Back undoes a date that opening an entry set, but not one the visitor moved to since
    if (!Number.isNaN(t) && !(state.moved && snapshotFor(history.state?.s))) state.t = clampT(t);
    render();
    // Back or Forward to an entry of this visit shows the stack it had; a link opened fresh shows its one card
    const snap = snapshotFor(history.state?.s);
    if (snap) restoreStack(snap);
    else if (h.get('chain') && (chain = await chainFromLink(h.get('chain').split(','), h.get('from')))) {
      jumpTo(chain.from);
      restoreStack([{ type: 'record', id: chain.from }]); // closing the chain leaves the entry it began at
    } else if (tour) {
      go = tour === 'mine' ? customTour((h.get('stops') || '').split(',').filter(Boolean), h.get('name')) : (await loadTours()).find(k => k.id === tour);
      restoreStack([]);
    } else {
      const card = cardFromHash(h);
      if (card?.type === 'record' && Number.isNaN(t)) jumpTo(card.id); // a link with a record but no date goes to its date
      restoreStack(card ? [card] : []);
    }
  } finally {
    restoring = false;
  }
  if (!snapshotFor(history.state?.s)) stamp(); // so a card opened from here can come back to this one
  if (chain) {
    writeURL(false);
    openChain(chain.from, 0, { ids: chain.ids, i: chain.ids.indexOf(r) });
  }
  if (go) {
    writeURL(false); // this entry becomes the list, so leaving the tour returns to it
    openTour(go, go.stops.indexOf(r));
  }
}
addEventListener('popstate', applyHash);
export function flash(msg) {
  const n = $('#notice');
  n.textContent = msg;
  show(n, true);
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => show(n, false), 4000);
}
// A returning visitor with no link resumes at the date they left
export function resumeLast() {
  let last = null;
  try {
    last = JSON.parse(localStorage.getItem('atlas.last') || 'null');
  } catch {}
  if (!Number.isFinite(last?.t)) return false;
  state.t = clampT(last.t);
  render();
  return true;
}
