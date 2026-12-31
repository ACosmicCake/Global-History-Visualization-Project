// The strip of time, at the foot of the screen. All of history lies on one long strip under a fixed needle: swipe or
// drag it and the date follows the finger exactly, at one even scale inside each age (ages.js). It is a native
// scroller, so a phone's own momentum works. Its ages can be tapped, the big stories on it are named, and a tap on a
// name opens that story. Above it: the date, which opens "go to a year", and Play, which moves time forward.
import { $, esc, show } from './dom.js';
import { AGES, NOW, ageAt, bandHalf, clampT, layAges, presentT, stripWidth, tOf, xOf } from './ages.js';
import { EONS, PERIODS, domainOn, fmtYear } from './time.js';
import { state } from './state.js';
import { deepTime, goTo, goToAge, render } from './main.js';
import { drawVitalCurve, vitals } from './vitals.js';
import { parseWhen } from './find.js';
import { setFollow } from './cue.js';
import { loadPaleo } from './film.js';
import { noteMoved, setAny } from './list.js';
import { player, togglePlayer } from './player.js';

const tape = $('#tape'),
  roll = $('#roll'),
  agesRow = $('#ages');
const H = 28; // the height of the density bars

// ---------- the strip itself: one block per age, with its bars, round years, names and marks
const FONT = '500 13px "IBM Plex Sans", system-ui, sans-serif';
const pen = document.createElement('canvas').getContext('2d');
const nameWidth = s => ((pen.font = FONT), pen.measureText(s).width + 9);
const shortTitle = t => t.replace(/\s*\([^)]*\)/g, '').split(/[:;]/)[0].trim();
// a round date on the strip in few words: "250 million", "20,000 years ago", "500 BCE", "1950"
function tickLabel(y) {
  const a = -y;
  if (a >= 1e9) return `${+(a / 1e9).toFixed(1)} billion`;
  if (a >= 1e6) return `${+(a / 1e6).toFixed(1)} million`;
  if (a > 12000) return `${Math.round((a < 1e5 ? a + 2000 : a) / 1000)},000 years ago`;
  return y < 1 ? `${(1 - y).toLocaleString()} BCE` : `${y}`;
}
function ticksOf(a) {
  const per = (a.to - a.from) / a.width, // years to a pixel
    base = 10 ** Math.floor(Math.log10(per * 100)),
    step = [1, 2, 5, 10].map(m => m * base).find(s => s / per >= 96),
    out = [];
  // there is no year 0, so round BCE years sit one off the astronomical numbers; before 12,000 BCE the labels count
  // back from today, so round numbers sit 2,000 years later (fmtYear)
  const shift = y => (a.from < -2e5 ? 0 : a.to <= -9000 ? 2000 : y <= 0 ? 1 : 0);
  for (let y = Math.floor(a.from / step) * step; y < a.to; y += step) {
    const at = y + shift(y),
      x = (at - a.from) / per,
      text = tickLabel(at);
    if (x >= 0 && x + nameWidth(text) < a.width) out.push([x, text]);
  }
  return out;
}
let laid = '', // what the blocks were built from, so they are built once
  painted = '';
function build() {
  const key = `${state.pins.length}|${!!deepTime}|${document.fonts?.status}`;
  if (key === laid) return false;
  laid = key;
  painted = '';
  layAges(state.pins);
  roll.innerHTML = AGES.map(a => {
    const X = t => ((t - a.from) / (a.to - a.from)) * a.width,
      parts = [];
    for (const b of [...EONS.slice(0, 3), ...PERIODS.slice(0, -1)]) {
      const l = Math.max(0, X(b.from)),
        r = Math.min(a.width, X(b.to));
      if (r - l > 2) parts.push(`<span class="pd" style="left:${l.toFixed(1)}px;width:${(r - l).toFixed(1)}px;background:${b.color}">${r - l > b.name.length * 7 + 8 ? esc(b.name) : ''}</span>`);
    }
    parts.push(`<canvas data-i="${a.i}" aria-hidden="true"></canvas>`);
    for (const [x, text] of ticksOf(a)) parts.push(`<span class="tk" style="left:${x.toFixed(1)}px">${esc(text)}</span>`);
    // mass extinctions, and ice ages where one is short enough to say something
    for (const m of deepTime?.marks || []) {
      const x = X(-(m.ma ?? m.from) * 1e6),
        z = m.kind === 'extinction' ? x : X(-m.to * 1e6);
      if (m.kind === 'extinction' && x >= 0 && x < a.width) parts.push(`<button class="mark ext" tabindex="-1" data-id="${esc(m.id || '')}" style="left:${x.toFixed(1)}px" title="${esc(m.label)}" aria-label="${esc(m.label)}"></button>`);
      else if (m.kind !== 'extinction' && z > 0 && x < a.width && Math.min(a.width, z) - Math.max(0, x) < a.width * 0.4)
        parts.push(`<span class="mark ice" title="${esc(m.label)}" style="left:${Math.max(0, x).toFixed(1)}px;width:${Math.max(2, Math.min(a.width, z) - Math.max(0, x)).toFixed(1)}px"></span>`);
    }
    // the big stories by name, never cut off and never over one another: to the right of their date, else to its left
    const taken = [];
    for (const p of state.pins.filter(p => p.importance >= 5 && p.start >= a.from && p.start < a.to).sort((p, q) => q.importance - p.importance || !!p.outline - !!q.outline || p.start - q.start)) {
      const x = X(p.start),
        name = shortTitle(p.title),
        w = nameWidth(name),
        l = [x, x - w].find(l => l >= 0 && l + w <= a.width && !taken.some(([s, e]) => l < e + 10 && l + w > s - 10));
      if (l === undefined) continue;
      taken.push([l, l + w]);
      parts.push(`<button class="lm${l < x ? ' r' : ''}" tabindex="-1" data-id="${esc(p.id)}" style="left:${l.toFixed(1)}px" title="${esc(p.title)} · ${esc(p.display)}">${esc(name)}</button>`);
    }
    return `<div class="age" style="width:${a.width}px">${parts.join('')}</div>`;
  }).join('') + '<div id="rec-span" hidden></div>';
  agesRow.innerHTML = AGES.map(a => `<button data-i="${a.i}">${esc(a.name)}</button>`).join('');
  shownAge = null;
  return true;
}
// the bars: how many records begin at each point, with the chosen vital sign as a line over them
function paint() {
  const key = [laid, [...state.topics], [...state.impOff], [...state.regions], [...state.kinds], state.vitals, state.vitalCurve, !!vitals].join('|');
  if (key === painted) return;
  painted = key;
  const dpr = Math.min(2, devicePixelRatio || 1),
    shown = state.pins.filter(domainOn);
  roll.querySelectorAll('canvas').forEach(c => {
    const a = AGES[+c.dataset.i],
      bins = new Array(Math.floor(a.width / 5)).fill(0),
      g = c.getContext('2d');
    c.width = a.width * dpr;
    c.height = H * dpr;
    g.scale(dpr, dpr);
    for (const p of shown) if (p.start >= a.from && p.start < a.to) bins[Math.min(bins.length - 1, Math.floor(((p.start - a.from) / (a.to - a.from)) * bins.length))]++;
    const max = Math.max(1, ...bins);
    bins.forEach((n, i) => {
      if (!n) return;
      const bh = 3 + (n / max) * (H - 6);
      g.fillStyle = `rgba(217,179,106,${0.45 + 0.4 * (n / max)})`;
      g.fillRect(i * 5, H - bh, 4, bh);
    });
    drawVitalCurve(g, a.width, H, a.from, a.to);
  });
}
// the open record's dates, with its stated uncertainty as a soft edge rather than a crisp end (spec 11.5)
function drawRecord() {
  const el = $('#rec-span'),
    when = state.openRec?.when,
    y0 = when?.start?.year;
  if (!el) return;
  show(el, y0 != null);
  if (y0 == null) return;
  const u = when.uncertainty || {},
    y1 = when.end?.year ?? y0,
    a = xOf(y0 - (u.start_minus_years || 0)),
    b = xOf(y0 + (u.start_plus_years || 0)),
    c = xOf(y1 - (u.end_minus_years || 0)),
    d = Math.max(a + 2, xOf(y1 + (u.end_plus_years || 0))),
    at = x => `${(Math.min(1, Math.max(0, (x - a) / (d - a))) * 100).toFixed(1)}%`,
    lit = 'rgba(240,243,248,.3)';
  el.style.cssText = `left:calc(50% + ${a.toFixed(1)}px);width:${(d - a).toFixed(1)}px;background:linear-gradient(90deg,${b > a ? 'transparent' : lit},${lit} ${at(b)},${lit} ${at(Math.max(b, c))},${d > c ? 'transparent' : lit})`;
}
let tapeT = null, // the date the strip stands at: when state.t differs, something else moved it and the strip follows
  tapeX = NaN, // where the code last scrolled to, so that scroll event is not taken for a finger
  shownAge = null;
// called by render: the strip as the state has it
export function drawStrip() {
  const fresh = build();
  paint();
  drawRecord();
  if (fresh || state.t !== tapeT) {
    tapeT = state.t;
    tapeX = xOf(state.t);
    if (Math.abs(tape.scrollLeft - tapeX) > 0.5) tape.scrollLeft = tapeX;
  }
  $('#needle').classList.toggle('any', state.any);
  const age = ageAt(state.t);
  if (age !== shownAge) {
    shownAge = age;
    $('#needle').style.width = `${2 * bandHalf(state.t)}px`;
    for (const b of agesRow.children) {
      const on = +b.dataset.i === age.i;
      b.setAttribute('aria-current', on);
      if (on) agesRow.scrollTo({ left: b.offsetLeft - (agesRow.clientWidth - b.offsetWidth) / 2, behavior: fresh ? 'instant' : 'smooth' });
    }
  }
  tape.setAttribute('aria-valuenow', Math.round((xOf(state.t) / stripWidth) * 1000));
  tape.setAttribute('aria-valuetext', `${fmtYear(state.t)}, ${age.name}`);
}
let frame = 0;
function redraw() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      render();
    });
}
tape.addEventListener(
  'scroll',
  () => {
    if (Math.abs(tape.scrollLeft - tapeX) <= 1) return; // the strip following the date, not a finger
    tapeX = NaN;
    state.t = tapeT = tOf(tape.scrollLeft);
    if (state.any) setAny(false); // moving the date asks for one date
    state.moved = true;
    noteMoved();
    redraw();
  },
  { passive: true },
);
new ResizeObserver(() => {
  // the needle stays on its date when the window changes width
  tapeT = null;
  redraw();
}).observe(tape);
document.fonts?.ready.then(redraw); // names are measured, so they are placed again once their font is in

// Taking hold of the strip stops Play. A finger scrolls it natively; a mouse drags it, and it glides on when let go.
let hold = null,
  glide = 0,
  dragged = false;
const letGo = () => {
  cancelAnimationFrame(glide);
  if (timer) stopPlay();
};
tape.addEventListener('touchstart', letGo, { passive: true });
tape.addEventListener('mousedown', e => {
  if (e.button) return;
  e.preventDefault();
  letGo();
  tape.focus({ preventScroll: true, focusVisible: false });
  hold = { x: e.clientX, left: tape.scrollLeft, trail: [[performance.now(), e.clientX]] };
  dragged = false;
});
addEventListener('mousemove', e => {
  if (!hold) return;
  if (Math.abs(e.clientX - hold.x) > 3) dragged = true;
  if (!dragged) return;
  tape.scrollLeft = hold.left - (e.clientX - hold.x);
  hold.trail.push([performance.now(), e.clientX]);
  if (hold.trail.length > 6) hold.trail.shift();
});
addEventListener('mouseup', () => {
  if (!hold) return;
  const [t0, x0] = hold.trail[0],
    [t1, x1] = hold.trail[hold.trail.length - 1];
  hold = null;
  let v = performance.now() - t1 < 60 && t1 > t0 ? (x0 - x1) / (t1 - t0) : 0, // px per ms
    last = performance.now(),
    x = tape.scrollLeft;
  if (!dragged || Math.abs(v) < 0.1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const step = now => {
    const dt = Math.min(40, now - last);
    last = now;
    x += v * dt;
    v *= Math.exp(-dt / 325);
    tape.scrollLeft = x;
    if (Math.abs(v) > 0.02) glide = requestAnimationFrame(step);
  };
  glide = requestAnimationFrame(step);
});
tape.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    letGo();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    tape.scrollLeft += e.deltaMode === 1 ? d * 16 : d;
  },
  { passive: false },
);
// a tap: on a name or an extinction it opens the record, anywhere else it brings that date under the needle
roll.addEventListener('click', e => {
  if (dragged) return void (dragged = false);
  const id = e.target.closest('button')?.dataset.id;
  if (id) return goTo(id);
  moveTo(tOf(e.clientX - tape.getBoundingClientRect().left - tape.clientWidth / 2 + tape.scrollLeft));
});
// move the date, from the keyboard, a tap or "go to"
export function moveTo(t) {
  letGo();
  state.t = clampT(t);
  state.moved = true;
  state.any = false;
  render();
}
// a step along the strip in pixels, so a step means the same swipe in every age
export const stepBy = px => moveTo(tOf(xOf(state.t) + px));
export const stepAge = d => goToAge(AGES[Math.min(AGES.length - 1, Math.max(0, ageAt(state.t).i + d))]);
tape.addEventListener('keydown', e => {
  const k = e.key,
    f = e.shiftKey ? 100 : 10;
  const act = { ArrowRight: () => stepBy(f), ArrowUp: () => stepBy(f), ArrowLeft: () => stepBy(-f), ArrowDown: () => stepBy(-f), PageUp: () => stepAge(1), PageDown: () => stepAge(-1), Home: () => moveTo(AGES[0].from), End: () => moveTo(NOW) }[k];
  if (!act) return;
  e.preventDefault();
  e.stopPropagation(); // the page's own arrow shortcuts would step the date a second time
  act();
});
// deep time's data starts loading as soon as the visitor reaches for an age that needs it
for (const ev of ['pointerover', 'focusin', 'touchstart'])
  agesRow.addEventListener(
    ev,
    e => {
      const a = AGES[e.target.dataset?.i];
      if (a && a.to <= -1e5) loadPaleo();
      else if (a?.from < -5e4) window.Space?.loadIceAge?.();
    },
    { passive: true },
  );
agesRow.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) goToAge(AGES[+b.dataset.i]);
});

// ---------- go to a year: the date opens it
const jump = $('#jump'),
  nowBtn = $('#now');
$('#jump-form').onsubmit = e => {
  e.preventDefault();
  const typed = $('#jump-year').value.trim(),
    y = parseWhen(typed);
  badDate(y == null && (/^\d{4,}$/.test(typed) ? `The strip of time ends in ${NOW}.` : 'Try 1066, 500 BCE, 18th century or 66 million years ago.'));
  if (y == null) return;
  closeJump(false);
  moveTo(y);
};
// say what is wrong with a date that could not be read, or clear that
function badDate(why) {
  $('#jump-form').classList.toggle('bad', !!why);
  $('#jump-year').setAttribute('aria-invalid', !!why);
  $('#jump-note').textContent = why || '';
  show($('#jump-note'), !!why);
}
$('#jump-year').oninput = () => badDate('');
function openJump() {
  show(jump, true);
  nowBtn.setAttribute('aria-expanded', 'true');
  badDate('');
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
$('#jump-today').onclick = () => {
  closeJump(true);
  moveTo(NOW);
};
addEventListener('pointerdown', e => {
  if (!jump.hidden && !jump.contains(e.target) && !nowBtn.contains(e.target)) closeJump(false);
});
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || jump.hidden) return;
  e.preventDefault(); // one Escape closes one thing
  closeJump(true);
});

// ---------- Play: time runs along the strip at an even pace, with the globe turning to follow where things happen,
// until the present day. The speed shows while it runs; a tap on it steps through the four speeds.
export let timer = null;
export const PLAY = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1l9 5-9 5z" fill="currentColor"/></svg>';
export const PAUSE = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1h3v10H2zM7 1h3v10H7z" fill="currentColor"/></svg>';
const PACE = 45; // pixels of strip a second at 1×
const SPEEDS = [1, 2, 4, 0.5];
let speed = 1;
try {
  const s = +localStorage.getItem('atlas-speed');
  if (SPEEDS.includes(s)) speed = s;
} catch {}
const speedBtn = $('#speed');
const showSpeed = () => {
  speedBtn.textContent = `${speed === 0.5 ? '½' : speed}×`;
  speedBtn.setAttribute('aria-label', `Speed ${speed} times. Change the speed`);
};
speedBtn.onclick = () => {
  speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
  showSpeed();
  try {
    localStorage.setItem('atlas-speed', speed);
  } catch {}
};
showSpeed();
export function stopPlay() {
  cancelAnimationFrame(timer);
  timer = null;
  setFollow(false);
  show(speedBtn, false);
  $('#play').innerHTML = PLAY;
  $('#play').setAttribute('aria-label', 'Play through time');
}
$('#play').onclick = () => {
  if (player()) return togglePlayer();
  if (timer) return stopPlay();
  cancelAnimationFrame(glide);
  if (state.t >= presentT() - 0.01) state.t = AGES[AGES.length - 1].from; // at today already: play the last age again
  state.moved = true;
  state.any = false;
  $('#play').innerHTML = PAUSE;
  $('#play').setAttribute('aria-label', 'Pause');
  show(speedBtn, true);
  let last = performance.now(),
    x = xOf(state.t);
  const step = now => {
    if (!timer) return;
    x += (Math.min(100, now - last) / 1000) * PACE * speed;
    last = now;
    state.t = tOf(x);
    render();
    if (state.t >= presentT() - 1e-6) stopPlay();
    else timer = requestAnimationFrame(step);
  };
  timer = requestAnimationFrame(step);
  setFollow(true);
};
