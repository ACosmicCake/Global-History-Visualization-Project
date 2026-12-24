// Saved: the visitor's own list of records, which plays as a tour. Save on a record collects it (kept in this browser,
// up to 20); the list's Saved tab shows them, where stops can be reordered, named, played like any tour, and shared as a link that
// carries the stops themselves (#tour=mine&stops=a,b,c&name=…), so it needs no server and opens on any device.
import { state } from './state.js';
import { esc } from './dom.js';
import { badgeURL } from './badges.js';
import { playTour, stopPlaying } from './tours.js';
import { goTo } from './main.js';

const KEY = 'atlas.mytour',
  MAX = 20,
  box = document.createElement('div');
box.id = 'mytour';
const editing = () => box.isConnected;
// the Saved tab of the list
export function savedView(into) {
  into.append(box);
  drawEditor();
}
let mine = { name: '', stops: [] };
try {
  const m = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (m && Array.isArray(m.stops)) mine = { name: String(m.name || ''), stops: m.stops.filter(x => typeof x === 'string').slice(0, MAX) };
} catch {}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(mine));
  } catch {}
};
const title = () => mine.name.trim() || 'Saved';
export const inMine = id => mine.stops.includes(id);
// the tour object the tour player reads, for a list of record ids (unknown ids dropped)
export function customTour(stops, name, r = null) {
  const known = new Set(state.pins.map(p => p.id)),
    ok = stops.filter(id => known.has(id));
  if (!ok.length) return null;
  return { id: 'mine', custom: true, title: String(name || '').trim() || 'A shared tour', stops: ok, lines: {}, i: Math.max(0, ok.indexOf(r)) };
}
export function shareLink(stops = mine.stops, name = title()) {
  const h = new URLSearchParams({ tour: 'mine', stops: stops.join(','), name, r: stops[0] });
  return `${location.href.split('#')[0]}#${h}`;
}
// add or take out a record; returns whether it is now in the tour
export function toggleMine(id) {
  if (inMine(id)) mine.stops = mine.stops.filter(x => x !== id);
  else if (mine.stops.length < MAX) mine.stops.push(id);
  else return false;
  save();
  if (editing()) drawEditor();
  return inMine(id);
}
export const mineFull = () => mine.stops.length >= MAX;
export const savedCount = () => mine.stops.length;
function drawEditor() {
  const byId = new Map(state.pins.map(p => [p.id, p])),
    rows = mine.stops.map(id => byId.get(id)).filter(Boolean);
  if (!rows.length) {
    box.innerHTML = '<div class="b-head"><div><h2>Saved</h2><p>Nothing yet</p></div></div><p class="b-none">Open an entry and press Save. Saved entries wait here, and two or more play as a tour you can share.</p>';
    return;
  }
  box.innerHTML = `<div class="b-head"><div><h2>Saved</h2><p>${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}, kept in this browser</p></div></div>
    <input class="mt-name" type="text" maxlength="60" placeholder="Name it to share it as a tour (optional)" value="${esc(mine.name)}" aria-label="Name">
    <ol>${rows
      .map(
        (p, i) => `<li data-id="${esc(p.id)}"><button class="mt-go" title="Open this record"><img alt="" src="${badgeURL(p.domains?.[0], !p.outline)}"><span>${esc(p.title)}</span><span class="d">${esc(p.display || '')}</span></button>
        <span class="mt-row"><button class="mt-up" aria-label="Move ${esc(p.title)} earlier" ${i ? '' : 'disabled'}>↑</button><button class="mt-down" aria-label="Move ${esc(p.title)} later" ${i < rows.length - 1 ? '' : 'disabled'}>↓</button><button class="mt-del" aria-label="Take ${esc(p.title)} out">×</button></span></li>`,
      )
      .join('')}</ol>
    <p class="mt-note">${rows.length < 2 ? 'Save one more entry to play them as a tour.' : 'The link carries the entries itself, so it works for anyone.'}</p>
    <div class="mt-actions"><button class="mt-sort" ${rows.length > 1 ? '' : 'disabled'}>Sort by date</button><button class="mt-clear">Clear</button><button class="mt-copy" ${rows.length > 1 ? '' : 'disabled'}>Copy link</button><button class="mt-play" ${rows.length > 1 ? '' : 'disabled'}>Play as a tour</button></div>`;
  box.querySelector('.mt-name').oninput = e => {
    mine.name = e.target.value;
    save();
  };
  const move = (id, d) => {
    const i = mine.stops.indexOf(id),
      j = i + d;
    if (i < 0 || j < 0 || j >= mine.stops.length) return;
    [mine.stops[i], mine.stops[j]] = [mine.stops[j], mine.stops[i]];
    save();
    drawEditor();
    box.querySelector(`li[data-id="${CSS.escape(id)}"] .mt-${d < 0 ? 'up' : 'down'}:not([disabled])`)?.focus();
  };
  box.querySelectorAll('li').forEach(li => {
    const id = li.dataset.id;
    li.querySelector('.mt-go').onclick = () => goTo(id);
    li.querySelector('.mt-up').onclick = () => move(id, -1);
    li.querySelector('.mt-down').onclick = () => move(id, 1);
    li.querySelector('.mt-del').onclick = () => toggleMine(id);
  });
  box.querySelector('.mt-sort').onclick = () => {
    mine.stops.sort((a, b) => (byId.get(a)?.start ?? 0) - (byId.get(b)?.start ?? 0));
    save();
    drawEditor();
  };
  box.querySelector('.mt-clear').onclick = e => {
    // a second press within a few seconds clears: one stray click shouldn't lose the tour
    const b = e.currentTarget;
    if (b.dataset.sure) {
      mine = { name: '', stops: [] };
      save();
      return drawEditor();
    }
    b.dataset.sure = '1';
    b.textContent = 'Clear all?';
    setTimeout(() => {
      if (b.isConnected) {
        delete b.dataset.sure;
        b.textContent = 'Clear';
      }
    }, 3000);
  };
  box.querySelector('.mt-copy').onclick = async e => {
    const b = e.currentTarget,
      url = shareLink();
    try {
      await navigator.clipboard.writeText(url);
      b.textContent = 'Link copied';
    } catch {
      prompt('Copy this link', url);
    }
    setTimeout(() => {
      if (b.isConnected) b.textContent = 'Copy link';
    }, 1600);
  };
  box.querySelector('.mt-play').onclick = () => {
    const t = customTour(mine.stops, title());
    if (!t) return;
    stopPlaying();
    state.tour = t;
    playTour();
  };
}
