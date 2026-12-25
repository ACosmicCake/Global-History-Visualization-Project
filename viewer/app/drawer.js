// The drawer: the one place where everything you read opens. At the bottom of its stack is always the list (list.js);
// an entry, the map layers, Earth then and the game open over it, and "Back to the list" or the browser's Back returns.
// On a computer the drawer is a column on the left; on a phone it is a sheet with three heights that stands on the
// strip of time, so the date stays in view.
//
// Every card is a plain object, { type, …its own fields }. A module registers how a type renders (into the drawer's
// body), what its link says (hash fields) and what it leaves behind when it is covered or closed. Each history entry
// keeps a copy of the stack, so Back and Forward restore exactly what was open; a fresh visit rebuilds the top card
// from its link alone.
// It imports nothing of the viewer's own but the DOM helpers, so any module can register a card while the others load;
// the address bar is written through the writer url.js hands it.
import { $, show } from './dom.js';

const panel = $('#panel'),
  body = $('#d-body'),
  backBtn = $('#d-back');
const types = new Map(); // type → { render(card, body), label(card), hash(card) → [[key, value]…], leave(card) }
export const stack = [];
export const onClose = []; // run when the drawer closes, before its link is written (a tour ends there)
const snapshots = new Map(); // history entry serial → the stack it showed
let serial = 0,
  lastFocus = null,
  writeURL = () => {};
export const setWriter = f => {
  writeURL = f;
};

export function registerCard(type, def) {
  types.set(type, def);
}
export const top = () => stack[stack.length - 1] || null;
export const drawerOpen = () => stack.length > 1; // something is open over the list
export const isTop = card => top() === card;
const labelOf = card => types.get(card.type)?.label?.(card) || '';
// the link fields of the card on top, for url.js
export const cardHash = () => {
  const c = top();
  return c ? types.get(c.type)?.hash?.(c) || [] : [];
};

// Open a card over the list. `replace` swaps the card on top instead (a tour moving to its next stop), and `reset`
// clears the cards over the list first (the game). `entry: false` adds no history entry of its own (a tour's stops).
export function openCard(card, { replace = false, reset = false, entry = true } = {}) {
  if (document.activeElement && !panel.contains(document.activeElement)) lastFocus = document.activeElement;
  const was = top();
  if (was) {
    was.scroll = body.scrollTop;
    leave(was);
  }
  if (reset) stack.length = 1;
  if (replace && stack.length > 1) stack[stack.length - 1] = card;
  else stack.push(card);
  if (stack.length > 30) stack.splice(1, stack.length - 30);
  paint();
  record(entry && !replace);
  return card;
}
// swap the list itself: another tab, a search, a place. Whatever was open over it closes.
export function openBase(card) {
  if (top()) leave(top());
  if (stack.length > 1) for (const f of onClose) f();
  stack.length = 0;
  stack.push(card);
  paint();
  record(true);
}
// one step back: the browser's Back where the entry before is ours, so its history stays the drawer's history
export function back() {
  if (stack.length > 1 && snapshots.has(history.state?.s)) history.back();
  else if (stack.length > 1) {
    leave(stack.pop());
    paint();
    record(false);
  } else closeDrawer();
}
// close everything over the list
export function closeDrawer(quiet = false) {
  if (!drawerOpen()) return;
  leave(top());
  for (const f of onClose) f();
  stack.length = 1;
  paint();
  record(quiet !== true);
  if (lastFocus?.isConnected && lastFocus.id !== 'q') lastFocus.focus({ preventScroll: true });
}
// show a stack as it was (from a history entry, or rebuilt from a link): no new history entry
export function restoreStack(cards) {
  if (stack.length && cards.length === stack.length && cards.every((c, i) => c === stack[i])) return; // it is what shows (a story closed over it)
  const was = top();
  if (was) leave(was);
  stack.length = 0;
  if (cards[0]?.type !== 'browse') stack.push(newBase());
  stack.push(...cards);
  paint();
}
let newBase = () => ({ type: 'browse' });
export const setBase = make => {
  newBase = make;
};
export const snapshotFor = s => snapshots.get(s);
// note the stack on the current history entry without adding one (a visit's first entry, opened from a link)
export function stamp() {
  const s = ++serial;
  snapshots.set(s, stack.slice());
  history.replaceState({ s }, '', location.href);
}
// the card a link names, from the first card type that reads it
export function cardFromHash(h) {
  for (const def of types.values()) {
    const c = def.fromHash?.(h);
    if (c) return c;
  }
  return null;
}

function leave(card) {
  types.get(card.type)?.leave?.(card);
}
// write the history entry for what is open now, with its copy of the stack, and how many players (player.js) are open
function record(push) {
  const s = ++serial;
  snapshots.set(s, stack.slice());
  writeURL(push, { s, p: +document.body.dataset.player || 0 });
}
// a history entry for the same cards (a story starting over them)
export const note = record;

// draw the card on top: the bar, then the card's own body
function paint() {
  const card = top(),
    over = drawerOpen(),
    def = types.get(card.type);
  show(panel, true);
  show($('.d-bar'), over);
  show($('#d-close'), stack.length > 2); // two steps from the list, ✕ goes straight back to it
  if (over) $('#d-back-label').textContent = `Back to ${labelOf(stack[stack.length - 2])}`;
  panel.dataset.card = card.type;
  panel.setAttribute('aria-label', labelOf(card) || 'Drawer');
  body.innerHTML = '';
  def.render(card, body);
  body.scrollTop = card.scroll || 0;
  if (!card.keepFocus && !def.keepFocus) backBtn.focus({ preventScroll: true });
  if (!over) document.title = 'Living Atlas';
  document.dispatchEvent(new CustomEvent('drawer', { detail: card }));
}
// a card's content changed (a record arriving in full, a list refreshed): draw it again, keeping its place
export function repaint(card) {
  if (!isTop(card)) return;
  card.scroll = body.scrollTop;
  card.keepFocus = true;
  paint();
  delete card.keepFocus;
}

// ---------- the bar: ‹ back, the phone sheet's handle and height buttons, close
backBtn.onclick = back;
$('#d-close').onclick = closeDrawer;
// Escape steps back one card (each press closes one thing); a menu, list or field that took the key first wins
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !drawerOpen()) return;
  setTimeout(() => {
    if (!e.defaultPrevented && drawerOpen() && !document.querySelector('dialog[open]')) back();
  });
});

// On a phone the drawer is a sheet with three heights: a peek (its tabs and title), about half, and nearly full. Its
// handle can be dragged between them, and a tap on it steps up, then back down.
export let sheetStep = 1;
export const phone = () => innerWidth <= 760;
const cssPx = k => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(k)) || 0;
// the height the sheet can take: the screen between the search field and the strip of time
const room = () => stageH() - 66;
let peek = 128;
const heights = () => [Math.min(peek, room()), Math.round(Math.min(room() * 0.55, 420)), room()];
// make the lowest height fit something that must be seen whole (the game's question and its button); no height sets it back
export function setPeek(px = 128) {
  peek = Math.max(128, Math.ceil(px));
  if (sheetStep === 0) setSheet(0);
}
export function setSheet(i) {
  sheetStep = Math.max(0, Math.min(2, i));
  document.documentElement.style.setProperty('--sheet', `${heights()[sheetStep]}px`);
  panel.classList.remove('dragging');
  $('#d-grip').setAttribute('aria-valuenow', sheetStep + 1);
  document.dispatchEvent(new CustomEvent('sheet'));
}
const grip = $('#d-grip');
grip.onkeydown = e => {
  const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
  if (d) {
    e.preventDefault();
    setSheet(sheetStep + d);
  }
};
let drag = null,
  draggedAt = -1e9;
grip.onclick = e => {
  if (e.timeStamp - draggedAt > 80) setSheet(sheetStep === 2 ? 0 : sheetStep + 1);
};
grip.onpointerdown = e => {
  drag = { y: e.clientY, h: panel.getBoundingClientRect().height, moved: false, id: e.pointerId };
  try {
    grip.setPointerCapture(e.pointerId);
  } catch {}
};
grip.onpointermove = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const dy = e.clientY - drag.y;
  if (Math.abs(dy) > 4) drag.moved = true;
  if (!drag.moved) return;
  panel.classList.add('dragging');
  document.documentElement.style.setProperty('--sheet', `${Math.max(heights()[0], Math.min(room(), drag.h - dy))}px`);
};
grip.onpointerup = grip.onpointercancel = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const { moved, h: was } = drag,
    h = panel.getBoundingClientRect().height,
    H = heights();
  drag = null;
  if (!moved) return; // a tap: the click handler steps the height
  draggedAt = e.timeStamp; // a mouse's click follows; after a finger's drag there is none, so the next tap must not be swallowed
  // to the nearest height, or one step on when the handle was thrown some way
  let best = H.reduce((b, x, i) => (Math.abs(x - h) < Math.abs(H[b] - h) ? i : b), 0);
  if (best === sheetStep && Math.abs(h - was) > 36) best += h > was ? 1 : -1;
  setSheet(best);
};
addEventListener('resize', () => setSheet(sheetStep));

// the height of the globe's part of the screen: all of it above the strip of time
export const stageH = () => document.documentElement.clientHeight - (cssPx('--time-top') || 160);
// the part of the screen left to the globe: right of the column on a computer, above the sheet on a phone (a sheet
// drawn right up is reading, so the globe keeps its place), under the topics
export function openArea() {
  const W = innerWidth,
    H = stageH(),
    small = phone(),
    top = $('#topics').getBoundingClientRect().bottom || 0;
  return small ? { left: 0, top, right: W, bottom: H - heights()[Math.min(1, sheetStep)] } : { left: panel.getBoundingClientRect().right, top, right: W, bottom: H };
}
setSheet(1);
