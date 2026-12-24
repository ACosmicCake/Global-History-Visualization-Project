// The clock: one ruler that zooms. Drag it to move through time, scroll or pinch to zoom, tap to jump; the needle marks
// the date. Along it: the density strip, the marks for mass extinctions and ice ages, named landmarks, round years,
// the eons and periods in deep time, and the named eras of human history. Then Play with its speed menu, and "go to a year or an era".
import { $, esc, show } from './dom.js';
import { EARTH, EONS, LEVELS, MAX_SPAN, MIN_SPAN, NOW, PERIODS, domainOn, fmtYear, inLevel, range, wholeNow, windowNow } from './time.js';
import { state } from './state.js';
import { deepTime, goTo, openMoment, render, setSpan } from './main.js';
import { drawVitalCurve } from './vitals.js';
import { parseDate } from './search.js';
import { HISTORY_ERAS } from './eras.js';

// mass extinctions and ice ages on the time bar, for the scales that reach them. A click on an extinction opens its record. Ice ages are only a tint: they sit where people grab the bar, and one that
// fills most of the scale, as Antarctica's ice does on every short one, says nothing there, so it isn't drawn.
let marksKey = ''; // the marks drawn last, so an unchanged bar is not redrawn
export function drawMarks(from, to) {
  const key = `${from}|${to}|${!!deepTime}`;
  if (key === marksKey || !deepTime) return;
  marksKey = key;
  const X = ma => ((-ma * 1e6 - from) / (to - from)) * 100,
    box = $('#marks');
  box.innerHTML = deepTime.marks
    .map(m => {
      const title = esc(m.label),
        tag = m.id ? 'button' : 'span',
        attr = m.id ? `data-id="${esc(m.id)}" aria-label="${title}"` : '';
      if (m.kind === 'extinction') {
        const x = X(m.ma);
        return x < 0 || x > 100 ? '' : `<${tag} class="mark ext" style="left:${x.toFixed(2)}%" title="${title}" ${attr}></${tag}>`;
      }
      const a = Math.max(0, X(m.from)),
        b = Math.min(100, X(m.to));
      return b <= a || b - a > 40
        ? ''
        : `<span class="mark ice" style="left:${a.toFixed(2)}%;width:${Math.max(0.4, b - a).toFixed(2)}%"></span>`;
    })
    .join('');
  box.querySelectorAll('button').forEach(b => {
    b.onclick = () => goTo(b.dataset.id);
  });
}
// Named landmarks above the density strip: the most important records of the scale in view (importance 5, full
// records and short events first), as short labels placed so none overlap. A click opens the record. At most four on
// a phone, where they are only labels (the slider takes taps there), and none on the One year scale.
let landmarksKey = '';
// shorter on a phone, where a 32-character label takes half the bar and leaves room for only one more
const shortTitle = (t, n = 32) => {
  const s = t.replace(/\s*\([^)]*\)/g, '').split(/[:;]/)[0].trim();
  return s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`;
};
export function drawLandmarks(from, to, w) {
  const box = $('#landmarks'),
    key = [state.level, from, to, w, state.pins.length, [...state.off], [...state.impOff], [...state.regions], [...state.kinds]].join('|');
  if (key === landmarksKey) return;
  landmarksKey = key;
  box.innerHTML = '';
  if (!w || LEVELS[state.level].key === 'event') return;
  const max = innerWidth <= 760 ? 4 : 12,
    span = p => (p.end ?? p.start) - p.start;
  const cands = state.pins
    .filter(p => p.importance === 5 && p.start >= from && p.start <= to && inLevel(p) && domainOn(p))
    .sort((a, b) => !!a.outline - !!b.outline || span(a) - span(b) || a.start - b.start);
  const taken = [];
  for (const p of cands) {
    if (taken.length >= max) break;
    const b = document.createElement('button'),
      x = ((p.start - from) / (to - from)) * w;
    b.className = 'lm';
    b.textContent = shortTitle(p.title, max === 4 ? 22 : 32);
    b.title = `${p.title} · ${p.display}`;
    b.dataset.id = p.id;
    box.append(b);
    const bw = b.offsetWidth;
    // the label sits to the right of its date, or to the left of it (near the right end, or where the right is taken)
    const clash = l => taken.some(([a, z]) => l < z + 6 && l + bw > a - 6),
      sides = [x + bw <= w && x, x - bw >= 0 && x - bw].filter(l => l !== false);
    if (!sides.length) sides.push(Math.max(0, x - bw));
    const left = sides.find(l => !clash(l));
    if (left === undefined) {
      b.remove();
      continue;
    }
    if (left < x) b.classList.add('r');
    taken.push([left, left + bw]);
    b.style.left = `${left.toFixed(1)}px`;
    b.onclick = () => goTo(p.id);
  }
}
export let band = null; // the time window as drawn, in pixels along the track (read by the smoke test)
// density strip: how many records fall at each point of the current scale (so empty stretches are visible)
export function drawDensity() {
  const c = $('#density'),
    dpr = devicePixelRatio || 1,
    w = c.clientWidth,
    h = c.clientHeight;
  if (!w) return;
  c.width = w * dpr;
  c.height = h * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.clearRect(0, 0, w, h);
  const { from, to } = range(),
    bins = new Array(Math.max(20, Math.floor(w / 4))).fill(0);
  drawMarks(from, to);
  drawLandmarks(from, to, w);
  drawTicks(g, from, to, w, h);
  drawEras(from, to);
  $('#needle').style.left = `${(Math.min(1, Math.max(0, (state.t - from) / (to - from))) * 100).toFixed(3)}%`;
  for (const p of state.pins) {
    if (!inLevel(p) || !domainOn(p) || p.until < from || p.start > to) continue;
    // count where each record begins (long periods would otherwise flood every bin)
    const i = Math.floor(((Math.max(p.start, from) - from) / (to - from)) * bins.length);
    bins[Math.min(bins.length - 1, Math.max(0, i))] += p.start >= from ? 1 : 0.35;
  }
  const max = Math.max(1, ...bins),
    bw = w / bins.length;
  g.fillStyle = 'rgba(190,205,230,0.08)';
  g.fillRect(0, h - 1, w, 1);
  // the time window: the stretch either side of the date whose records show ("within N years"), unless the whole
  // period is on
  band = null;
  if (!wholeNow() && LEVELS[state.level].key !== 'event') {
    const win = windowNow(),
      a = Math.max(0, ((win.from - from) / (to - from)) * w),
      z = Math.min(w, ((win.to - from) / (to - from)) * w);
    if (z > a) {
      band = { a, z, w };
      g.fillStyle = 'rgba(217,179,106,0.14)';
      g.fillRect(a, 0, Math.max(2, z - a), h);
      g.fillStyle = 'rgba(217,179,106,0.45)';
      g.fillRect(a, 0, 1, h);
      g.fillRect(Math.max(a, z - 1), 0, 1, h);
    }
  }
  bins.forEach((n, i) => {
    if (!n) return;
    const bh = 3 + (n / max) * (h - 5);
    g.fillStyle = `rgba(217,179,106,${0.25 + 0.55 * (n / max)})`;
    g.fillRect(i * bw + 0.5, h - bh, Math.max(1, bw - 1), bh);
  });
  drawVitalCurve(g, w, h, from, to);
  // the open record's dates, with its stated uncertainty as a soft edge rather than a crisp end (spec 11.5)
  const r = state.openRec,
    y0 = r?.when?.start?.year;
  if (y0 == null) return;
  const u = r.when.uncertainty || {},
    y1 = r.when.end?.year ?? y0,
    X = y => ((y - from) / (to - from)) * w;
  const s0 = X(y0 - (u.start_minus_years || 0)),
    s1 = X(y0 + (u.start_plus_years || 0)),
    e0 = X(y1 - (u.end_minus_years || 0)),
    e1 = X(y1 + (u.end_plus_years || 0));
  if (e1 < 0 || s0 > w) return;
  const x0 = Math.max(0, s0),
    x1 = Math.min(w, Math.max(e1, s0 + 2));
  const grad = g.createLinearGradient(x0, 0, x1, 0),
    stop = x => Math.min(1, Math.max(0, (x - x0) / Math.max(1, x1 - x0)));
  grad.addColorStop(0, s0 < s1 ? 'rgba(240,243,248,0)' : 'rgba(240,243,248,.34)');
  grad.addColorStop(stop(s1), 'rgba(240,243,248,.34)');
  grad.addColorStop(Math.max(stop(s1), stop(e0)), 'rgba(240,243,248,.34)');
  grad.addColorStop(1, e0 < e1 ? 'rgba(240,243,248,0)' : 'rgba(240,243,248,.34)');
  g.fillStyle = grad;
  g.fillRect(x0, 0, x1 - x0, h);
}

// ---------- round years under the ruler: a step of 1, 2 or 5 times a power of ten, about one label per 110 px
const STEPS = [];
for (let e = 0; e <= 10; e++) for (const m of [1, 2, 5]) STEPS.push(m * 10 ** e);
let ticksKey = '';
function drawTicks(g, from, to, w, h) {
  const span = to - from,
    step = STEPS.find(s => (s / span) * w >= (innerWidth <= 760 ? 80 : 110)) || STEPS.at(-1),
    X = y => ((y - from) / span) * w,
    marks = [];
  // years count from 1 CE with no year 0, so round BCE years sit one off the astronomical numbers
  // before 12,000 BCE the labels count back from today, so round numbers sit 2,000 years later (fmtYear)
  for (let y = Math.ceil(from / step) * step; y <= to; y += step)
    if (y <= -1e5 || y >= -12000) marks.push(y);
    else if (y < -14000) marks.push(y + 2000);
  g.fillStyle = 'rgba(190,205,230,0.16)';
  for (const y of marks) g.fillRect(Math.round(X(y)), h - 6, 1, 6);
  const key = `${from}|${to}|${w}`;
  if (key === ticksKey) return;
  ticksKey = key;
  const box = $('#ticks'),
    event = LEVELS[state.level].key === 'event';
  if (event) {
    // the one-year view: the months
    box.innerHTML = ['Jan', 'Apr', 'Jul', 'Oct']
      .map((m, i) => `<span class="${i ? '' : 'l'}" style="left:${((i * 3) / 12) * 100}%">${m} ${Math.floor(from)}</span>`)
      .join('');
    return;
  }
  const label = y => (y >= NOW - 1 ? 'today' : fmtYear(y < 1 && y >= -12000 ? y + 1 : y, true));
  box.innerHTML = marks
    .filter(y => X(y) > 24 && X(y) < w - 24)
    .map(y => `<span style="left:${((X(y) / w) * 100).toFixed(2)}%">${esc(label(y))}</span>`)
    .join('');
}
// ---------- eons and periods along the ruler in deep time; one that fills the whole ruler says nothing, so is left out
let erasKey = '';
const phoneLayout = () => innerWidth <= 760;
function drawEras(from, to) {
  const key = `${from}|${to}|${phoneLayout()}`;
  if (key === erasKey) return;
  erasKey = key;
  const span = to - from,
    // deep time: eons, then periods; zoomed in past the last ice age, the named eras of human history
    bands = (
      span <= 1.5e5 ? HISTORY_ERAS : [...EONS.filter(e => e.name !== 'Phanerozoic' || span > 1.2e9), ...(span <= 1.2e9 ? PERIODS : [])]
    ).filter(b => b.to > from && b.from < to && !(b.from <= from && b.to >= to));
  $('#eras').innerHTML = bands
    .map(b => {
      const l = Math.max(0, (b.from - from) / span),
        r = Math.min(1, (b.to - from) / span);
      // on a phone the bands are labels: too thin to tap, and the ruler under them takes taps
      if (phoneLayout()) return `<span data-name="${esc(b.name)}" style="left:${(l * 100).toFixed(2)}%;width:${((r - l) * 100).toFixed(2)}%;background:${b.color}">${(r - l) * innerWidth > 40 ? esc(b.name) : ''}</span>`;
      return `<button data-name="${esc(b.name)}" data-a="${b.from}" data-b="${b.to}" style="left:${(l * 100).toFixed(2)}%;width:${((r - l) * 100).toFixed(2)}%;background:${b.color}" title="${esc(b.name)}: ${esc(fmtYear(b.from))} to ${esc(b.to >= NOW ? 'today' : fmtYear(b.to))}${b.note ? ` (${esc(b.note)})` : ''}. Click to zoom to it" tabindex="-1">${(r - l) * innerWidth > 40 ? esc(b.name) : ''}</button>`;
    })
    .join('');
  $('#eras')
    .querySelectorAll('button')
    .forEach(btn => {
      btn.onclick = () => {
        const a = +btn.dataset.a,
          z = Math.min(+btn.dataset.b, NOW);
        state.t = (a + z) / 2;
        setSpan((z - a) * 1.15);
      };
    });
}

// ---------- the ruler. A drag moves the time under the needle the way the finger moves (as a map is dragged), a tap
// goes to the date tapped, two fingers or the wheel zoom about the needle. The globe redraws at most once a frame.
export const ruler = $('#ruler');
let frame = 0;
export function redraw() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      render();
    });
}
const clampT = t => Math.min(NOW, Math.max(EARTH, t));
export function zoomBy(k) {
  if (LEVELS[state.level].key === 'event' && k < 1) return;
  setSpan(Math.min(MAX_SPAN, Math.max(MIN_SPAN, state.span * k)));
}
const touches = new Map();
let drag = null;
ruler.addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('button')) return; // a landmark or an extinction mark opens its record
  e.preventDefault();
  ruler.focus({ preventScroll: true, focusVisible: false });
  if (timer) stopPlay(); // playback would otherwise fight the drag for the date
  try {
    ruler.setPointerCapture(e.pointerId);
  } catch {}
  touches.set(e.pointerId, e.clientX);
  const { from, to } = range(),
    w = ruler.getBoundingClientRect().width;
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    drag = { pinch: Math.abs(a - b) || 1, span: state.span };
  } else drag = { x: e.clientX, t: state.t, perPx: (to - from) / w, from, moved: false, left: ruler.getBoundingClientRect().left };
});
ruler.addEventListener('pointermove', e => {
  if (!touches.has(e.pointerId) || !drag) return;
  touches.set(e.pointerId, e.clientX);
  if (drag.pinch) {
    const [a, b] = [...touches.values()];
    if (touches.size === 2) setSpan(Math.min(MAX_SPAN, Math.max(MIN_SPAN, drag.span * (drag.pinch / (Math.abs(a - b) || 1)))));
    return;
  }
  const dx = e.clientX - drag.x;
  if (Math.abs(dx) > 4) drag.moved = true;
  if (!drag.moved) return;
  state.t = clampT(drag.t - dx * drag.perPx);
  redraw();
});
const dragEnd = e => {
  if (!touches.has(e.pointerId)) return;
  touches.delete(e.pointerId);
  if (drag && !drag.pinch && !drag.moved && e.type === 'pointerup') {
    state.t = clampT(drag.from + (e.clientX - drag.left) * drag.perPx); // a tap: go to that date
    redraw();
  }
  if (!touches.size) drag = null;
  else if (drag?.pinch) drag = null; // one finger left after a pinch: it starts nothing until lifted
};
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) ruler.addEventListener(ev, dragEnd);
ruler.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : 0;
    if (d) zoomBy(Math.exp(Math.max(-200, Math.min(200, d)) * 0.004));
    else if (e.deltaX) {
      const { from, to } = range();
      state.t = clampT(state.t + (e.deltaX / ruler.clientWidth) * (to - from));
      redraw();
    }
  },
  { passive: false },
);
// the keyboard: the arrows step 1% of the ruler (Shift: 10%), Home and End go to its ends, + and − zoom the clock
ruler.addEventListener('keydown', e => {
  const { from, to } = range(),
    f = e.shiftKey ? 0.1 : 0.01,
    k = e.key;
  let t = null;
  if (k === 'ArrowRight' || k === 'ArrowUp') t = state.t + (to - from) * f;
  else if (k === 'ArrowLeft' || k === 'ArrowDown') t = state.t - (to - from) * f;
  else if (k === 'PageUp') t = state.t + (to - from) * 0.1;
  else if (k === 'PageDown') t = state.t - (to - from) * 0.1;
  else if (k === 'Home') t = from;
  else if (k === 'End') t = to;
  else if (k === '+' || k === '=' || k === ']') return (e.preventDefault(), e.stopPropagation(), zoomBy(1 / 3));
  else if (k === '-' || k === '[') return (e.preventDefault(), e.stopPropagation(), zoomBy(3));
  if (t == null) return;
  e.preventDefault();
  e.stopPropagation(); // the page's own arrow shortcuts would step the date a second time
  if (timer) stopPlay();
  state.t = clampT(t);
  render();
});
$('#zoom-in').onclick = () => zoomBy(1 / 3);
$('#zoom-out').onclick = () => zoomBy(3);

// ---------- go to a year or an era: the date opens it
const ERAS = [
  ['The Earth forms', '4.5 billion years ago', -4.5e9, MAX_SPAN],
  ['The first animals', 'Cambrian, 539 million years ago', -5.2e8, 1.2e8],
  ['The dinosaurs', 'Jurassic, 200 million years ago', -1.7e8, 2.2e8],
  ['After the dinosaurs', 'Chicxulub, 66 million years ago', -6.6e7, 3e7],
  ['The first humans', 'Homo sapiens, 300,000 years ago', -3e5, 6e5],
  ['The first farmers', 'about 10,000 BCE', -9600, 9000],
  ['The ancient world', '500 BCE', -499, LEVELS[4].span],
  ['The Middle Ages', 'about 1000 CE', 1000, 1200],
  ['The modern world', '1500 to today', 1800, LEVELS[5].span],
  ['Today', `${NOW}`, NOW, LEVELS[5].span],
];
const jump = $('#jump'),
  nowBtn = $('#now');
$('#jump-eras').innerHTML = ERAS.map(([n, d], i) => `<button data-i="${i}">${esc(n)}<small>${esc(d)}</small></button>`).join('');
$('#jump-eras')
  .querySelectorAll('button')
  .forEach(b => {
    b.onclick = () => {
      const [, , t, span] = ERAS[+b.dataset.i];
      closeJump(false);
      if (timer) stopPlay();
      state.t = t;
      setSpan(span);
    };
  });
$('#jump-form').onsubmit = e => {
  e.preventDefault();
  const q = $('#jump-year').value.trim().toLowerCase().replace(/,/g, ''),
    y = parseDate(q);
  $('#jump-form').classList.toggle('bad', y == null);
  if (y == null) return;
  closeJump(false);
  if (timer) stopPlay();
  state.t = clampT(y);
  // a year the ruler doesn't reach zooms out to a span that does, about four times the distance
  const { from, to } = range();
  if (state.t < from || state.t > to) setSpan(Math.min(MAX_SPAN, Math.max(state.span, (NOW - state.t) * 1.5)));
  else render();
};
function openJump() {
  show(jump, true);
  nowBtn.setAttribute('aria-expanded', 'true');
  $('#jump-form').classList.remove('bad');
  $('#jump-year').value = '';
  $('#jump-year').focus({ preventScroll: true });
}
export function closeJump(refocus) {
  if (jump.hidden) return;
  show(jump, false);
  nowBtn.setAttribute('aria-expanded', 'false');
  if (refocus) nowBtn.focus({ preventScroll: true });
}
nowBtn.onclick = () => (jump.hidden ? openJump() : closeJump(true));
$('#jump-moment').onclick = () => {
  closeJump(false);
  openMoment();
};
addEventListener('pointerdown', e => {
  if (!jump.hidden && !jump.contains(e.target) && !nowBtn.contains(e.target)) closeJump(false);
});
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || jump.hidden) return;
  e.preventDefault(); // one Escape closes one thing
  closeJump(true);
});
export let timer = null;
export const PLAY =
  '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1l9 5-9 5z" fill="currentColor"/></svg>';
export const PAUSE =
  '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1h3v10H2zM7 1h3v10H7z" fill="currentColor"/></svg>';
// Play: the base speed follows the zoom (spec 2), the ruler's span in about 40 seconds at 1x, or about 12 days a
// second in the one-year view; the chosen speed multiplies it. Playback stops at the present day rather than looping.
export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];
export let speed = 1;
try {
  const s = +localStorage.getItem('atlas-speed');
  if (SPEEDS.includes(s)) speed = s;
} catch {}
export const presentT = () => {
  const d = new Date(),
    y0 = Date.UTC(d.getUTCFullYear(), 0, 1);
  return NOW + (d - y0) / (Date.UTC(NOW + 1, 0, 1) - y0);
};
export const speedLabel = (s = speed) => (s < 1 ? `${s}×`.replace('0.', '.') : `${s}×`);
export function stopPlay() {
  cancelAnimationFrame(timer);
  timer = null;
  $('#play').innerHTML = PLAY;
  $('#play').setAttribute('aria-label', 'Play through time');
}
$('#play').onclick = () => {
  if (timer) return stopPlay();
  if (state.t >= presentT() - 1e-6) {
    state.t = Math.max(EARTH, presentT() - (range().to - range().from) * 0.9);
    render();
  } // at today already: start a ruler's width back
  $('#play').innerHTML = PAUSE;
  $('#play').setAttribute('aria-label', 'Pause');
  let last = performance.now();
  const step = now => {
    if (!timer) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const { from, to } = range(),
      event = LEVELS[state.level].key === 'event';
    const rate = (event ? 12.5 / 365 : (to - from) / 40) * speed; // years per second
    // the one-year scale's window follows the year, so it plays on into the next year until the present day
    const stop = presentT();
    state.t = Math.min(stop, state.t + rate * dt);
    render();
    if (state.t >= stop - 1e-9) stopPlay();
    else timer = requestAnimationFrame(step);
  };
  timer = requestAnimationFrame(step);
};
// Speed is a menu of the six speeds. On a phone, List and the speed share one "more" menu.
const menu = $('#time-menu');
let opener = null;
function buildSpeeds() {
  $('#speeds').innerHTML = SPEEDS.map(s => `<button data-s="${s}" aria-pressed="${s === speed}">${speedLabel(s)}</button>`).join('');
  $('#speeds')
    .querySelectorAll('button')
    .forEach(b => {
      b.onclick = () => {
        speed = +b.dataset.s;
        $('#speed').textContent = speedLabel();
        try {
          localStorage.setItem('atlas-speed', speed);
        } catch {}
        closeTimeMenu(true);
      };
    });
}
function openTimeMenu(btn) {
  opener = btn;
  buildSpeeds();
  menu.classList.toggle('from-more', btn.id === 'more-btn');
  $('#m-follow').setAttribute('aria-pressed', $('#follow').getAttribute('aria-pressed'));
  show(menu, true);
  btn.setAttribute('aria-expanded', 'true');
  menu.querySelector('#speeds [aria-pressed="true"]').focus({ preventScroll: true });
}
export function closeTimeMenu(refocus) {
  if (menu.hidden) return;
  show(menu, false);
  opener?.setAttribute('aria-expanded', 'false');
  if (refocus) opener?.focus({ preventScroll: true });
}
for (const id of ['#speed', '#more-btn']) $(id).onclick = e => (menu.hidden ? openTimeMenu(e.currentTarget) : closeTimeMenu(true));
$('#m-moment').onclick = () => {
  closeTimeMenu(false);
  $('#moment-btn').click();
};
addEventListener('pointerdown', e => {
  if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('#speed, #more-btn')) closeTimeMenu(false);
});
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || menu.hidden) return;
  e.preventDefault(); // one Escape closes one thing: the open record stays (url.js)
  closeTimeMenu(true);
});
$('#speed').textContent = speedLabel();
