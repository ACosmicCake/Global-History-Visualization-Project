// The drawer: the one place where everything you read opens. A record, a list, search results, the layers and Saved
// are cards stacked one on another; the bar shows ‹ and the name of the card beneath, and the browser's Back does the
// same. On a computer the drawer is a column on the left; on a phone it is a sheet with three heights that sits on the
// time console, so the date stays in view.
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
export const drawerOpen = () => stack.length > 0;
export const isTop = card => top() === card;
const labelOf = card => types.get(card.type)?.label?.(card) || '';
// the link fields of the card on top, for url.js
export const cardHash = () => {
  const c = top();
  return c ? types.get(c.type)?.hash?.(c) || [] : [];
};

// Open a card on top of the stack. `replace` swaps the card on top instead (a tour moving to its next stop, a search
// being typed), and `reset` clears the stack first (the game).
export function openCard(card, { replace = false, reset = false } = {}) {
  if (document.activeElement && !panel.contains(document.activeElement)) lastFocus = document.activeElement;
  const was = top();
  if (was) {
    was.scroll = body.scrollTop;
    leave(was);
  }
  if (reset) stack.length = 0;
  if (replace && stack.length) stack[stack.length - 1] = card;
  else stack.push(card);
  if (stack.length > 30) stack.splice(0, stack.length - 30);
  paint();
  record(!replace || !was);
  return card;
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
export function closeDrawer() {
  if (!stack.length) return;
  leave(top());
  for (const f of onClose) f();
  stack.length = 0;
  paint();
  record(true);
  if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
}
// show a stack as it was (from a history entry, or rebuilt from a link): no new history entry
export function restoreStack(cards) {
  const was = top();
  if (was) leave(was);
  stack.length = 0;
  stack.push(...cards);
  paint();
}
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
// write the history entry for what is open now, with its copy of the stack
function record(push) {
  const s = ++serial;
  snapshots.set(s, stack.slice());
  writeURL(push, { s });
}

// draw the card on top: the bar, then the card's own body
function paint() {
  const card = top();
  show(panel, !!card && !window.Sequence?.playing);
  document.body.classList.toggle('drawer-open', !!card);
  if (!card) {
    body.innerHTML = '';
    document.title = 'Living Atlas';
    return;
  }
  const under = stack[stack.length - 2];
  show(backBtn, !!under);
  if (under) {
    $('#d-back-label').textContent = labelOf(under);
    backBtn.setAttribute('aria-label', `Back to ${labelOf(under)}`);
  }
  panel.dataset.card = card.type;
  panel.setAttribute('aria-label', labelOf(card) || 'Drawer');
  body.innerHTML = '';
  types.get(card.type).render(card, body);
  body.scrollTop = card.scroll || 0;
  if (!card.keepFocus && !types.get(card.type).keepFocus) $('#d-close').focus({ preventScroll: true });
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
  if (e.key !== 'Escape' || !stack.length) return;
  setTimeout(() => {
    if (!e.defaultPrevented && stack.length && !document.querySelector('dialog[open]')) back();
  });
});

// On a phone the drawer is a sheet with three heights: a peek line, half and nearly full, as fractions of the screen
// above the time console. Its handle can be dragged between them (down past the lowest closes the drawer), and the
// buttons beside it step up and down.
export const SHEET = [0.24, 0.56, 0.94];
export let sheetStep = 1;
export const phone = () => innerWidth <= 760;
export function setSheet(i) {
  sheetStep = Math.max(0, Math.min(SHEET.length - 1, i));
  panel.style.setProperty('--sheet', SHEET[sheetStep]);
  panel.style.removeProperty('--sheet-px');
  $('#d-taller').toggleAttribute('disabled', sheetStep === SHEET.length - 1);
  $('#d-shorter').toggleAttribute('disabled', sheetStep === 0);
  $('#d-grip').setAttribute('aria-valuenow', sheetStep + 1);
  document.dispatchEvent(new CustomEvent('sheet'));
}
$('#d-taller').onclick = () => setSheet(sheetStep + 1);
$('#d-shorter').onclick = () => setSheet(sheetStep - 1);
const grip = $('#d-grip');
grip.onkeydown = e => {
  const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
  if (d) {
    e.preventDefault();
    setSheet(sheetStep + d);
  }
};
grip.onclick = () => setSheet(sheetStep === SHEET.length - 1 ? 0 : sheetStep + 1);
let drag = null;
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
  if (drag.moved) panel.style.setProperty('--sheet-px', `${Math.max(60, Math.min(room(), drag.h - dy))}px`);
};
grip.onpointerup = grip.onpointercancel = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const { moved } = drag,
    h = panel.getBoundingClientRect().height / room();
  drag = null;
  if (!moved) return; // a tap: the click handler steps the height
  grip.addEventListener('click', ev => ev.stopImmediatePropagation(), { capture: true, once: true });
  if (h < SHEET[0] - 0.1) return closeDrawer();
  let best = 0;
  SHEET.forEach((f, i) => {
    if (Math.abs(f - h) < Math.abs(SHEET[best] - h)) best = i;
  });
  setSheet(best);
};
// the height the sheet can take: the screen above the time console
const cssPx = k => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(k)) || 0;
const room = () => document.documentElement.clientHeight - (cssPx('--time-top') || 160) - cssPx('--story-h');
setSheet(sheetStep);
// on a computer the column starts under the search and Layers, however tall the header wraps
new ResizeObserver(() => {
  const under = ['#filters', '#legend', '#masthead .search'].map(q => $(q)).find(el => el?.offsetParent);
  if (under) document.documentElement.style.setProperty('--drawer-top', `${Math.round(under.getBoundingClientRect().bottom + 10)}px`);
}).observe($('#masthead'));

// the height of the globe's part of the screen: all of it above the strip of time
export const stageH = () => document.documentElement.clientHeight - (cssPx('--time-top') || 160);
// the part of the screen the drawer leaves to the globe, for framing a place in it: on a computer, right of the
// column; on a phone, above the sheet
export function openArea() {
  const r = panel.hidden ? null : panel.getBoundingClientRect(),
    W = innerWidth,
    H = stageH();
  if (!r) return { left: 0, top: 0, right: W, bottom: H };
  return phone() ? { left: 0, top: 0, right: W, bottom: r.top } : { left: r.right, top: 0, right: W, bottom: H };
}
// where a place should go so it sits in the middle of the open part of the screen: the screen offset of the open
// area's centre from the screen's, as fractions of the screen (null when a phone sheet at its tallest leaves no globe)
export function openOffset() {
  if (phone() && sheetStep === SHEET.length - 1) return null;
  const a = openArea(),
    W = innerWidth,
    H = stageH();
  return { dx: ((a.left + a.right) / 2 - W / 2) / W, dy: ((a.top + a.bottom) / 2 - H / 2) / H };
}
