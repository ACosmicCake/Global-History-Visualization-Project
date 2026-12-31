// Pins: which records show (visiblePins, riding their plates in deep time), sprite sizes, labels and their placement
// each frame, and clustering of dense spots into one badge.
import { domainOn, inWindow, minImportance, paleoOn, rankOf, windowNow } from './time.js';
import { state } from './state.js';
import { CLOSE_AT, HEAD_Y, TIP_Y, isMajor, isPin, pinTexture, standsOut } from './badges.js';
import { GLOBE_R, globe, hoverId, render } from './main.js';
import { gamePins } from './game.js';
import { placeCities } from './people.js';
const { THREE } = window; // the vendored libraries (classic scripts)

// in deep time a pin rides on its plate: today's find spot turned with the same rotation as the continents shown,
// else the record's own sourced paleo-position, else today's coordinates (past the plate model's reach)
export const placed = p => {
  if (!paleoOn() || p.lat == null) return p;
  const q = window.Space.platePos?.(p.lat, p.lon) || (p.paleo?.lat != null && { lat: p.paleo.lat, lon: p.paleo.lon });
  return q ? { ...p, lat: q.lat, lon: q.lon } : p;
};
window.addEventListener('paleo-ready', () => render());
export function visiblePins() {
  if (state.film) return []; // the film is about the Earth; the pins come back when it ends
  if (state.game) return gamePins().map(placed); // the game shows no pins but its answer
  const win = windowNow(),
    mi = minImportance();
  // the open record always shows (with its route), whatever the date or the filters: its pin must not vanish while it is
  // being read
  return state.pins
    .filter(
      p =>
        p.lat != null &&
        (p.id === state.selected || (domainOn(p) && rankOf(p) >= mi && (state.any || inWindow(p, win)))),
    )
    .map(placed);
}

// Sprite size in screen pixels. Importance sets how loud a pin is: large markers for 5s, medium for 4s, small dots for the rest, which become markers as the camera closes in. The camera height eases
// it (a little larger close in), and the hovered and selected pins grow. Sprites keep a constant pixel size, so pins stay crisp at every zoom.
export const PIN_SIZE = { 6: 46, 5: 38, 4: 26 },
  DOT_SIZE = { 3: 20, 2: 17, 1: 15 };
export function pinPx(p, alt, big) {
  const near = 1 - Math.min(1, Math.max(0, (Math.log(alt) - Math.log(0.08)) / (Math.log(3) - Math.log(0.08)))); // 0 far .. 1 close
  const stack = p.cluster && !isMajor(p),
    base = (stack ? 20 : big ? (PIN_SIZE[p.importance] ?? 24) : (DOT_SIZE[p.importance] ?? 15)) * (0.82 + 0.38 * near);
  return base * (p.id === state.selected ? 1.4 : p.id === hoverId ? 1.2 : 1);
}
// Labels: crisp screen-facing text beside the badge, with a dark halo for legibility on land and sea
export const LABEL_PX = 13,
  LABEL_RES = 3;
export const labelCache = new Map();
export function labelTexture(text) {
  // cached: pins are rebuilt on every data refresh and zoom tier
  if (!labelCache.has(text)) labelCache.set(text, drawLabel(text));
  return labelCache.get(text);
}
// a pin's name on the globe: its title without the dates or other names in brackets, which its entry gives
export const pinName = p => (p.title || '').replace(/\s*\([^)]*\)(?=$| \+\d+$)/, '');
export function drawLabel(text) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d'),
    font = `500 ${LABEL_PX * LABEL_RES}px Inter, "Segoe UI", system-ui, sans-serif`;
  g.font = font;
  const t = text.length > 34 ? text.slice(0, 32) + '…' : text,
    pad = 4 * LABEL_RES;
  c.width = Math.ceil(g.measureText(t).width) + pad * 2;
  c.height = Math.ceil(LABEL_PX * LABEL_RES * 1.5);
  g.font = font;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 4 * LABEL_RES;
  g.strokeStyle = 'rgba(6,9,16,0.78)';
  g.strokeText(t, pad, c.height / 2);
  g.fillStyle = 'rgba(240,243,248,0.96)';
  g.fillText(t, pad, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return { tex, w: c.width / LABEL_RES, h: c.height / LABEL_RES };
}
export const labelMin = () => {
  const a = state.alt;
  return a > 1.9 ? 5 : a >= CLOSE_AT[3] ? 4 : a >= CLOSE_AT[2] ? 3 : a >= CLOSE_AT[1] ? 2 : 1;
}; // 5s and 6s are always named, 4s when there's room, the rest as they come to stand out, or on hover

export const pinSprites = new Map(); // id -> { group, sprite, halo, label, p }
export const pinData = new Map(); // id -> the datum object handed to globe.gl (kept stable between renders)
export const _v = new THREE.Vector3();
export function placePinSprites() {
  // per frame: size, horizon fade, selection pulse, label collisions
  const cam = globe.camera(),
    el = globe.renderer().domElement,
    H = el.clientHeight || innerHeight,
    W = el.clientWidth || innerWidth;
  const p11 = cam.projectionMatrix.elements[5],
    camPos = cam.position,
    cd = camPos.length(),
    now = performance.now();
  const k = 2 / (H * p11),
    lm = labelMin(),
    wanted = [],
    badges = []; // where the pins themselves are, as boxes
  const win = windowNow(),
    ahead = Math.max(1e-6, win.to - state.t),
    behind = Math.max(1e-6, state.t - win.from);
  const telling = !!window.Sequence?.playing && !state.film; // a sequence draws its own places and names: the other pins step back
  const seen = { shown: 0, facing: 0, inView: 0, x: 0, y: 0, z: 0, behind: new Map() };
  for (const entry of pinSprites.values()) {
    const { group, sprite, halo, label, p } = entry,
      pos = group.position,
      r = pos.length();
    if (!r) continue;
    const facing = pos.dot(camPos) / (r * cd); // cosine between the pin and the camera direction
    const horizon = GLOBE_R / cd; // below this the pin is behind the Earth's limb
    const vis = Math.min(1, Math.max(0, (facing - horizon) / 0.06));
    // where the shown records are, weighted by importance: for the cue toward history out of view, and for Follow
    const n = p.cluster ? p.cluster.length : 1,
      wt = n * (p.importance || 1) ** 2;
    seen.shown += n;
    seen.x += (pos.x / r) * wt;
    seen.y += (pos.y / r) * wt;
    seen.z += (pos.z / r) * wt;
    let onScreen = false;
    if (facing > horizon + 0.05) {
      seen.facing += n;
      _v.copy(pos).project(cam);
      onScreen = Math.abs(_v.x) < 0.95 && Math.abs(_v.y) < 0.9;
    }
    if (onScreen) seen.inView += n;
    else for (const q of p.cluster || [p]) seen.behind.set(q.region, (seen.behind.get(q.region) || 0) + (q.importance || 1) ** 2);
    sprite.visible = vis > 0.01;
    // a record fades and shrinks with its distance from the date shown, so what happened then reads first
    const special = p.id === state.selected || p.id === hoverId;
    const far = special || state.any ? 0 : Math.min(1, Math.max(0, (p.start - state.t) / ahead, (state.t - p.until) / behind));
    // a dot under the pointer grows but stays a dot: as a map pin it would stand clear of the pointer, and flicker
    const big = p.id === state.selected || standsOut(p, state.alt),
      stands = isPin(p, big),
      tex = pinTexture(p, big);
    if (sprite.material.map !== tex) {
      sprite.material.map = tex;
      sprite.material.needsUpdate = true;
    }
    sprite.material.opacity = vis * (1 - 0.65 * far) * (big ? 1 : 0.88) * (telling && !special ? 0.3 : 1);
    const px = pinPx(p, state.alt, big) * (1 - 0.25 * far);
    sprite.scale.setScalar(px * k);
    sprite.center.set(0.5, stands ? 1 - TIP_Y : 0.5);
    const lift = stands ? px * (TIP_Y - HEAD_Y) : 0, // from the place up to the middle of the marker
      half = stands ? px * 0.33 : px / 2;
    if (onScreen) {
      const x = ((_v.x + 1) * W) / 2, // _v still holds this pin's place on the screen
        y = ((1 - _v.y) * H) / 2;
      badges.push([x - half, y - lift - half, x + half, stands ? y : y + half]);
    }
    if (halo) {
      const pulse = 1.9 + 0.35 * Math.sin(now / 380);
      halo.visible = sprite.visible;
      halo.material.opacity = 0.55 * vis;
      halo.scale.setScalar(px * pulse * k);
      halo.center.set(0.5, 0.5 - lift / (px * pulse));
    }
    if (label) {
      label.visible = false;
      if (vis > 0.3 && (special || (!telling && p.importance >= lm && far < 0.6))) {
        _v.copy(pos).project(cam);
        const mid = ((_v.x + 1) * W) / 2,
          right = mid + half + 2,
          left = right + label.userData.w > W - 4 && mid - half - 2 - label.userData.w > 4, // no room before the screen's edge: the name goes on the other side
          x = left ? mid - half - 2 - label.userData.w : right,
          y = ((1 - _v.y) * H) / 2 - lift;
        wanted.push({
          entry,
          vis,
          rank: (special ? 100 : 0) + p.importance + (p.outline ? 0 : 0.5) - 2 * far,
          box: [x, y - label.userData.h / 2, x + label.userData.w, y + label.userData.h / 2],
          half,
          left,
          lift,
        });
      }
    }
  }
  // greedy placement: the most important names first, skipping any that would overlap one already placed
  wanted.sort((a, b) => b.rank - a.rank);
  const placed = chromeRects(now),
    shown = [];
  window.DeepTime?.placeLabels(placed, state.alt, k, W, H, cam); // supercontinents and old oceans come first
  for (const w of wanted) {
    const [x0, y0, x1, y1] = w.box;
    if (placed.some(([a0, b0, a1, b1]) => x0 < a1 && x1 > a0 && y0 < b1 && y1 > b0)) continue;
    placed.push(w.box);
    shown.push(w.box);
    const { label } = w.entry,
      { w: lw, h: lh } = label.userData;
    label.visible = true;
    label.material.opacity = w.vis;
    label.scale.set(lw * k, lh * k, 1);
    label.center.set(w.left ? 1 + (w.half + 2) / lw : -(w.half + 2) / lw, 0.5 - w.lift / lh); // anchor the text just beside the badge
  }
  placeCities(placed, badges, k, W, H, cam); // then the largest cities
  window.Borders?.placeLabels(placed, state.alt, k, W, H, cam); // polity names take what space is left
  pinsSeen = seen;
  labelBoxes = shown;
  pinBoxes = badges;
}
export let pinBoxes = []; // where the pins themselves are on the screen this frame, as boxes
export let labelBoxes = []; // the pin names drawn this frame, as screen boxes (read by the smoke test)
// how many of the shown pins face the camera, how many of those are on the screen, the importance-weighted centre of them all, and the regions of those
// out of view; measured each frame by placePinSprites
export let pinsSeen = { shown: 0, facing: 0, inView: 0, x: 0, y: 0, z: 0, behind: new Map() };
// The screen's controls, as boxes the label placer treats as taken, so no name draws under the header, a panel or
// the time console. Measured at most five times a second, not every frame.
const CHROME = ['#find', '#topics', '#filters', '#notice', '#layers-btn', '#zoom', '#panel', '#time', '#cue', '#p-extra'];
let chrome = [],
  chromeAt = -1e9;
function chromeRects(now) {
  if (now - chromeAt > 200) {
    chromeAt = now;
    chrome = [];
    for (const sel of CHROME) {
      const el = document.querySelector(sel),
        r = el?.getBoundingClientRect();
      if (r && r.width && r.height && getComputedStyle(el).visibility !== 'hidden') chrome.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4]);
    }
  }
  return chrome.slice();
}
// Dense spots become one count badge. The cell follows the camera height, about a badge's width on screen; the open
// record stays out of it. Up close only records at nearly the same place remain together, so a stack stays reachable.
export function clusterPins(pins) {
  const cell = Math.max(0.01, state.alt),
    cells = new Map();
  for (const p of pins) {
    if (p.id === state.selected) continue;
    const key = `${isMajor(p) ? 'major' : 'quiet'}:${Math.floor(p.lat / cell)}:${Math.floor(p.lon / cell)}`; // major records never disappear into a stack of quiet ones
    (cells.get(key) || cells.set(key, []).get(key)).push(p);
  }
  const out = pins.filter(p => p.id === state.selected);
  for (const [key, group] of cells) {
    if (group.length < (key.startsWith('major') || state.alt < 0.3 ? 2 : 3)) {
      out.push(...group);
      continue;
    }
    group.sort((a, b) => rankOf(b) - rankOf(a) || b.importance - a.importance);
    const top = group[0],
      lat = group.reduce((a, p) => a + p.lat, 0) / group.length,
      lon = group.reduce((a, p) => a + p.lon, 0) / group.length;
    out.push({
      id: `cluster:${key}`,
      cluster: group,
      lat,
      lon,
      importance: top.importance,
      domains: top.domains,
      outline: top.outline,
      title: `${top.title} +${group.length - 1}`,
      start: Math.min(...group.map(p => p.start)),
      end: Math.max(...group.map(p => p.end)),
      until: Math.max(...group.map(p => p.until)),
    });
  }
  return out;
}
