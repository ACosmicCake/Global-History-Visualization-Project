// Living Atlas viewer: a rotatable globe and one strip of time, pins filtered by date and importance (spec 11.1), and
// routes for moving events.
// Data comes from api/pins.json: live from server.mjs locally, refreshed every 15 seconds; a static file, fetched once, on the published site.
// Libraries load as pinned UMD scripts in index.html: three@0.149.0, globe.gl@2.27.2.
import './webgl-check.js'; // first: stops here, with a message, where the globe can't run
import { KIND_LABELS, REGION_LABELS } from '../shared/labels.mjs';
import { $, esc, show } from './dom.js';
import { state } from './state.js';
import { drawTopics, listNow, listSoon, openPlace } from './list.js';
import { earthSoon } from './earth.js';
import { NOW, clampT, windowAt } from './ages.js';
import { domainOn, fmtYear, inWindow, minImportance } from './time.js';
import { CLOSE_AT, DOMAINS, badgeURL, baseColor, colorOf, haloTexture, isMajor, pinTexture, standsOut } from './badges.js';
import { clusterPins, labelTexture, pinData, pinSprites, placePinSprites, placed, visiblePins } from './pins.js';
import { PAUSE, PLAY, drawStrip, stepAge, stepBy, stopPlay, timer } from './strip.js';
import { fetchSoon, kmBetween, openRecord, recordCache, reframe } from './panel.js';
import { leaveTour, playTour, startTour, stopPlaying, tourBar, tourPlaying, tourStep } from './tours.js';
import { startFilm } from './film.js';
import { applyHash, flash, queueURL, resumeLast, setRestoring } from './url.js';
import { checkCurve } from './vitals.js';
import { initCue } from './cue.js';
import { gameMarks, gameTick, startGame } from './game.js';
import { back, drawerOpen, openArea, openCard, registerCard, restoreStack, setSheet, sheetStep, stamp, top } from './drawer.js';
const { THREE, Globe } = window;

export const GLOBE_R = 100;
export let hoverId = null;

// ---------- globe
const zoomK = () => Math.min(1, Math.max(0.0015, state.alt / 1.8)); // pins and labels shrink as the camera comes in, down to street scale
const tip = p =>
  p.cluster
    ? `<div class="tip"><span class="d">${p.cluster.length} records here</span>${p.cluster
        .slice(0, 6)
        .map(x => `<p>${esc(x.title)}</p>`)
        .join('')}${p.cluster.length > 6 ? '<p>…</p>' : ''}</div>`
    : `<div class="tip"><span class="d">${esc(p.display)}${p.outline ? '' : ' · full story'}${p.unc >= 100 ? ` · place within about ${Math.round(p.unc).toLocaleString()} km` : ''}</span><b>${esc(p.title)}</b>${p.summary ? `<p>${esc(p.summary)}</p>` : ''}</div>`;
// High-density screens (2x, 3x) would render 4–9 times the pixels for little visible gain on a moving globe: cap the
// drawing resolution at 1.5x (and antialias only at 1x, where it is needed and cheap)
const PR = Math.min(window.devicePixelRatio || 1, 1.5);
export const globe = Globe({ animateIn: true, rendererConfig: { antialias: PR < 1.25, alpha: true, powerPreference: 'high-performance' } })(
  $('#globe'),
)
  .backgroundColor('rgba(0,0,0,0)')
  .showGraticules(false)
  .showAtmosphere(false)
  .pointsTransitionDuration(0)
  .pathTransitionDuration(0)
  .labelsTransitionDuration(0)
  .customThreeObject(p => {
    // pins are screen-sized badge sprites (see placePinSprites)
    const mat = new THREE.SpriteMaterial({
      map: pinTexture(p, standsOut(p, state.alt)),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false,
    });
    const group = new THREE.Group(),
      sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 10 + p.importance;
    sprite.visible = false;
    group.add(sprite); // shown by placePinSprites once sized
    sprite.raycast = function (r, hits) {
      if (this.visible) THREE.Sprite.prototype.raycast.call(this, r, hits);
    }; // no clicks on hidden pins
    const lt = labelTexture(p.title || '');
    const label = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: lt.tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }),
    );
    label.userData = { w: lt.w, h: lt.h };
    label.renderOrder = 20;
    label.visible = false;
    label.raycast = () => {};
    group.add(label);
    pinSprites.set(p.id, { group, sprite, halo: null, label, p });
    return group;
  })
  .customThreeObjectUpdate((obj, p) => {
    // runs for every pin on each render: move it, and add or drop the selection halo
    Object.assign(obj.position, globe.getCoords(p.lat, p.lon, 0.004 + p.importance * 0.0012)); // the most important pin wins the pointer where pins overlap
    const e = pinSprites.get(p.id);
    if (!e) return;
    e.p = p;
    const lt = labelTexture(p.title || '');
    if (e.label.material.map !== lt.tex) {
      e.label.material.map = lt.tex;
      e.label.userData = { w: lt.w, h: lt.h };
      e.label.material.needsUpdate = true;
    }
    if (p.id === state.selected && !e.halo) {
      e.halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: haloTexture,
          color: baseColor(p),
          transparent: true,
          depthTest: false,
          depthWrite: false,
          sizeAttenuation: false,
        }),
      );
      e.halo.renderOrder = 9;
      e.halo.visible = false;
      e.halo.raycast = () => {};
      obj.add(e.halo);
    } else if (p.id !== state.selected && e.halo) {
      obj.remove(e.halo);
      e.halo.material.dispose();
      e.halo = null;
    }
  })
  .customLayerLabel(tip)
  .onCustomLayerClick(p => (pressQuiet() ? null : p.cluster ? openCluster(p) : goTo(p.id)))
  .onCustomLayerHover(p => {
    $('#globe').style.cursor = p ? 'pointer' : '';
    hoverId = p?.id ?? null;
    fetchSoon(p && !p.cluster ? p.id : null);
  })
  .labelLat('lat')
  .labelLng('lon')
  .labelText('title')
  .labelSize(() => 0.5 * zoomK())
  .labelDotRadius(0)
  .labelColor(() => 'rgba(233,237,244,0.82)')
  .labelAltitude(0.03)
  .labelResolution(2)
  .labelLabel(tip)
  .onLabelClick(p => pressQuiet() || goTo(p.id))
  .pathPoints('pts')
  .pathPointLat(p => p.lat)
  .pathPointLng(p => p.lon)
  .pathColor(p => (p.ring ? p.color : [p.color, 'rgba(255,255,255,0.15)']))
  .pathStroke(p => (p.ring ? 0.7 : p.wall ? 2.2 : p.dated ? 1.8 : 1.1))
  .pathDashLength(p => (p.wall || p.ring ? 1 : 0.04))
  .pathDashGap(p => (p.wall || p.ring ? 0 : 0.02))
  .pathDashAnimateTime(p => (p.wall || p.ring ? 0 : 9000))
  .arcStartLat('a')
  .arcStartLng('b')
  .arcEndLat('c')
  .arcEndLng('d')
  .arcColor('color')
  .arcStroke(0.45)
  .arcAltitudeAutoScale(0.3)
  .arcDashLength(0.35)
  .arcDashGap(0.12)
  .arcDashAnimateTime(2600)
  .arcsTransitionDuration(0)
  .arcLabel(
    a =>
      `<div class="tip"><span class="d">${esc(a.label)}</span><b>${esc(a.title)}</b>${a.because ? `<p>${esc(a.because)}</p>` : ''}</div>`,
  )
  .onArcClick(a => pressQuiet() || a.game || goTo(a.id));
window.Space.init(globe); // satellite Earth, clouds, stars, Sun and Moon (space.js)
window.Fossils.init(globe, () => {
  render();
});
window.Coastlines.init(globe);
window.Borders?.init(globe); // dated polity borders (borders.js)
// deep-time visuals: scenes for records, names on the moving continents, marks on the strip, the film (deeptime.json)
export let deepTime = null;
fetch('deeptime.json')
  .then(r => r.json())
  .then(d => {
    deepTime = d;
    window.DeepTime?.init(globe, d.labels);
    render();
  })
  .catch(err => console.error('deeptime', err));
// spacecraft in the sky (spacecraft.js): clicking one opens its record once that record is published
window.Spacecraft?.init(globe, { onPick: id => openRecord(id), known: id => state.pins.some(p => p.id === id) });
globe.pointOfView({ lat: 28, lng: 25, altitude: state.alt });
globe.controls().autoRotate = false;

// Smooth zoom and drag: the stock wheel zoom jumps one step per notch, so we take over the wheel and ease the
// camera altitude toward a target in log space every frame; rotation gets inertia from the controls' damping.
globe.renderer().setPixelRatio(PR);
const controls = globe.controls();
controls.enableZoom = false;
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.55;
const ALT_MIN = 0.04,
  ALT_MAX = 6;
const camAlt = () => globe.camera().position.length() / GLOBE_R - 1;
let zoomTarget = null;
$('#globe').addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY; // lines/pages -> pixels
    const from = zoomTarget ?? camAlt();
    zoomTarget = Math.min(ALT_MAX, Math.max(ALT_MIN, from * Math.exp(Math.max(-200, Math.min(200, step)) * 0.0022)));
  },
  { passive: false },
);
let pinch = null; // two-finger pinch feeds the same eased zoom
$('#globe').addEventListener(
  'touchstart',
  e => {
    if (e.touches.length === 2)
      pinch = {
        d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY),
        alt: globe.pointOfView().altitude,
      };
  },
  { passive: true },
);
$('#globe').addEventListener(
  'touchmove',
  e => {
    if (!pinch || e.touches.length !== 2) return;
    const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    zoomTarget = Math.min(ALT_MAX, Math.max(ALT_MIN, pinch.alt * (pinch.d / d)));
  },
  { passive: true },
);
$('#globe').addEventListener(
  'touchend',
  () => {
    pinch = null;
  },
  { passive: true },
);

// Per frame: ease the camera distance in log space (frame-rate independent).
// Rebuilding pins and labels is expensive, so that waits until the camera settles and the detail tier changes.
let lastFrame = performance.now(),
  settleTimer = null,
  tierKey = '';
const still = matchMedia('(prefers-reduced-motion: reduce)');
const tier = () => `${minImportance()}|${Math.round(Math.log2(zoomK()) * 3)}`;
// ---------- planet-wide records: no single place, so no pin. A faint ring at the globe's edge says "something
// planet-wide is happening now"; the list names them.
let ringOn = false;
function renderPlanet(planet) {
  ringOn = planet.length > 0 && !drawerOpen() && !window.Sequence?.playing && !state.game;
  show($('#planet-ring'), ringOn);
  placePlanetOrbit();
}
const _o = new THREE.Vector3();
function placePlanetOrbit() {
  // per frame: the ring on the globe's edge (cheap: one style write)
  if (!ringOn) return;
  const ring = $('#planet-ring');
  const cam = globe.camera(),
    el = globe.renderer().domElement,
    W = el.clientWidth || innerWidth,
    H = el.clientHeight || innerHeight;
  _o.set(0, 0, 0).project(cam);
  const cx = ((_o.x + 1) * W) / 2,
    cy = ((1 - _o.y) * H) / 2,
    d = cam.position.length();
  const r = ((Math.tan(Math.asin(Math.min(0.999, GLOBE_R / d))) / Math.tan((cam.fov * Math.PI) / 180 / 2)) * H) / 2; // the globe's radius in px
  const fits = r * 2 < Math.min(W, H) * 1.05;
  ring.hidden = !fits;
  if (fits) ring.style.cssText = `left:${cx - r - 3}px;top:${cy - r - 3}px;width:${r * 2 + 6}px;height:${r * 2 + 6}px`;
}

let mid = null; // where the middle of the picture is now, in pixels (centreView)
(function zoomFrame(now) {
  const dt = Math.min(64, (now ?? performance.now()) - lastFrame);
  lastFrame = now ?? performance.now();
  if (zoomTarget != null) {
    const cam = globe.camera(),
      cur = camAlt();
    const ease = 1 - Math.pow(1 - 0.24, dt / 16.7);
    let next = Math.exp(Math.log(cur) + (Math.log(zoomTarget) - Math.log(cur)) * ease);
    if (Math.abs(Math.log(next / zoomTarget)) < 0.001) {
      next = zoomTarget;
      zoomTarget = null;
    }
    cam.position.setLength(GLOBE_R * (1 + next));
    controls.rotateSpeed = 0.55 * Math.min(1, Math.max(0.06, next / 2)); // calmer dragging close in
    cameraMoved(next);
  }
  centreView(dt);
  placePinSprites();
  placePlanetOrbit();
  requestAnimationFrame(zoomFrame);
})();
let skyAlt = 0;
function cameraMoved(alt) {
  state.alt = alt;
  listSoon();
  // the sky depends only on height, so a pan (or a sequence following a route) skips that work
  if (Math.abs(Math.log(alt / (skyAlt || alt * 2))) > 0.01) {
    skyAlt = alt;
    updateSky();
  }
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    const t = tier();
    if (t !== tierKey) {
      tierKey = t;
      render();
    }
  }, 160);
}
controls.addEventListener('change', () => cameraMoved(camAlt())); // drags
setInterval(() => {
  const a = camAlt();
  if (Math.abs(a - state.alt) / state.alt > 0.05) cameraMoved(a);
}, 250); // tweened fly-tos
// the globe has the screen above the strip of time (all of it during the film), so its middle is the middle you see
export function sizeGlobe() {
  const h = innerHeight - (state.film ? 0 : $('#time').offsetHeight);
  if (globe.width() !== innerWidth || globe.height() !== h) globe.width(innerWidth).height(h);
}
addEventListener('resize', sizeGlobe);
// What the camera looks at stands in the middle of the open part of the screen: beside the drawer on a computer, above
// it on a phone, above a story's words while one plays. It is set here only, and eases as the drawer moves.
function centreView(dt) {
  const W = globe.width(),
    H = globe.height(),
    a = state.film ? null : openArea(),
    to = a ? { x: (a.left + a.right) / 2, y: (a.top + a.bottom) / 2 } : { x: W / 2, y: H * 0.42 },
    k = !mid || still.matches ? 1 : 1 - Math.pow(0.86, dt / 16.7);
  mid = { x: (mid?.x ?? to.x) + (to.x - (mid?.x ?? to.x)) * k, y: (mid?.y ?? to.y) + (to.y - (mid?.y ?? to.y)) * k };
  if (Math.hypot(to.x - mid.x, to.y - mid.y) < 0.3) mid = to;
  const key = `${W}|${H}|${mid.x.toFixed(1)}|${mid.y.toFixed(1)}`;
  if (key === centreView.key) return;
  centreView.key = key;
  globe.camera().setViewOffset(W, H, W / 2 - mid.x, H / 2 - mid.y, W, H);
  listSoon(); // other entries are in view now
}
new ResizeObserver(sizeGlobe).observe($('#time'));
// Sea level through the ice ages (Spratt and Lisiecki 2016, thousand-year steps back to 798,000 years ago), how far below
// today's it stood at the date shown. Fetched the first time the date is old enough to need it. Small values near the
// present are within the study's margin, so nothing is drawn for them.
let seaCurve = null,
  seaLoading = false;
// The African Humid Period, when the Sahara held lakes, animals and people: about 11,000 to 5,000 years ago, ending within a few centuries
const humidAt = bp => Math.min(1, Math.max(0, (11500 - bp) / 500)) * Math.min(1, Math.max(0, (bp - 4700) / 300));
function seaDropAt(t) {
  const ka = (1950 - t) / 1000;
  if (ka < 8 || ka > 798) return 0;
  if (!seaCurve) {
    if (!seaLoading) {
      seaLoading = true;
      fetch('paleo/sealevel.json')
        .then(r => r.json())
        .then(d => {
          seaCurve = d.curve;
          render();
        })
        .catch(() => {
          seaLoading = false;
        });
    }
    return 0;
  }
  const i = Math.min(seaCurve.length - 2, Math.floor(ka)),
    [a, ma] = seaCurve[i],
    [b, mb] = seaCurve[i + 1];
  const drop = -(ma + ((mb - ma) * (ka - a)) / (b - a));
  return drop >= 5 ? drop : 0;
}
function yearToDate(y) {
  if (!(y > -270000 && y < 270000)) return new Date();
  const d = new Date(Date.UTC(2000, 0, 1));
  d.setUTCFullYear(Math.floor(y));
  return new Date(d.getTime() + (y - Math.floor(y)) * 365.2425 * 864e5);
}
export function updateSky() {
  const present = state.t >= NOW - 1,
    cloudBtn = $('#clouds'); // the cloud image is today's weather, so it shows only in the present day
  if (cloudBtn.disabled === present) {
    cloudBtn.disabled = !present;
    cloudBtn.title = present ? 'Clouds from a recent satellite image' : 'Clouds show only in the present day';
  }
  window.Space.update({
    date: state.t > -4000 ? yearToDate(state.t) : new Date(),
    sunDate: new Date(),
    sunMode: state.realSun ? 'real' : 'camera',
    nightLights: state.t >= 1900,
    clouds: state.clouds && present,
    zoomAlt: state.alt,
  });
  window.Space.showPlateEdges(state.plateEdges);
  state.paleoMa = window.Space.setPaleo(state.t < -2e6 ? -state.t / 1e6 : null);
  const lifeMa = state.t < -2e6 && -state.t / 1e6 <= 560 ? -state.t / 1e6 : null,
    coastBtn = $('#coastlines'); // the Life period, easing out just past it
  if (coastBtn.disabled === (lifeMa != null)) {
    coastBtn.disabled = lifeMa == null;
    coastBtn.title =
      lifeMa != null
        ? 'Today’s coastlines, carried back with the plates, to show where today’s continents were'
        : 'Today’s coastlines show on the moving plates in the Life period, the last 540 million years';
  }
  window.Coastlines.update(state.coastlines && !state.film ? lifeMa : null);
  state.seaDrop = seaDropAt(state.t);
  const bp = 1950 - state.t;
  window.Space.setSeaDrop(state.seaDrop * Math.min(1, Math.max(0, (bp - 8000) / 1000))); // the shelves flood gradually, not at a stroke, as the curve ends
  window.Space.setIce(bp);
  state.humid = humidAt(bp);
  window.Space.setClimate(Math.min(1, state.seaDrop / 125), state.humid);
  window.Borders?.update(state.t, state.borders && !state.film);
  window.DeepTime?.update(state.paleoMa >= 10 ? -state.t / 1e6 : null); // past the plate model the names ride the cratons' best-guess path
  window.Fossils.update(state.fossils && state.paleoMa != null ? -state.t / 1e6 : null);
  window.Spacecraft?.update(state.film ? -1e9 : state.t, state.t > -4000 ? yearToDate(state.t) : new Date());
}

// ---------- rendering
// A dated route (every waypoint has a year) grows as time passes: the legs reached by state.t, plus the leg under way
function routeSoFar(p) {
  const w = p.waypoints;
  if (!w.every(x => typeof x.year === 'number')) return w;
  const pts = w.filter(x => x.year <= state.t);
  const next = w.find(x => x.year > state.t),
    last = pts[pts.length - 1];
  if (last && next) {
    const f = (state.t - last.year) / (next.year - last.year);
    // the short way round: a leg from 179°W to 178°E crosses the date line, not the whole globe (globe.gl draws the
    // finished legs that way too)
    const dLon = ((((next.lon - last.lon) % 360) + 540) % 360) - 180;
    pts.push({ lat: last.lat + (next.lat - last.lat) * f, lon: last.lon + dLon * f });
  }
  return pts;
}
function uncertaintyRing(p) {
  // the open record's margin of error for its place, as a circle on the globe
  const q = placed(p);
  return { pts: circlePts(q.lat, q.lon, p.unc), color: 'rgba(255,255,255,0.7)', ring: true };
}
// a circle of km kilometres around a point, as path points
function circlePts(lat0, lon0, km) {
  const q = { lat: lat0, lon: lon0 },
    r = km / 6371,
    lat = (q.lat * Math.PI) / 180,
    lon = (q.lon * Math.PI) / 180,
    pts = [];
  for (let i = 0; i <= 72; i++) {
    const b = (i / 72) * 2 * Math.PI,
      la = Math.asin(Math.sin(lat) * Math.cos(r) + Math.cos(lat) * Math.sin(r) * Math.cos(b));
    pts.push({
      lat: (la * 180) / Math.PI,
      lon: ((lon + Math.atan2(Math.sin(b) * Math.sin(r) * Math.cos(lat), Math.cos(r) - Math.sin(lat) * Math.sin(la))) * 180) / Math.PI,
    });
  }
  return pts;
}
let shownArcs = null,
  here = null; // What happened here: { lat, lon, km } while its list is open
export function render() {
  tierKey = tier();
  updateSky();
  const shown = visiblePins();
  const pins = shown.filter(p => !p.global),
    planet = shown.filter(p => p.global); // planet-wide records get a chip, not a misleading pin
  renderPlanet(planet);
  // One persistent datum per pin, so globe.gl keeps each badge and only adds or removes the pins entering or
  // leaving the time window (fresh objects every render would rebuild every sprite and make the pins flash)
  const drawn = clusterPins(pins),
    ids = new Set(drawn.map(p => p.id));
  for (const id of [...pinData.keys()])
    if (!ids.has(id)) {
      pinData.delete(id);
      pinSprites.delete(id);
    }
  if (hoverId && !ids.has(hoverId)) hoverId = null;
  globe.customLayerData(
    drawn.map(p => {
      const d = pinData.get(p.id);
      if (d) return Object.assign(d, p);
      const n = { ...p };
      pinData.set(p.id, n);
      return n;
    }),
  );
  placePinSprites();
  // place names are drawn by the pin sprites themselves (placePinSprites), with collision avoidance
  // routes stay hidden unless the Routes layer is on; an opened record still shows its own route
  // a playing sequence draws its own smooth route, so the static one for that record steps aside
  globe.pathsData(
    pins
      .filter(p => p.waypoints?.length >= 2 && (state.paths || p.id === state.selected) && p.id !== window.Sequence?.recordId)
      .map(p => ({
        pts: routeSoFar(p),
        color: colorOf(p),
        wall: /wall/i.test(p.title),
        dated: p.waypoints.every(x => typeof x.year === 'number'),
      }))
      .filter(x => x.pts.length >= 2)
      .concat(
        pins
          .filter(p => p.id === state.selected && p.unc >= 5 && p.unc < 5000 && (!p.geometry || p.geometry === 'point'))
          .map(uncertaintyRing),
      )
      .concat(here ? [{ pts: circlePts(here.lat, here.lon, here.km), color: 'rgba(217,179,106,0.85)', ring: true }] : [])
      .concat(gameMarks().map(g => ({ pts: circlePts(g.lat, g.lon, 40 + 120 * Math.min(1, state.alt / 2)), color: '#8fb0e8', ring: true }))),
  );
  const arcs = window.Sequence?.playing ? [] : state.arcs;
  if (arcs !== shownArcs) {
    shownArcs = arcs;
    globe.arcsData(arcs);
  }

  $('#now').textContent = fmtYear(state.t);

  listSoon();
  earthSoon();
  renderFilters();
  checkCurve();
  drawStrip();
  gameTick();
  queueURL();
}

// the filters in force as one chip under the search: its words open Layers, its ✕ clears them all
let filtersKey = '';
function renderFilters() {
  const cap = t => t[0].toUpperCase() + t.slice(1),
    bits = [
      ...[...state.regions].map(k => cap(REGION_LABELS[k] || k)),
      ...[...state.kinds].map(k => cap(KIND_LABELS[k] || k)),
      ...(state.impOff.size ? [`importance ${[...state.impOff].sort().join(', ')} hidden`] : []),
    ],
    key = bits.join('|');
  if (key === filtersKey) return;
  filtersKey = key;
  const box = $('#filters');
  show(box, bits.length > 0);
  if (!bits.length) return (box.innerHTML = '');
  box.innerHTML = `<button class="f-open" aria-controls="panel" title="Change the filters">${esc(bits.join(' · '))}</button><button class="f-clear" aria-label="Clear every filter"><span class="x" aria-hidden="true">✕</span></button>`;
  box.querySelector('.f-open').onclick = () => openLayers();
  box.querySelector('.f-clear').onclick = () => {
    state.regions.clear();
    state.kinds.clear();
    state.impOff.clear();
    buildLegend();
    render();
  };
}
function buildLegend() {
  // region and kind: choosing one or more shows only those; choosing none shows all
  for (const [box, field, labels, chosen] of [
    ['#f-regions', 'region', REGION_LABELS, state.regions],
    ['#f-kinds', 'kind', KIND_LABELS, state.kinds],
  ]) {
    const n = {};
    for (const p of state.pins) n[p[field]] = (n[p[field]] || 0) + 1;
    $(box).innerHTML = Object.keys(labels)
      .filter(k => n[k])
      .sort((a, b) => n[b] - n[a])
      .map(k => `<button class="chip" data-k="${k}" aria-pressed="${chosen.has(k)}">${esc(labels[k][0].toUpperCase() + labels[k].slice(1))}<span class="n">${n[k].toLocaleString()}</span></button>`)
      .join('');
    $(box)
      .querySelectorAll('button')
      .forEach(b => {
        b.onclick = () => {
          const k = b.dataset.k;
          chosen.has(k) ? chosen.delete(k) : chosen.add(k);
          b.setAttribute('aria-pressed', chosen.has(k));
          render();
        };
      });
  }
  // importance levels: each switches its pins on or off (5 = most important); "Only" keeps just that level
  const lv = {};
  for (const p of state.pins) lv[p.importance || 0] = (lv[p.importance || 0] || 0) + 1;
  $('#imp-levels').innerHTML = [5, 4, 3, 2, 1]
    .filter(l => lv[l])
    .map(
      l =>
        `<button data-l="${l}" aria-pressed="${!state.impOff.has(l)}" title="Importance ${l} of 5: click to show or hide; double-click to show only this level"><span class="dots">${'●'.repeat(l)}${'○'.repeat(5 - l)}</span><span class="n">${lv[l].toLocaleString()}</span></button>`,
    )
    .join('');
  $('#imp-levels')
    .querySelectorAll('button')
    .forEach(b => {
      const l = +b.dataset.l;
      b.onclick = () => {
        state.impOff.has(l) ? state.impOff.delete(l) : state.impOff.add(l);
        buildLegend();
        render();
      };
      b.ondblclick = () => {
        // only this level, or everything again if it already was the only one
        const only = [1, 2, 3, 4, 5].every(x => x === l || state.impOff.has(x)) && !state.impOff.has(l);
        state.impOff = new Set(only ? [] : [1, 2, 3, 4, 5].filter(x => x !== l));
        buildLegend();
        render();
      };
    });
}
setInterval(() => {
  if (state.realSun) updateSky();
}, 60000); // the real Sun keeps moving while the page sits still
for (const [id, key] of [
  ['#borders', 'borders'],
  ['#paths', 'paths'],
  ['#coastlines', 'coastlines'],
  ['#clouds', 'clouds'],
  ['#realsun', 'realSun'],
  ['#vitals-toggle', 'vitals'],
  ['#fossils-toggle', 'fossils'],
]) {
  $(id).onclick = () => {
    state[key] = !state[key];
    $(id).setAttribute('aria-pressed', state[key]);
    render();
    updateSky();
  };
}

// turn the globe to a place, no nearer than asked
export const flyTo = (lat, lng, altitude, ms = 1200) => globe.pointOfView({ lat: Math.max(-70, Math.min(70, lat)), lng, altitude }, ms);
// an age tapped on the strip: go to its first big story after it has got under way, and turn the globe to it, so an age
// never opens on empty ocean
export function goToAge(a) {
  const from = a.from + (a.to - a.from) * 0.1,
    best = state.pins
      .filter(p => p.lat != null && !p.global && p.start >= from && p.start < a.to && p.importance >= 4 && domainOn(p))
      .sort((p, q) => p.start - q.start)[0];
  if (timer) stopPlay();
  state.t = clampT(best ? best.start : from);
  state.moved = true;
  state.any = false;
  render();
  if (!best || state.game) return;
  // in deep time the place rides its plate, so wait for the plate model
  Promise.resolve(state.t < -2e6 && window.Space?.loadPaleo?.()).then(() => {
    const q = placed(best);
    flyTo(q.lat * 0.7, q.lon, Math.max(1.8, state.alt));
  });
}
// move the strip to a record's date
export function jumpTo(id) {
  const p = state.pins.find(x => x.id === id);
  if (!p) return;
  if (timer) stopPlay();
  state.t = clampT(p.start);
  state.moved = false;
  render();
}
// open an entry, from anywhere. The strip goes to its date, unless it was already under way at the date shown.
export async function goTo(id, opts) {
  await dataReady; // an entry asked for before the records arrive waits for them
  const p = state.pins.find(x => x.id === id);
  if (p && !inWindow(p, windowAt(state.t))) jumpTo(id);
  return openRecord(id, opts);
}

// ---------- authored sequences (spec 6.2): the date follows each beat; the panel steps aside while playing
// a small copy of a Wikimedia Commons file, whatever its format; any other picture as it is
const thumbOf = (url, px) => {
  const name = url.match(/\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/)?.[1];
  return name ? `https://commons.wikimedia.org/wiki/Special:FilePath/${name}?width=${px}` : url;
};
// onDone runs when the sequence reaches its end (not when it is stopped): a playing tour moves on from there
export function playSequence(r, onDone) {
  const pin = state.pins.find(p => p.id === r.id);
  window.Sequence.play(r, {
    globe,
    color: pin ? baseColor(pin) : '#d9b36a',
    scene: deepTime?.scenes[r.id],
    getTime: () => state.t,
    ride: ({ lat, lng }) => {
      const q = placed({ lat, lon: lng });
      return { lat: q.lat, lng: q.lon };
    },
    // deep time: resolves once the plate model is in, so places ride their plates from the first frame
    ready: () => (state.t < -2e6 ? window.Space?.loadPaleo?.() : null),
    schematic: () => {
      $('#seq-title').textContent = `${r.title} · schematic animation`;
    },
    setTime: y => {
      state.t = Math.min(y, NOW);
      render();
    },
    onStart: n => {
      state.seqPaused = false; // a sequence stopped while paused must not leave the next one showing Resume
      setSeqPauseButton();
      readAt = $('#d-body').scrollTop;
      show($('#panel'), false); // the drawer steps aside while the sequence plays
      show($('#seqbar'), true);
      $('#seq-title').textContent = state.tour ? `${state.tour.title} · ${state.tour.i + 1} of ${state.tour.stops.length} · ${r.title}` : r.title;
      document.body.classList.add('story-on');
      $('#seq-caption').textContent = '';
      $('#seq-num').textContent = '';
      $('#seq-chart').replaceChildren();
      $('#seq-img').hidden = true;
      $('#seq-dots').innerHTML = Array.from({ length: n }, () => '<i></i>').join('');
      for (const [id, label] of [['#seq-prev', 'Previous beat'], ['#seq-next', 'Next beat'], ['#seq-stop', 'Stop the sequence']]) {
        $(id).disabled = false;
        $(id).setAttribute('aria-label', label);
      }
      $('#seq-pause').title = '';
    },
    caption: (i, text, consequence, num) => {
      $('#seq-caption').textContent = text;
      $('#seq-num').textContent = num || '';
      $('#seq-dots')
        .querySelectorAll('i')
        .forEach((d, j) => {
          d.classList.toggle('on', j <= i);
          d.classList.toggle('now', j === i);
          if (j === i) d.classList.toggle('cons', !!consequence);
        });
    },
    // figures compared, as bars beside the caption; null clears them
    chart: (rows, unit) => {
      const box = $('#seq-chart'),
        max = Math.max(...(rows || []).map(r => r[1]), 0);
      box.replaceChildren(
        ...(max ? rows : []).map(([label, v]) => {
          const row = document.createElement('div'),
            name = document.createElement('span'),
            bar = document.createElement('i'),
            num = document.createElement('b');
          name.textContent = label;
          bar.style.setProperty('--w', `${(100 * v) / max}%`);
          num.textContent = `${v.toLocaleString('en-US')}${unit ? (/^(%|percent)$/.test(unit) ? '%' : ` ${unit}`) : ''}`;
          row.append(name, bar, num);
          return row;
        }),
      );
    },
    // a picture from the record's own media, shown with a beat
    image: m => {
      const img = $('#seq-img');
      img.hidden = true;
      if (!m?.file_url) return img.removeAttribute('src');
      img.onload = () => (img.hidden = false);
      img.alt = m.title || '';
      img.title = [m.title, m.credit, m.license].filter(Boolean).join(' · ');
      img.src = thumbOf(m.file_url, 330);
    },
    onEnd: () => {
      afterSequence();
      onDone?.();
    },
  });
}
function setSeqPauseButton() {
  $('#seq-pause').setAttribute('aria-label', state.seqPaused ? 'Resume sequence' : 'Pause sequence');
  $('#seq-pause').innerHTML = state.seqPaused
    ? PLAY.replace('12" height="12"', '11" height="11"')
    : PAUSE.replace('12" height="12"', '11" height="11"');
}
// ---------- the story player: one bar above the strip for a record's sequence and for a tour (Saved plays as a
// tour). While a sequence plays, ‹ › step its beats and the drawer steps aside; in a tour, ‹ › step its stops and
// the drawer shows the stop. Pause and ✕ work the same in both.
let readAt = 0; // how far down the record was read when its sequence began
const seqOn = () => !!window.Sequence?.playing && !state.film;
$('#seq-pause').onclick = () => {
  if (seqOn()) {
    state.seqPaused = !state.seqPaused;
    window.Sequence.setPaused(state.seqPaused);
    setSeqPauseButton();
  } else if (state.tour) tourPlaying() ? stopPlaying() : playTour();
};
// the sequence has ended or been stopped: the drawer comes back, and a tour's bar takes the player's place
function afterSequence() {
  state.seqPaused = false;
  setSeqPauseButton();
  show($('#seqbar'), false);
  show($('#panel'), true);
  $('#d-body').scrollTop = readAt; // a hidden drawer forgets how far it was read
  document.body.classList.remove('story-on');
  render();
  tourBar();
  reframe(); // the story moved the globe: back to the entry's place
}
// stop a record's sequence where it stands: from its bar, or when another record is opened (panel.js)
export function stopSequence() {
  window.Sequence.stop();
  afterSequence();
}
$('#seq-stop').onclick = () => (seqOn() ? stopSequence() : state.tour ? leaveTour() : null);
// skip back and forth: the buttons, the arrow keys, or a click on one of the dots
const playerStep = d => (seqOn() ? window.Sequence.step(d) : state.tour ? tourStep(d) : null);
$('#seq-prev').onclick = () => playerStep(-1);
$('#seq-next').onclick = () => playerStep(1);
$('#seq-dots').onclick = e => {
  const dots = [...$('#seq-dots').children],
    i = dots.indexOf(e.target);
  if (i < 0) return;
  if (seqOn()) window.Sequence.goTo(i);
  else if (state.tour) tourStep(i - state.tour.i);
};
addEventListener('keydown', e => {
  if ($('#seqbar').hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    playerStep(e.key === 'ArrowLeft' ? -1 : 1);
  }
});
// on a phone the drawer sits above the player, so both can be read
new ResizeObserver(() =>
  document.documentElement.style.setProperty('--story-h', $('#seqbar').hidden ? '0px' : `${Math.round($('#seqbar').getBoundingClientRect().height + 14)}px`),
).observe($('#seqbar'));

state.arcs = [];
// ---------- a crowded spot: a tap comes closer until its entries stand apart; where they share one place, it lists them
function openCluster(c) {
  const spread = Math.max(...c.cluster.map(p => kmBetween(c.lat, c.lon, placed(p).lat, placed(p).lon)));
  if (spread < 12 || state.alt < 0.12) return openPlace(c.lat, c.lon, Math.max(25, Math.ceil(spread + 5)));
  flyTo(c.lat, c.lon, Math.max(0.08, Math.min(state.alt * 0.45, spread / 1200)), 900);
}
// ---------- one place through time: right-click (or long-press on a touch screen) a spot on the globe. The circle
// searched is drawn on the globe while the list shows it; it is wider from afar.
const hereRadius = alt => Math.round(Math.min(600, Math.max(25, alt * 300)));
export function drawHere(place) {
  if (here === place) return;
  here = place;
  render();
}
// the point on the globe under a screen position (x, y in CSS pixels from the canvas's corner), or null off the globe
const _ray = new THREE.Raycaster(),
  _sphere = new THREE.Sphere(new THREE.Vector3(), GLOBE_R),
  _hit = new THREE.Vector3();
export function globeAt(x, y) {
  const el = globe.renderer().domElement;
  _ray.setFromCamera({ x: (x / el.clientWidth) * 2 - 1, y: -(y / el.clientHeight) * 2 + 1 }, globe.camera());
  if (!_ray.ray.intersectSphere(_sphere, _hit)) return null;
  const g = globe.toGeoCoords(_hit);
  return { lat: g.lat, lon: g.lng };
}
const globeEl = $('#globe');
globeEl.addEventListener('contextmenu', e => {
  e.preventDefault();
  const r = globe.renderer().domElement.getBoundingClientRect(),
    g = globeAt(e.clientX - r.left, e.clientY - r.top);
  if (g) openPlace(g.lat, g.lon, hereRadius(state.alt));
});
// long-press: a finger held still for half a second (a second finger, a drag or lifting it first cancels). The finger
// lifting after it is not also a tap on the pin beneath it.
let press = null,
  swallow = false; // a long-press fired: the click its lifting finger makes is not a tap on the pin beneath
function pressQuiet() {
  const was = swallow;
  swallow = false;
  return was;
}
globeEl.addEventListener(
  'touchstart',
  e => {
    clearTimeout(press?.timer);
    press = null;
    swallow = false;
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    press = {
      x: t.clientX,
      y: t.clientY,
      timer: setTimeout(() => {
        const r = globe.renderer().domElement.getBoundingClientRect(),
          g = globeAt(press.x - r.left, press.y - r.top);
        press = null;
        if (g) {
          swallow = true;
          navigator.vibrate?.(10);
          openPlace(g.lat, g.lon, hereRadius(state.alt));
        }
      }, 550),
    };
  },
  { passive: true },
);
globeEl.addEventListener(
  'touchmove',
  e => {
    const t = e.touches[0];
    if (press && (e.touches.length !== 1 || Math.hypot(t.clientX - press.x, t.clientY - press.y) > 10)) {
      clearTimeout(press.timer);
      press = null;
    }
  },
  { passive: true },
);
for (const ev of ['touchend', 'touchcancel'])
  globeEl.addEventListener(ev, e => {
    clearTimeout(press?.timer);
    press = null;
    if (swallow && e.cancelable) e.preventDefault(); // nor the browser's click, on whatever list opened under the finger
  });
// On a phone, a tap on the globe (not a drag) lowers the drawer to its peek line, so the globe is free to explore
// (a tap on a pin opens its record instead, which the card on top changing tells)
let tapFrom = null;
$('#globe').addEventListener('pointerdown', e => {
  tapFrom = innerWidth <= 760 ? { x: e.clientX, y: e.clientY, card: top() } : null;
});
$('#globe').addEventListener('pointerup', e => {
  const t = tapFrom;
  tapFrom = null;
  if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 8)
    setTimeout(() => {
      if (top() === t.card && sheetStep > 0) setSheet(0);
    }, 150);
});
// ---------- live data
let lastSig = '';
async function refresh() {
  try {
    const d = window.AtlasPins.unpack(await (await fetch('api/pins.json', { cache: LIVE ? 'no-store' : 'default' })).json());
    const sig = d.pins.map(p => p.id + p.updated).join('|');
    if (sig === lastSig) return;
    if (lastSig) recordCache.clear(); // something changed on the live server
    lastSig = sig;
    state.pins = d.pins.map(window.AtlasPins.expand);
    drawTopics();
    buildLegend();
    render();
    listNow();
    if (teasers || teasersWanted) applyTeasers();
  } catch (e) {
    // a failed check for new records changes nothing while the records already loaded are on screen: stay quiet and try again next time
    if (state.pins.length) console.warn('atlas data refresh failed', e);
    else
      flash(
        `The atlas data could not be loaded (${e.message}). ${LIVE ? 'Is the viewer server running?' : 'Check your connection and reload the page.'}`,
      );
  }
  $('#loading').classList.add('gone');
  setTimeout(() => show($('#loading'), false), 700); // don't rely on the fade finishing
}
// Tooltip teasers (api/teasers.json, 0.5 MB) load at the visitor's first move, tap or key press, so a first visit that
// only looks does not download them; until they arrive a tooltip or the instant panel shows no summary. Locally they
// are fetched again whenever the pins change.
let teasers = null,
  teasersSig = '',
  teasersWanted = false,
  teasersLoad = null;
function wantTeasers(e) {
  if (teasersWanted || (e.type === 'pointermove' && !e.movementX && !e.movementY)) return; // the browser's own synthetic moves don't count
  teasersWanted = true;
  dataReady.then(applyTeasers);
}
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(ev, wantTeasers, { passive: true });
async function applyTeasers() {
  if (!teasers || (LIVE && teasersSig !== lastSig)) {
    const sig = lastSig; // one request at a time, shared by every caller
    teasersLoad =
      teasersLoad ||
      fetch('api/teasers.json', { cache: LIVE ? 'no-store' : 'default' })
        .then(r => r.json())
        .finally(() => {
          teasersLoad = null;
        });
    try {
      teasers = await teasersLoad;
      teasersSig = sig;
    } catch (e) {
      console.warn('atlas teasers failed', e);
      return;
    }
  }
  for (const p of state.pins) if (teasers[p.id] != null) p.summary = teasers[p.id];
}
// ---------- the layers and filters, as a card in the drawer. Its controls are built once (buildLegend) and moved into
// the drawer while the card is open, then back to their hidden home, so their state and handlers stay.
const legendBody = $('#legend-body'),
  legendHome = $('#legend');
registerCard('layers', {
  label: () => 'Map layers',
  hash: () => [['v', 'layers']],
  fromHash: h => (h.get('v') === 'layers' ? { type: 'layers' } : null),
  render: (c, body) => {
    const box = document.createElement('div');
    box.className = 'd-layers';
    box.innerHTML = '<h2 class="d-title">Map layers and filters</h2>';
    box.append(legendBody);
    body.append(box);
    $('#layers-btn').setAttribute('aria-expanded', 'true');
  },
  leave: () => {
    legendHome.append(legendBody);
    $('#layers-btn').setAttribute('aria-expanded', 'false');
  },
});
const openLayers = () => (top()?.type === 'layers' ? back() : openCard({ type: 'layers' }));
$('#layers-btn').onclick = openLayers;
window.atlas = { openRecord, goTo, state, globe, startTour, startFilm, tourPlaying, openPlace, startGame, openCard, back, goToAge, render }; // handy for debugging from the console
// ---------- keyboard shortcuts: the keys that work anywhere on the page, listed in the "?" card.
// Escape closes things in their own handlers; the film and a record's sequence take Space and the arrows for
// themselves while they run. Nothing here fires while typing, or where focus is on a control the key already works.
const SHORTCUTS = [
  ['Space', 'Play or pause time'],
  ['← →', 'Step along the strip of time (hold Shift for bigger steps)'],
  ['[ ]', 'Go to the age before or after'],
  ['+ −', 'Zoom the globe in or out'],
  ['/', 'Search'],
  ['Esc', 'Go back one step'],
  ['?', 'Show these shortcuts'],
];
const keysCard = $('#keys');
export function openKeys() {
  keysCard.innerHTML = `<h2>Keyboard shortcuts<button aria-label="Close">×</button></h2><dl>${SHORTCUTS.map(
    ([k, d]) => `<dt>${k.split(' ').map(x => `<kbd>${esc(x)}</kbd>`).join(' ')}</dt><dd>${esc(d)}</dd>`,
  ).join('')}</dl>`;
  keysCard.querySelector('h2 button').onclick = () => keysCard.close();
  if (!keysCard.open) keysCard.showModal();
}
keysCard.addEventListener('click', e => e.target === keysCard && keysCard.close()); // a click on the backdrop
const typing = el => el?.closest?.('input, textarea, select, [contenteditable]');
const onControl = el => el?.closest?.('button, a[href], summary, [role="button"], [role="tab"], [role="slider"]');
const zoom = f => globe.pointOfView({ altitude: Math.min(6, Math.max(0.12, state.alt * f)) }, 300);
addEventListener('keydown', e => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  const el = document.activeElement,
    busy = state.film || !$('#seqbar').hidden; // they have keys of their own
  if (typing(el) || keysCard.open) return;
  const k = e.key;
  if (k === '?') {
    e.preventDefault();
    return openKeys();
  }
  if (busy) return;
  if (k === ' ') {
    if (onControl(el) || e.repeat) return;
    e.preventDefault();
    return $('#play').click();
  }
  if (k === 'ArrowLeft' || k === 'ArrowRight') {
    if (onControl(el)) return;
    e.preventDefault();
    return stepBy((k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 100 : 10));
  }
  const act = {
    '[': () => stepAge(-1),
    ']': () => stepAge(1),
    '+': () => zoom(1 / 1.5),
    '=': () => zoom(1 / 1.5),
    '-': () => zoom(1.5),
    '/': () => $('#q').focus(),
  }[k.length === 1 ? k.toLowerCase() : k];
  if (!act) return;
  e.preventDefault();
  act();
});
initCue();
restoreStack([]); // the list
render();
// Live refresh only against the local server, where records are being published; the static site's data changes
// only with a new deploy, so it is fetched once (and can be cached).
export const LIVE = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
export const dataReady = refresh();
if (LIVE) setInterval(refresh, 15000);
dataReady.then(() => {
  // a link to a place in the atlas opens there; without one, the list opens where the visitor left off
  if (location.hash.length > 1) return applyHash();
  resumeLast();
  setRestoring(false);
  stamp();
});
