// Where and when?: a game of five rounds. Each round names a record; the player taps the globe where it happened and
// swipes the strip of time to when, then sees the answer, how far off they were, and a score (up to 1,000: half for the
// place, half for the date). Only well-placed, well-dated records of human history are asked, so a guess can be fair.
import { state } from './state.js';
import { $, esc, show } from './dom.js';
import { DEFAULT_T } from './state.js';
import { NOW, fmtYear } from './time.js';
import { DOMAINS } from './badges.js';
import { closePanel, kmBetween } from './panel.js';
import { stopPlay, timer } from './strip.js';
import { globe, globeAt, render } from './main.js';
import { closeDrawer, openCard, phone, registerCard, setPeek, setSheet, top } from './drawer.js';

const ROUNDS = 5,
  BEST = 'atlas.game.best';
const box = $('#game');
// the game is a card in the drawer, at its lowest height on a phone while you guess so the globe stays free; closing
// the card or Back leaves the game. It has no link of its own, which would give the answers away.
registerCard('game', {
  label: () => 'Where and when?',
  hash: () => [],
  fromHash: () => null,
  render: (card, body) => {
    body.append(box);
    show(box, true);
    draw();
  },
  leave: () => endGame(false),
});
// a title that names its own year or era ("Geneva Conventions of 1949") would give the date away
const GIVES_DATE = /\b\d{3,4}s?\b|\b(BCE?|CE|AD)\b|\bcentury\b/i;
// the records a fair question can be made from: important, pinned within 300 km, dated to within a century, and from
// the last 10,000 years, whose title doesn't name the date
export function gamePool(pins = state.pins) {
  const fair = min =>
    pins.filter(
      p =>
        p.importance >= min &&
        p.lat != null &&
        !p.global &&
        (p.unc ?? 0) < 300 &&
        p.start >= -10000 &&
        p.start <= NOW &&
        p.end - p.start <= 100 &&
        !GIVES_DATE.test(p.title),
    );
  const strong = fair(4);
  return strong.length >= 30 ? strong : fair(3);
}
// points for a guess: 500 for the place, falling off over about 1,000 km, and 500 for the date, whose leeway grows
// with age (about 25 years near today, about 220 around 750 BCE)
export function score(km, years, start) {
  const place = 500 * Math.exp(-km / 1000),
    time = 500 * Math.exp(-years / Math.max(25, (NOW - start) * 0.08));
  return { place: Math.round(place), time: Math.round(time), total: Math.round(place) + Math.round(time) };
}
const pick = pool => {
  const out = [],
    left = [...pool];
  while (out.length < ROUNDS && left.length) out.push(left.splice(Math.floor(Math.random() * left.length), 1)[0]);
  return out;
};
const best = () => {
  try {
    return +localStorage.getItem(BEST) || 0;
  } catch {
    return 0;
  }
};
const ll = (lat, lon) => `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;

export function startGame(ids) {
  const byId = new Map(state.pins.map(p => [p.id, p])),
    asked = ids ? ids.map(id => byId.get(id)).filter(Boolean) : pick(gamePool());
  if (!asked.length) return;
  closePanel();
  if (timer) stopPlay();
  state.game = { from: { t: state.t, any: state.any, pov: globe.pointOfView() }, asked, i: 0, guess: null, revealed: false, results: [] };
  document.body.classList.add('game');
  openCard({ type: 'game' }, { reset: true });
  newRound();
}
function newRound() {
  const g = state.game;
  g.guess = null;
  g.revealed = false;
  state.arcs = [];
  state.t = DEFAULT_T; // every round starts from the same date, so the strip gives nothing away
  draw();
  box.querySelector('h2')?.focus({ preventScroll: true });
}
export function endGame(close = true) {
  if (!state.game) return;
  const { from } = state.game;
  state.game = null;
  if (timer) stopPlay();
  Object.assign(state, { t: from.t, any: from.any, moved: true }); // like a story, it returns to the date and view it was started from
  globe.pointOfView(from.pov, 900);
  state.arcs = [];
  document.body.classList.remove('game');
  if (close && top()?.type === 'game') closeDrawer();
  setPeek();
  if (phone()) setSheet(1);
  render();
}
// the pins the globe shows during a game: none while guessing (they would give the answer away), the answer once shown
export const gamePins = () => (state.game?.revealed ? [state.game.asked[state.game.i]] : []);
// the guess, as a small circle on the globe
export const gameMarks = () => (state.game?.guess ? [state.game.guess] : []);
// called by render: the date on the card follows the strip
export function gameTick() {
  if (!state.game || state.game.revealed) return;
  const y = box.querySelector('.g-year');
  if (y) y.textContent = fmtYear(Math.floor(state.t));
}
function guess() {
  const g = state.game,
    p = g.asked[g.i];
  if (!g.guess) return;
  const year = Math.floor(state.t),
    km = kmBetween(g.guess.lat, g.guess.lon, p.lat, p.lon),
    years = year < p.start ? p.start - year : year > p.end ? year - p.end : 0; // inside the record's own span counts as exact
  const s = score(km, years, p.start);
  g.results.push({ p, km, years, year, ...s });
  g.revealed = true;
  state.arcs = [
    { id: p.id, title: p.title, label: 'Your guess', color: ['#8fb0e8', '#d9b36a'], a: g.guess.lat, b: g.guess.lon, c: p.lat, d: p.lon, game: true },
  ];
  state.t = Math.min(p.start, NOW); // the strip moves to the answer, which also brings its pin up to full strength
  globe.pointOfView({ lat: p.lat, lng: p.lon, altitude: Math.max(0.9, Math.min(2.4, km / 2500)) }, 1200);
  draw();
}
function next() {
  const g = state.game;
  if (g.i < g.asked.length - 1) {
    g.i++;
    newRound();
  } else {
    g.done = true;
    state.arcs = [];
    g.revealed = false;
    const total = g.results.reduce((a, r) => a + r.total, 0);
    if (total > best()) {
      try {
        localStorage.setItem(BEST, String(total));
      } catch {}
      g.record = true;
    }
    draw();
  }
}
function draw() {
  const g = state.game;
  if (!g) return;
  const p = g.asked[g.i],
    head = `<div class="g-head"><span>Where and when?${g.done ? '' : ` · ${g.i + 1} of ${g.asked.length}`}</span></div>`;
  if (g.done) {
    const total = g.results.reduce((a, r) => a + r.total, 0);
    box.innerHTML = `${head}<h2 tabindex="-1">${total.toLocaleString('en')} <small>of ${(g.asked.length * 1000).toLocaleString('en')}</small></h2>
      <p class="g-note">${g.record ? 'Your best yet.' : `Your best: ${best().toLocaleString('en')}.`}</p>
      <ol class="g-results">${g.results.map(r => `<li><a href="r/${esc(r.p.id)}.html" target="_blank" rel="noopener">${esc(r.p.title)}</a><span>${Math.round(r.km).toLocaleString('en')} km · ${r.years ? `${r.years.toLocaleString('en')} years off` : 'right date'} · <b>${r.total}</b></span></li>`).join('')}</ol>
      <div class="g-actions"><button class="g-again">Play again</button><button class="g-done">Done</button></div>`;
  } else if (g.revealed) {
    const r = g.results[g.results.length - 1];
    box.innerHTML = `${head}<div class="p-kicker">${esc((DOMAINS[p.domains?.[0]] || [p.kind])[0])} · ${esc(p.kind)}</div><h2 tabindex="-1">${esc(p.title)}</h2>
      <p class="g-when">${esc(p.display || fmtYear(p.start))}</p>
      <p class="g-off">You were <b>${Math.round(r.km).toLocaleString('en')} km</b> away and ${r.years ? `<b>${r.years.toLocaleString('en')} years</b> off (you said ${esc(fmtYear(r.year))})` : '<b>right on the date</b>'}.</p>
      <div class="g-score"><b>+${r.total}</b><span>place ${r.place} · date ${r.time}</span></div>
      <div class="g-actions"><a href="r/${esc(p.id)}.html" target="_blank" rel="noopener">Read the record ↗</a><button class="g-next">${g.i < g.asked.length - 1 ? 'Next' : 'See your score'}</button></div>`;
  } else {
    box.innerHTML = `${head}<div class="p-kicker">${esc((DOMAINS[p.domains?.[0]] || [p.kind])[0])} · ${esc(p.kind)}</div><h2 tabindex="-1">${esc(p.title)}</h2>
      <p class="g-note">Tap the globe where it happened, then swipe the strip of time to when.</p>
      <dl class="g-now"><dt>Place</dt><dd class="g-place">${g.guess ? ll(g.guess.lat, g.guess.lon) : 'not chosen yet'}</dd><dt>Date</dt><dd class="g-year">${esc(fmtYear(Math.floor(state.t)))}</dd></dl>
      <div class="g-actions"><button class="g-guess" ${g.guess ? '' : 'disabled'}>Guess</button></div>`;
  }
  if (top()?.type !== 'game') return; // drawn when its card is
  if (phone()) {
    // the sheet is as tall as what it says, so its button is always in sight
    $('#d-body').scrollTop = 0;
    setPeek(box.getBoundingClientRect().bottom - $('#panel').getBoundingClientRect().top + 4);
    setSheet(0);
  }
  box.querySelector('.g-guess')?.addEventListener('click', guess);
  box.querySelector('.g-next')?.addEventListener('click', next);
  box.querySelector('.g-again')?.addEventListener('click', () => startGame());
  box.querySelector('.g-done')?.addEventListener('click', endGame);
  render();
}
// a click (not a drag) on the globe places the guess
let down = null;
const globeEl = $('#globe');
globeEl.addEventListener('pointerdown', e => {
  down = state.game && !state.game.revealed && !state.game.done && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
});
globeEl.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  down = null;
  const r = globe.renderer().domElement.getBoundingClientRect(),
    at = globeAt(e.clientX - r.left, e.clientY - r.top);
  if (!at || !state.game) return;
  state.game.guess = at;
  draw();
});
addEventListener('keydown', e => {
  if (e.key === 'Escape' && state.game) {
    e.preventDefault();
    endGame();
  }
});
