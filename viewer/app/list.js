// The list: the one place where entries are found. It is the drawer's own card, under everything else, and never
// closes. Explore shows what is on the part of the globe and the date you are looking at, the biggest stories first;
// typing in the search field turns the same list into results from all of history; "at this place" lists one spot
// through time. Tours and Saved are its other two tabs. Everything else opens over it, with "Back to the list".
import { $, esc, show } from './dom.js';
import { AGES, ageAt, windowAt } from './ages.js';
import { domainOn, fmtYear, inWindow } from './time.js';
import { state } from './state.js';
import { DOMAINS, badgeURL } from './badges.js';
import { find, fold, parseWhen, readIndex } from './find.js';
import { placed } from './pins.js';
import { dataReady, deepTime, drawHere, globe, goTo, openKeys, render } from './main.js';
import { closeDrawer, drawerOpen, openArea, openBase, openCard, phone, registerCard, setBase, setSheet, sheetStep, stack, top } from './drawer.js';
import { queueURL } from './url.js';
import { moveTo } from './strip.js';
import { loadTours, startTour } from './tours.js';
import { onVoice, setVoice, voiceOn, voiceReady } from './voice.js';
import { prefetchPaleo, startFilm } from './film.js';
import { startGame } from './game.js';
import { earthRow } from './earth.js';
import { savedCount, savedView } from './mytour.js';
import { kmBetween } from './panel.js';
import { cityNote } from './people.js';
const { THREE } = window;

// ---------- rows
const plain = t => t.replace(/\s*\([^)]*\)\s*$/, '');
export const row = p =>
  `<li><button data-id="${esc(p.id)}"><img alt="" src="${badgeURL(p.domains?.[0], !p.outline)}"><span class="t">${esc(plain(p.title))}</span>${p.steps && !p.outline ? `<span class="n" title="A full story in ${p.steps} steps">▶ ${p.steps} steps</span>` : ''}<span class="d">${esc(p.display || '')}</span></button></li>`;
export const rows = pins => `<ul class="rows">${pins.map(row).join('')}</ul>`;
const group = (title, pins) => (pins.length ? `<h3>${esc(title)}</h3>${rows(pins)}` : '');

// ---------- what is in view: entries at the date (or any date) whose place is on the open part of the globe
const _p = new THREE.Vector3();
function onScreen(p, area) {
  const q = placed(p),
    cam = globe.camera(),
    c = globe.getCoords(q.lat, q.lon, 0);
  _p.set(c.x, c.y, c.z);
  if (_p.dot(cam.position) / (_p.length() * cam.position.length()) < _p.length() / cam.position.length() + 0.04) return false;
  _p.project(cam);
  const x = ((_p.x + 1) * globe.width()) / 2,
    y = ((1 - _p.y) * globe.height()) / 2;
  return x > area.left && x < area.right && y > area.top && y < area.bottom;
}
// how loud an entry is at a date: what matters most, full stories first, then what is nearest in time
function weight(p, w) {
  const near = p.start >= state.t ? (p.start - state.t) / Math.max(1e-9, w.to - state.t) : (state.t - p.start) / Math.max(1e-9, state.t - w.from);
  return p.importance * 2 + (p.outline ? 0 : 3) - Math.min(4, near * 0.12);
}
function look() {
  const area = openArea(),
    w = windowAt(state.t),
    on = state.pins.filter(p => p.lat != null && domainOn(p)),
    now = on.filter(p => inWindow(p, w)),
    byWeight = (a, b) => weight(b, w) - weight(a, w),
    view = (state.any ? on : now).filter(p => !p.global && onScreen(p, area)).sort(state.any ? (a, b) => b.importance - a.importance || !!a.outline - !!b.outline || a.start - b.start : byWeight),
    planet = now.filter(p => p.global).sort(byWeight);
  if (state.any || view.length > 7) return { view, planet };
  // the list never runs dry: it goes on to the rest of the globe, then to the nearest dates
  const seen = new Set(view),
    rest = on.filter(p => !p.global && !seen.has(p)),
    gap = p => Math.max(0, p.start - state.t, state.t - p.until),
    else_ = rest.filter(p => inWindow(p, w)).sort(byWeight).slice(0, 12),
    near = else_.length > 5 ? [] : rest.filter(p => !inWindow(p, w)).sort((a, b) => gap(a) - gap(b)).slice(0, 6).sort((a, b) => a.start - b.start);
  return { view, planet, else_, near };
}

// ---------- the card
const fresh = (o = {}) => ({ type: 'browse', tab: 'explore', q: '', place: null, more: 40, ...o });
const at = c => (c?.type === 'browse' ? c : null);
const base = () => at(stack[0]);
const TABS = [['explore', 'Explore'], ['tours', 'Tours'], ['saved', 'Saved']];
let drawn = ''; // what the list shows now, so an unchanged list is not drawn again
registerCard('browse', {
  keepFocus: true, // typing stays in the search field
  label: () => 'the list',
  hash: c => (c.tab !== 'explore' ? [['v', c.tab]] : c.q ? [['v', 'search'], ['q', c.q]] : c.place ? [['v', 'here'], ['at', `${+c.place.lat.toFixed(3)},${+c.place.lon.toFixed(3)},${c.place.km}`], ...(c.place.name ? [['n', c.place.name]] : [])] : state.any ? [['v', 'any']] : []),
  fromHash: h => {
    const v = { home: 'tours', mine: 'saved' }[h.get('v')] || h.get('v'); // the cards older links name
    if (v === 'tours' || v === 'saved') return fresh({ tab: v });
    if (v === 'search' && h.get('q')) return fresh({ q: h.get('q') });
    if (v === 'any') state.any = true;
    if (v !== 'here') return null;
    const [lat, lon, km] = (h.get('at') || '').split(',').map(Number);
    return [lat, lon, km].every(Number.isFinite) ? fresh({ place: { lat, lon, km: Math.min(600, Math.max(10, km)), name: (h.get('n') || '').slice(0, 80) } }) : null;
  },
  render: (c, body) => {
    drawn = '';
    body.innerHTML = `<div class="b-tabs" role="tablist">${TABS.map(([k, n]) => `<button role="tab" data-tab="${k}" aria-selected="${c.tab === k}">${n}${k === 'saved' && savedCount() ? ` <span>${savedCount()}</span>` : ''}</button>`).join('')}</div><div class="b-main"></div>`;
    body.querySelectorAll('[data-tab]').forEach(b => {
      b.onclick = () => {
        if (b.dataset.tab !== c.tab || c.q || c.place) openBase(fresh({ tab: b.dataset.tab }));
        if (phone() && sheetStep === 0) setSheet(1);
      };
    });
    if (document.activeElement !== field || !c.q) field.value = c.q;
    syncField();
    if (c.q) loadIndex();
    drawHere(c.place);
    draw(c, body.querySelector('.b-main'));
  },
  leave: c => c.place && drawHere(null),
});
setBase(fresh);

function draw(c, box) {
  if (c.tab === 'tours') return toursView(box);
  if (c.tab === 'saved') return savedView(box);
  if (c.q) return results(c, box);
  if (c.place) return placeView(c, box);
  explore(c, box);
}
const head = (title, sub, side = '') => `<div class="b-head"><div><h2>${esc(title)}</h2><p>${sub}</p></div>${side}</div>`;
const wire = box =>
  box.querySelectorAll('button[data-id]').forEach(b => {
    b.onclick = () => openRow(b.dataset.id);
  });
// on a phone the results take the whole sheet; the entry chosen comes with its place on the globe
function openRow(id) {
  if (phone() && sheetStep === 2) setSheet(1);
  goTo(id);
}

function explore(c, box) {
  const { view, planet, else_ = [], near = [] } = look(),
    n = view.length,
    html =
      head(`${n || 'No'} ${n === 1 ? 'entry' : 'entries'} in view`, state.any ? 'From all of history' : `${esc(fmtYear(state.t))} · ${esc(ageAt(state.t).name)}`, `<div class="b-any" role="group" aria-label="Which dates to list"><button data-any="" aria-pressed="${!state.any}">This date</button><button data-any="1" aria-pressed="${!!state.any}">Any date</button></div>`) +
      (welcomed() ? '' : '<p class="b-hint">Swipe the strip of time below, or turn the globe. This list follows.</p>') +
      (state.any ? '' : earthRow()) +
      rows(view.slice(0, c.more)) +
      (n > c.more ? `<button class="b-more">Show more (${n - c.more} left)</button>` : '') +
      (state.any ? '' : group('The whole planet', planet.slice(0, 8))) +
      group('Elsewhere at this date', else_) +
      group('Nearest in time', near) +
      foot();
  if (html === drawn) return;
  drawn = html;
  const keep = box.isConnected ? $('#d-body').scrollTop : 0;
  box.innerHTML = html;
  if (keep) $('#d-body').scrollTop = keep;
  wire(box);
  box.querySelectorAll('[data-any]').forEach(b => {
    b.onclick = () => setAny(!!b.dataset.any);
  });
  const more = box.querySelector('.b-more');
  if (more)
    more.onclick = () => {
      c.more += 60;
      explore(c, box);
    };
  const earth = box.querySelector('.earth-row');
  if (earth) earth.onclick = () => openCard({ type: 'earth' });
  const keys = box.querySelector('.b-keys');
  if (keys) keys.onclick = openKeys;
}
const foot = () =>
  `<p class="b-foot">Living Atlas, ${state.pins.length.toLocaleString()} entries written by AI models from cited sources. <a href="about.html">How this is made</a> · <a href="browse.html">Browse as pages</a><button class="b-keys">Keyboard shortcuts</button></p>`;
// "any date" lists and shows everything in view from all of history; moving the strip goes back to one date
export function setAny(on) {
  if (state.any === on) return;
  state.any = on;
  if (at(top())) top().more = 40;
  render();
  listNow();
  queueURL();
}
// a first visit has one line of help, until the date has been moved once
const welcomed = () => {
  try {
    return !!localStorage.getItem('atlas.welcomed');
  } catch {
    return true;
  }
};
export function noteMoved() {
  if (welcomed()) return;
  try {
    localStorage.setItem('atlas.welcomed', '1');
  } catch {}
}
// The list follows the globe and the strip: drawn again at most four times a second, and only if it has changed
let timer = 0;
export function listNow() {
  const c = at(top());
  if (c?.tab === 'explore' && !c.q && !c.place && !$('#panel').hidden) explore(c, $('#d-body .b-main'));
}
export function listSoon() {
  timer ||= setTimeout(() => {
    timer = 0;
    listNow();
  }, 250);
}

// ---------- one place, through all of time: a long press or right-click on the globe, or from an entry
export function near(lat, lon, km) {
  return state.pins
    .filter(p => p.lat != null && !p.global)
    .filter(p => {
      const q = placed(p);
      return kmBetween(lat, lon, q.lat, q.lon) <= km;
    });
}
export function openPlace(lat, lon, km, name = '') {
  if (state.film || state.game || lat == null) return; // in the game it would give the answer away
  openBase(fresh({ place: { lat, lon, km, name } }));
  if (phone() && sheetStep === 0) setSheet(1);
}
function placeView(c, box) {
  const { lat, lon, km, name } = c.place,
    note = cityNote(c.place),
    all = near(lat, lon, km).sort((a, b) => a.start - b.start || b.importance - a.importance);
  box.innerHTML =
    head(name ? `Near ${name}` : 'This place', `${all.length || 'No'} ${all.length === 1 ? 'entry' : 'entries'} within ${km} km, from any time`, '<button class="b-all">Show all places</button>') +
    (note ? `<p class="b-hint">${esc(note)}</p>` : '') +
    AGES.map(a => group(a.name, all.filter(p => ageAt(p.start) === a))).join('');
  wire(box);
  box.querySelector('.b-all').onclick = () => openBase(fresh());
}

// ---------- search: the same list, from all of history. Other names and summaries (api/search.json) load with the
// first search.
const field = $('#q'),
  clear = $('#search-clear');
let index = null,
  loading = null;
function loadIndex() {
  loading ||= fetch('api/search.json')
    .then(r => r.json())
    .then(rows => {
      index = readIndex(rows);
      if (at(top())?.q) results(top(), $('#d-body .b-main'));
    })
    .catch(() => {
      loading = null;
    });
}
function results(c, box) {
  const hits = find(state.pins, c.q, index),
    year = parseWhen(c.q);
  box.innerHTML =
    head(hits.length ? `${hits.length} for “${c.q}”` : `Nothing for “${c.q}”`, 'From all of history') +
    (year != null ? `<button class="b-year">Go to ${esc(fmtYear(year))}</button>` : '') +
    (hits.length ? rows(hits.slice(0, c.more)) + (hits.length > c.more ? `<button class="b-more">Show more (${hits.length - c.more} left)</button>` : '') : '<p class="b-none">Try fewer or other words.</p>');
  wire(box);
  const more = box.querySelector('.b-more');
  if (more)
    more.onclick = () => {
      const from = c.more;
      c.more += 60;
      results(c, box);
      box.querySelectorAll('.rows button')[from]?.focus({ preventScroll: true }); // the first of the new ones
    };
  const go = box.querySelector('.b-year');
  if (go)
    go.onclick = () => {
      openBase(fresh());
      moveTo(year);
    };
  // up and down through the results
  box.onkeydown = e => {
    const all = [...box.querySelectorAll('button')],
      i = all.indexOf(document.activeElement);
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    (e.key === 'ArrowDown' ? all[Math.min(all.length - 1, i + 1)] : i > 0 ? all[i - 1] : field).focus();
  };
}
const syncField = () => show(clear, !!field.value);
function typed() {
  const q = field.value.trim(),
    c = at(top());
  syncField();
  loadIndex();
  if (fold(q).length < 2) {
    if (base()?.q) openBase(fresh());
    return;
  }
  if (c?.q) {
    c.q = q;
    c.more = 40;
    results(c, $('#d-body .b-main'));
    $('#d-body').scrollTop = 0;
    queueURL();
  } else openBase(fresh({ q }));
  if (phone() && sheetStep < 2) setSheet(2);
}
export function clearSearch() {
  field.value = '';
  syncField();
  if (base()?.q) openBase(fresh());
  if (phone()) setSheet(1);
}
field.oninput = typed;
field.onfocus = loadIndex;
clear.onclick = () => {
  clearSearch();
  field.focus();
};
$('#find').onsubmit = e => {
  e.preventDefault(); // Enter opens the best match
  const id = $('#d-body .b-main .rows button')?.dataset.id;
  if (!at(top())?.q || !id) return;
  field.blur();
  openRow(id);
};
field.onkeydown = e => {
  if (e.key === 'Escape' && field.value) {
    e.preventDefault(); // Escape here clears the search; it does not also step the drawer back
    clearSearch();
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    $('#d-body .b-main button')?.focus();
  }
};

// ---------- Tours: the film, the game and the guided routes, then what happened on this date and what is new
let recentP = null;
const loadRecent = () =>
  (recentP ||= fetch('api/recent.json')
    .then(r => (r.ok ? r.json() : []))
    .catch(() => []));
// narration can be turned on before a tour starts; the player has the same switch
function narrateButton() {
  const b = $('#narrate');
  if (!b) return;
  show(b, voiceReady());
  b.setAttribute('aria-pressed', voiceOn());
  b.title = voiceOn() ? 'Tours and stories are read aloud' : 'Have tours and stories read aloud';
}
onVoice(narrateButton);
async function toursView(box) {
  const [list, recent] = await Promise.all([loadTours(), loadRecent(), dataReady]);
  if (!box.isConnected) return;
  const d = new Date(),
    md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    today = state.pins.filter(p => p.md === md).sort((a, b) => b.importance - a.importance || b.start - a.start).slice(0, 3),
    byId = new Map(state.pins.map(p => [p.id, p])),
    news = recent.map(r => byId.get(r.id)).filter(Boolean).slice(0, 4),
    card = (attr, title, text) => `<button ${attr}><b>${esc(title)}</b><span>${esc(text)}</span></button>`,
    shelf = (title, cards) => `<h3>${esc(title)}</h3><div class="shelf">${cards}</div>`,
    groups = [...new Set(list.map(t => t.group))];
  box.innerHTML = `${head('Tours', 'Stories told across several entries', `<button id="narrate" hidden>${$('#p-voice').innerHTML}Narration</button>`)}
    ${groups
      .map((g, i) =>
        shelf(
          g,
          (i ? '' : card('id="film-btn"', deepTime?.film.title || 'A billion years of Earth', 'A film of the moving continents')) +
            list
              .filter(t => t.group === g)
              .map(t => card(`data-tour="${esc(t.id)}"`, t.title, `${t.blurb} ${t.stops.length} stops.`))
              .join(''),
        ),
      )
      .join('')}
    ${shelf('Play', card('id="game-btn"', 'Where and when?', 'A game: five entries, guess the place and the date'))}
    ${group('On this day', today)}${group('Recently added', news)}`;
  box.querySelector('#narrate').onclick = () => setVoice(!voiceOn());
  narrateButton();
  box.querySelectorAll('[data-tour]').forEach(b => {
    b.onclick = () => startTour(b.dataset.tour, 0, true);
  });
  wire(box);
  box.querySelector('#film-btn').onclick = startFilm;
  box.querySelector('#game-btn').onclick = () => startGame();
  prefetchPaleo(box.querySelector('#film-btn'));
}

// ---------- topics: chips that narrow the globe, the list and the strip together. None chosen shows all.
export function drawTopics() {
  const counts = {};
  for (const p of state.pins) for (const d of p.domains || []) counts[d] = (counts[d] || 0) + 1;
  const box = $('#topics');
  box.innerHTML =
    `<button data-k="" aria-pressed="${!state.topics.size}">All topics</button>` +
    Object.entries(DOMAINS)
      .filter(([k]) => counts[k])
      .sort((a, b) => counts[b[0]] - counts[a[0]])
      .map(([k, [name]]) => `<button data-k="${k}" aria-pressed="${state.topics.has(k)}">${esc(name)}</button>`)
      .join('');
}
// where the topics stand in one row, a mouse's wheel moves it
$('#topics').addEventListener(
  'wheel',
  e => {
    const box = e.currentTarget;
    if (box.scrollWidth <= box.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    box.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
  },
  { passive: false },
);
$('#topics').onclick = e => {
  const k = e.target.closest('button')?.dataset.k;
  if (k === undefined) return;
  if (!k) state.topics.clear();
  else if (!state.topics.delete(k)) state.topics.add(k);
  for (const b of e.currentTarget.children) b.setAttribute('aria-pressed', b.dataset.k ? state.topics.has(b.dataset.k) : !state.topics.size);
  if (drawerOpen() && !state.game) closeDrawer(); // back to the list, now of that topic
  render();
  listNow();
};
