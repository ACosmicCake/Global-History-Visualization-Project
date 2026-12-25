// The player: one for everything told in steps. A story's steps and a tour's stops are cards that take the strip's
// place while it plays: swipe them, press ‹ › or the arrow keys, and pause or close from the same bar as the strip.
// Closing it, or the browser's Back, returns to the date, the view and the reading place it was opened from.
//
// story.js and tours.js open it with their cards and say what a step does; a story opened inside a tour plays over it,
// and closing that story returns to the tour.
import { $, esc, show } from './dom.js';
import { state } from './state.js';
import { fmtYear } from './time.js';
import { PAUSE, PLAY, stopPlay, timer } from './strip.js';
import { globe, render } from './main.js';
import { closeFilm } from './film.js';
import { hush, onVoice, say, setVoice, voiceOn, voiceReady } from './voice.js';
import { closeDrawer, note, phone, setSheet, sheetStep, top } from './drawer.js';

const players = []; // the tour, then the story opened from it
const row = $('#steps');
export const player = () => players[players.length - 1] || null;

// { name, word: 'Step' | 'Stop', cards: [{ year, title, tag, spoken, text, more }], i, playing,
//   step(i), play(on): what the bar's buttons do; read(): what turning narration on or off does; extra(): what stands
//   above the cards; prev, next, close: names for ‹ › ✕; owns(card): drawer cards that belong to it; end(): what it cleans up }
export function openPlayer(p) {
  const under = player();
  hush();
  if (timer) stopPlay();
  if (under?.playing) {
    under.playing = false; // a tour waits while a story plays over it
    under.play(false);
  }
  Object.assign(p, {
    i: p.i ?? 0,
    from: { t: state.t, any: state.any, pov: globe.pointOfView(), sheet: sheetStep, read: $('#d-body').scrollTop },
  });
  players.push(p);
  document.body.dataset.player = players.length;
  if (phone()) {
    setSheet(0); // the globe has the screen; the sheet's peek says what is playing
    $('#d-body').scrollTop = 0;
  }
  note(true); // so Back closes it
  draw();
  return p;
}
function draw() {
  const p = player(),
    on = !!p;
  document.body.classList.toggle('playing', on);
  document.body.classList.toggle('chain', !!p?.prev);
  for (const b of ['#p-prev', '#p-next', '#p-close', '#step-n', '#p-bar', '#steps']) show($(b), on);
  voiceButton();
  $('.lane').inert = $('#ages').inert = $('#now').inert = on;
  extra();
  if (!on) {
    $('#play').innerHTML = PLAY;
    $('#play').setAttribute('aria-label', 'Play through time');
    return;
  }
  row.setAttribute('aria-label', p.name);
  row.innerHTML = p.cards
    .map((c, i) => `<div class="step" data-i="${i}"><b>${esc(c.year == null ? '' : fmtYear(c.year))}<em></em>${c.more ? `<button class="s-more">${esc(c.more)}</button>` : ''}</b>${c.title ? `<strong>${esc(c.title)}</strong> ` : ''}${c.tag ? `<i class="s-tag"${c.tagTitle ? ` title="${esc(c.tagTitle)}"` : ''}>${esc(c.tag)}</i>` : ''}${esc(c.text)}</div>`)
    .join('');
  $('#p-close').setAttribute('aria-label', p.close || (p.word === 'Stop' ? 'Leave the tour' : 'Close the story'));
  $('#p-prev').setAttribute('aria-label', p.prev || 'Previous step');
  $('#p-next').setAttribute('aria-label', p.next || 'Next step');
  fitCards();
  mark(p.i, true);
  buttons();
  p.extra?.();
}
// the cards are as tall as the longest of them needs, up to about a third of the screen, so none is cut off
function fitCards() {
  const css = document.documentElement.style;
  css.setProperty('--step', '100px');
  css.setProperty('--step', `${Math.max(100, Math.min(Math.round(innerHeight * 0.32), Math.max(...[...row.children].map(d => d.scrollHeight))))}px`);
}
addEventListener('resize', () => player() && fitCards());
// other cards from here on (another branch of a chain of causes)
export function recard(cards, i) {
  Object.assign(player(), { cards, i, ended: false });
  draw();
}
// the step now showing: from the story or the tour as it moves on, or from a finger on the cards
export function mark(i, jump) {
  const p = player();
  p.i = i;
  [...row.children].forEach((d, j) => d.setAttribute('aria-current', j === i));
  const el = row.children[i];
  if (!finger) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2, behavior: jump || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  $('#step-n').textContent = `${p.word} ${i + 1} of ${p.cards.length}`;
  $('#p-bar i').style.width = `${((i + 1) / p.cards.length) * 100}%`;
  buttons();
}
// a figure counting up on the step's card
export const figure = (i, text) => {
  const el = row.children[i]?.querySelector('em');
  if (el && el.textContent !== text) el.textContent = text;
};
// a chart, a picture or a choice of ways on that goes with a step, above the cards.
// choices: { label, items: [{ id, title }], pick(id) }
export function extra({ chart, unit, image, choices } = {}) {
  const box = $('#p-extra'),
    max = Math.max(...(chart || []).map(r => r[1]), 0);
  box.innerHTML =
    (max ? chart.map(([l, v]) => `<div><span>${esc(l)}</span><i style="--w:${(100 * v) / max}%"></i><b>${esc(v.toLocaleString('en-US'))}${unit ? (/^(%|percent)$/.test(unit) ? '%' : ` ${esc(unit)}`) : ''}</b></div>`).join('') : '') +
    (choices ? `<p>${esc(choices.label)}</p><nav>${choices.items.map(c => `<button data-id="${esc(c.id)}">${esc(c.title)}</button>`).join('')}</nav>` : '') +
    (image ? `<img alt="${esc(image.alt)}" title="${esc(image.credit)}" src="${esc(image.src)}">` : '');
  const img = box.querySelector('img');
  show(box, !!max || !!choices);
  box.classList.toggle('ways', !!choices);
  box.querySelectorAll('button').forEach(b => (b.onclick = () => choices.pick(b.dataset.id)));
  // a picture shows once it has arrived; one that fails leaves no empty box
  if (!img) return;
  img.onload = () => img.isConnected && show(box, true);
  img.onerror = () => img.remove();
}
// narration: a card's words, and the button that turns the voice on or off
export const readCard = (p, done) => say([p.cards[p.i].title, p.cards[p.i].spoken, p.cards[p.i].text].filter(Boolean).join(' '), done);
function voiceButton() {
  const b = $('#p-voice');
  show(b, !!player() && voiceReady());
  b.setAttribute('aria-pressed', voiceOn());
  b.title = voiceOn() ? 'Turn narration off' : 'Read aloud';
}
onVoice(voiceButton);
$('#p-voice').onclick = () => {
  setVoice(!voiceOn());
  player()?.read();
};
export function buttons() {
  const p = player();
  if (!p) return;
  $('#p-prev').disabled = p.i <= 0;
  $('#p-next').disabled = p.i >= p.cards.length - 1;
  $('#play').innerHTML = p.playing ? PAUSE : PLAY;
  $('#play').setAttribute('aria-label', p.playing ? 'Pause' : 'Play');
}
function go(i, playing = false) {
  const p = player();
  if (!p || !p.cards[i]) return;
  p.playing = playing;
  p.ended = false;
  mark(i);
  p.step(i);
}
export const playerStep = d => go(player().i + d);
export function togglePlayer() {
  const p = player();
  if (p.ended) return go(0, true); // again from the start
  p.playing = !p.playing;
  p.play(p.playing);
  buttons();
}
$('#p-prev').onclick = () => playerStep(-1);
$('#p-next').onclick = () => playerStep(1);
$('#p-close').onclick = () => leavePlayer();

// swiping the cards: the one in the middle is the step
let finger = false; // the row is moving under a finger or a wheel, not by itself
const middle = () => {
  const m = row.scrollLeft + row.clientWidth / 2,
    off = d => Math.abs(d.offsetLeft + d.offsetWidth / 2 - m);
  return [...row.children].reduce((b, d, i) => (off(d) < off(row.children[b]) ? i : b), 0);
};
row.addEventListener('pointerdown', () => (finger = true), { passive: true });
row.addEventListener('pointerup', () => (finger = false), { passive: true }); // a tap; a swipe ends in pointercancel, and its scroll settles below
row.addEventListener('wheel', () => (finger = true), { passive: true });
let settle = 0;
row.addEventListener(
  'scroll',
  () => {
    if (!player() || !finger) return;
    clearTimeout(settle);
    settle = setTimeout(() => {
      const i = middle(),
        p = player();
      finger = false;
      if (!p) return;
      if (i !== p.i) go(i);
      else if (p.playing) togglePlayer(); // it had just moved on to this card by itself: stay on it
    }, 130);
  },
  { passive: true },
);
row.onclick = e => {
  const d = e.target.closest('.step'),
    p = player();
  finger = false;
  if (!d) return;
  if (e.target.closest('.s-more')) return p.more?.(+d.dataset.i);
  if (+d.dataset.i !== p.i) go(+d.dataset.i);
};

// ---------- closing
// take the top player off and go back to where it was opened from
export function closePlayer() {
  const p = players.pop();
  if (!p) return;
  hush();
  p.end?.();
  document.body.dataset.player = players.length;
  if (p.word === 'Stop') closeDrawer(true);
  draw();
  state.t = p.from.t;
  state.any = p.from.any;
  state.moved = true; // Back leaves this date alone
  globe.pointOfView(p.from.pov, 900);
  if (phone()) setSheet(p.from.sheet);
  $('#d-body').scrollTop = p.from.read;
  render();
}
// ✕ and Escape: through the browser's Back while its entry is the current one, so the history stays true
let leaving = false;
export function leavePlayer() {
  if (history.state?.p !== players.length) return closePlayer();
  leaving = true;
  history.back();
}
// Back or Forward went to an entry with fewer players open (url.js)
export function playersTo(n) {
  if (state.film && !n) closeFilm();
  if (leaving) closePlayer();
  leaving = false;
  while (players.length > n) closePlayer();
}
// something else was opened from the globe, the search or a tab: the player steps aside for good, and what was opened
// keeps its own date and view
export function dropPlayers() {
  if (!players.length) return;
  hush();
  while (players.length) players.pop().end?.();
  document.body.dataset.player = 0;
  draw();
  if (phone() && sheetStep === 0) setSheet(1);
}
document.addEventListener('drawer', () => {
  const p = player();
  if (p && !['layers', 'earth'].includes(top().type) && !p.owns(top())) dropPlayers();
});
addEventListener('keydown', e => {
  if (!player() || e.defaultPrevented || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    playerStep(e.key === 'ArrowLeft' ? -1 : 1);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    leavePlayer();
  }
});
