// People on the globe at the date: a dot for every 250,000 where they lived (HYDE 3.3) and a ring for each city with an estimate
// (Chandler and Modelski, digitised by Reba and others). Both follow the strip as it moves or plays, so the world fills
// and empties between entries. Pins come first: both lie under them, and city names take only the space left over.
import { $, esc } from './dom.js';
import { state } from './state.js';
import { fmtYear } from './time.js';
import { GLOBE_R, globe } from './main.js';
import { MAP_H, MAP_W, cityAt, cityLimit, cityPx, crowdDim, crowdOf, crowdPx, fmtPeople, framesAt } from './people-data.js';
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

// ---------- the people, a dot for each quarter of a million. The dots of the two maps either side of the date are laid out
// together, and between those dates only a blend moves: a dot keeps its place, and shows once its cell holds enough people
const maps = new Map(); // year → the map's 720×360 grey levels once loaded, or null while it loads
function mapOf(year) {
  if (!maps.has(year)) {
    maps.set(year, null);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = MAP_W;
      c.height = MAP_H;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, MAP_W, MAP_H).data;
      maps.set(
        year,
        Uint8Array.from({ length: MAP_W * MAP_H }, (_, k) => px[k * 4]),
      );
      updatePeople();
    };
    img.onerror = () => maps.delete(year);
    img.src = `assets/population/${year}.png`;
  }
  return maps.get(year);
}
let crowd = null, // the dots
  laid = '', // the two years they are laid out for
  totals = [0, 0]; // how many show in each of those years
function buildCrowd() {
  crowd = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { f: { value: 0 }, size: { value: 3 }, dim: { value: 1 } },
      // need: how many dots' worth of people the cell must hold; held: how many it holds in each of the two years
      vertexShader: `uniform float f, size; attribute float need; attribute vec2 held; varying float vA;
        void main(){ float cam = length(cameraPosition), rim = dot(normalize(position), cameraPosition / cam) - ${GLOBE_R.toFixed(1)} / cam;
          vA = clamp((mix(held.x, held.y, f) - need) * 12.0, 0.0, 1.0) * smoothstep(0.0, 0.16, rim); // thinned toward the rim, where they would pile into a line
          gl_PointSize = size;
          gl_Position = vA > 0.0 ? projectionMatrix * modelViewMatrix * vec4(position, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: `uniform float dim; varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
          gl_FragColor = vec4(1.0, 0.96, 0.86, (1.0 - smoothstep(0.55, 1.0, d)) * 0.9 * vA * dim); }`,
    }),
  );
  crowd.renderOrder = 2.5; // over the borders, under the cities
  crowd.frustumCulled = false;
  crowd.visible = false;
  crowd.raycast = () => {};
  globe.scene().add(crowd);
}
function layCrowd(key, a, b) {
  if (key === laid) return;
  laid = key;
  const { lat, lon, need, held } = crowdOf(a, b),
    n = need.length,
    pos = new Float32Array(n * 3);
  totals = [0, 0];
  for (let i = 0; i < n; i++) {
    const c = globe.getCoords(lat[i], lon[i], 0.004);
    pos[i * 3] = c.x;
    pos[i * 3 + 1] = c.y;
    pos[i * 3 + 2] = c.z;
    if (held[i * 2] > need[i]) totals[0]++;
    if (held[i * 2 + 1] > need[i]) totals[1]++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('need', new THREE.BufferAttribute(need, 1));
  g.setAttribute('held', new THREE.BufferAttribute(held, 2));
  crowd.geometry.dispose();
  crowd.geometry = g;
}
// how many dots the whole world has at the date; 0 while none are drawn
export const crowdSize = () => (crowd?.visible ? Math.round(totals[0] + (totals[1] - totals[0]) * crowd.material.uniforms.f.value) : 0);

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
      // a white ring around a dark centre, so it reads on snow, sand and sea alike and is not taken for people or a pin
      fragmentShader: `uniform float dim; varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
          float inner = smoothstep(0.40, 0.52, d), ring = inner * (1.0 - smoothstep(0.70, 0.82, d));
          float a = max(max((1.0 - inner) * 0.9, ring), 0.45 * (1.0 - smoothstep(0.8, 1.0, d)));
          gl_FragColor = vec4(mix(vec3(0.04, 0.06, 0.10), vec3(1.0), ring), a * vA * dim); }`,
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
// the largest as rings, the last of them faint, so a city comes and goes softly as others outgrow it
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
  if (!crowd) buildCrowd();
  if (!f) crowd.visible = false;
  else if (a && b) {
    // until both have loaded, the dots already shown stay
    layCrowd(`${f.a} ${f.b}`, a, b);
    crowd.material.uniforms.f.value = f.f;
    crowd.visible = true;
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
  if (crowd?.visible) {
    const u = crowd.material.uniforms;
    const n = crowdSize(),
      radius = GLOBE_R / cam.position.length() / k;
    u.dim.value = dim * crowdDim(n, radius);
    u.size.value = crowdPx(n, radius) * globe.renderer().getPixelRatio();
  }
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
