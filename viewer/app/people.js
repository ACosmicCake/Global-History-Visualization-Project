// People on the globe at the date: a glow where they lived (HYDE 3.3) and a dot for each city with an estimate
// (Chandler and Modelski, digitised by Reba and others). Both follow the strip as it moves or plays, so the world fills
// and empties between entries. Pins come first: the dots lie under them, and city names take only the space left over.
import { $, esc } from './dom.js';
import { state } from './state.js';
import { fmtYear } from './time.js';
import { GLOBE_R, globe } from './main.js';
import { cityAt, cityLimit, cityPx, fmtPeople, framesAt } from './people-data.js';
import { labelTexture, pinBoxes } from './pins.js';
import { openPlace } from './list.js';
const { THREE } = window;

let data = null,
  loading = false;
function load() {
  if (data || loading) return;
  loading = true;
  fetch('paleo/people.json')
    .then(r => r.json())
    .then(d => {
      data = d;
      buildDots();
      updatePeople();
    })
    .catch(err => {
      loading = false;
      console.error('people', err);
    });
}

// ---------- the glow: two maps, one either side of the date, blended. Each is fetched when the date comes near it
const maps = new Map(); // year → texture once loaded, or null while it loads
function mapOf(year) {
  if (!maps.has(year)) {
    maps.set(year, null);
    new THREE.TextureLoader().load(
      `assets/population/${year}.png`,
      t => {
        t.wrapS = THREE.RepeatWrapping;
        t.minFilter = t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        maps.set(year, t);
        updatePeople();
      },
      undefined,
      () => maps.delete(year),
    );
  }
  return maps.get(year);
}
let glow = null;
function buildGlow() {
  glow = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_R * 1.001, 96, 64),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { a: { value: null }, b: { value: null }, f: { value: 0 }, dim: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // the maps hold the logarithm of people per km², from 0.1 (just above 0) to 10,000 (1)
      fragmentShader: `uniform sampler2D a, b; uniform float f, dim; varying vec2 vUv;
        void main(){ float v = mix(texture2D(a, vUv).r, texture2D(b, vUv).r, f);
          vec3 c = mix(vec3(0.80, 0.22, 0.10), vec3(1.0, 0.58, 0.18), smoothstep(0.25, 0.55, v));
          c = mix(c, vec3(1.0, 0.93, 0.68), smoothstep(0.55, 0.9, v));
          gl_FragColor = vec4(c, smoothstep(0.12, 0.88, v) * 0.7 * dim); }`,
    }),
  );
  glow.rotation.y = -Math.PI / 2; // the same turn globe.gl gives its own sphere
  glow.renderOrder = 0.4; // under the borders
  glow.visible = false;
  glow.raycast = () => {};
  globe.scene().add(glow);
}

export const glowOn = () => !!glow?.visible;

// ---------- the cities
let dots = null,
  spots = []; // where each city stands in the scene
function buildDots() {
  const n = data.cities.length,
    pos = new Float32Array(n * 3);
  spots = data.cities.map(([, lat, lon]) => {
    const c = globe.getCoords(lat, lon, 0.006);
    return new THREE.Vector3(c.x, c.y, c.z);
  });
  spots.forEach((v, i) => v.toArray(pos, i * 3));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); // pixels across, opacity
  dots = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { px: { value: 1 }, dim: { value: 1 } },
      vertexShader: `uniform float px; attribute vec2 look; varying float vA;
        void main(){ vA = look.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = (look.x + 3.0) * px;
          if (vA <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; } }`,
      // a pale disc with a dark rim, so it reads on snow, sand and sea alike, and is not taken for a pin
      fragmentShader: `uniform float dim; varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
          float core = 1.0 - smoothstep(0.62, 0.76, d);
          gl_FragColor = vec4(mix(vec3(0.10, 0.05, 0.03), vec3(1.0, 0.95, 0.84), core), mix(0.55 * (1.0 - smoothstep(0.8, 1.0, d)), 0.86, core) * vA * dim); }`,
    }),
  );
  dots.renderOrder = 3;
  dots.frustumCulled = false;
  dots.visible = false;
  dots.raycast = () => {};
  globe.scene().add(dots);
}
let now = []; // the cities at the date, largest first: { i, name, lat, lon, n, a }, a being how firmly it shows
let shown = 0; // how many of them are drawn at this height
export const citiesNow = () => now;
let sized = null;
function sizeDots(y) {
  if (y === sized) return;
  sized = y;
  now = [];
  data.cities.forEach(([name, lat, lon, est], i) => {
    const c = cityAt(est, y);
    if (c) now.push({ i, name, lat, lon, ...c });
  });
  now.sort((a, b) => b.n - a.n);
  shown = 0;
}
// the largest as dots, the last of them faint, so a city comes and goes softly as others outgrow it
function drawDots() {
  const limit = cityLimit(state.alt, innerWidth <= 760),
    old = shown;
  if (old && Math.abs(limit / old - 1) < 0.04) return;
  shown = limit;
  const look = dots.geometry.attributes.look;
  look.array.fill(0);
  now.slice(0, limit).forEach((c, rank) => look.setXY(c.i, cityPx(c.n), c.a * Math.min(1, (limit - rank) / (limit * 0.25))));
  look.needsUpdate = true;
}

// called whenever the date or a layer changes
export function updatePeople() {
  const y = state.t,
    on = !state.film && y >= -10000 && y < 1e5;
  if (on && (state.people || state.cities)) load();
  const f = on && state.people && data ? framesAt(data.maps, y) : null,
    a = f && mapOf(f.a),
    b = f && mapOf(f.b);
  if (!glow) buildGlow();
  if (!f) glow.visible = false;
  else if (a && b) {
    // until both have loaded, the maps already shown stay
    const u = glow.material.uniforms;
    u.a.value = a;
    u.b.value = b;
    u.f.value = f.f;
    glow.visible = true;
  }
  if (!dots) return;
  dots.visible = !!on && state.cities;
  if (dots.visible) sizeDots(y);
  else {
    now = [];
    sized = null;
  }
}

// ---------- per frame: name the largest cities in the space the pins and their names left free
const names = new Map(), // city → its name's sprite
  _v = new THREE.Vector3();
const group = new THREE.Group();
function nameOf(c) {
  if (!names.has(c.i)) {
    const t = labelTexture(c.name),
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
    s.userData = { w: t.w * 0.9, h: t.h * 0.9 };
    s.position.copy(spots[c.i]);
    s.renderOrder = 7;
    s.visible = false; // until it is given its size: unsized, it would fill the screen
    s.raycast = () => {};
    names.set(c.i, s);
    group.add(s);
  }
  return names.get(c.i);
}
export let onScreen = []; // the dots in front of the camera, for the pointer: [city, x, y, radius]
export function placeCities(taken, badges, k, W, H, cam) {
  if (!group.parent) globe.scene().add(group);
  for (const s of group.children) s.visible = false;
  onScreen = [];
  const telling = !!window.Sequence?.playing, // a story's own marks come first
    dim = telling ? 0.35 : 1;
  if (glow) glow.material.uniforms.dim.value = dim;
  if (!dots?.visible) return;
  drawDots();
  dots.material.uniforms.px.value = globe.renderer().getPixelRatio();
  dots.material.uniforms.dim.value = dim;
  const cd = cam.position.length(),
    horizon = GLOBE_R / cd;
  let left = telling ? 0 : W <= 760 ? 5 : 12;
  for (const c of now.slice(0, shown)) {
    _v.copy(spots[c.i]);
    const facing = _v.dot(cam.position) / (_v.length() * cd);
    if (facing < horizon + 0.03) continue;
    _v.project(cam);
    if (Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1) continue;
    const x = ((_v.x + 1) * W) / 2,
      y = ((1 - _v.y) * H) / 2,
      r = cityPx(c.n) / 2;
    onScreen.push([c, x, y, r]);
    if (left <= 0 || c.a < 0.5 || facing < horizon + 0.1) continue;
    const s = nameOf(c),
      { w, h } = s.userData,
      box = [x + r + 1, y - h / 2, x + r + 1 + w, y + h / 2];
    const over = ([a0, b0, a1, b1]) => box[0] < a1 && box[2] > a0 && box[1] < b1 && box[3] > b0;
    if (taken.some(over) || badges.some(over)) continue;
    taken.push(box);
    left--;
    s.visible = true;
    s.material.opacity = 0.85 * c.a;
    s.scale.set(w * k, h * k, 1);
    s.center.set(-(r + 1) / w, 0.5);
  }
}

// ---------- a dot under the pointer says its city and how many lived there; a click lists what happened there
const box = $('#globe'),
  tip = $('#city-tip');
const cityUnder = e => {
  const r = globe.renderer().domElement.getBoundingClientRect(),
    x = e.clientX - r.left,
    y = e.clientY - r.top,
    // a pin is in front of a city. (The globe's own idea of what is hovered goes stale once a finger lifts.)
    pinned = pinBoxes.some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d),
    reach = e.pointerType === 'touch' ? 14 : 5;
  if (pinned) return null;
  let best = null,
    near = Infinity;
  for (const [c, cx, cy, cr] of onScreen) {
    const d = Math.hypot(cx - x, cy - y) - cr;
    if (d < reach && d < near) [best, near] = [c, d];
  }
  return best;
};
box.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  const c = e.buttons ? null : cityUnder(e);
  tip.hidden = !c;
  if (!c) return;
  tip.innerHTML = `<b>${esc(c.name)}</b><span>${esc(cityLine(c))}</span>`;
  tip.style.transform = `translate(${Math.min(e.clientX + 14, innerWidth - 220)}px, ${e.clientY + 14}px)`;
});
box.addEventListener('pointerleave', () => (tip.hidden = true));
let down = null;
box.addEventListener('pointerdown', e => (down = e.button ? null : { x: e.clientX, y: e.clientY, at: e.timeStamp }));
box.addEventListener('pointerup', e => {
  const d = down;
  down = null;
  if (!d || state.game || window.Sequence?.playing || e.timeStamp - d.at > 500 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
  const c = cityUnder(e);
  if (!c) return;
  tip.hidden = true;
  openCity(c);
});
export const cityLine = c => `About ${fmtPeople(c.n)} people, ${fmtYear(state.t)}`;
export const openCity = c => openPlace(c.lat, c.lon, 50, c.name);

// what the list says of the city a place is named for, at the date
export function cityNote({ name, lat, lon }) {
  const c = name && now.find(c => c.name === name && c.lat === lat && c.lon === lon);
  return c ? cityLine(c) : '';
}
