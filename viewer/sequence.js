// Sequence player (spec 6.2): plays a record's declarative `animation` beats on the globe. The engine supplies
// camera, pacing and transitions; each beat contributes one action and a caption. Records without beats (outlines)
// get a generated `point` template. Exposes window.Sequence = { play(record, ctx), stop(), setPaused(p),
// step(±1), goTo(i), playing, beat }; step and goTo let the viewer skip back and forth between beats.
(function () {
  const { THREE } = window;
  const R = 100;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let run = 0, active = null, layer = null, paused = false;
  let skip = false, seekTo = null, cur = 0, beatCount = 0; // skipping back and forth between beats

  // ---------- beat parsing: "pulse { radius_m: 1600, intensity: 1.0 }" -> { name: 'pulse', params: {...} }
  function parseAction(s) {
    const m = String(s || '').match(/^\s*([\w.]+)\s*(\{([\s\S]*)\})?/);
    const params = {};
    const word = x => x.trim().replace(/^["']|["']$/g, ''), value = x => (word(x) !== '' && Number.isFinite(+word(x)) ? +word(x) : word(x));
    // split at commas outside [lists] and "quotes"; a quote mark opens one only at the start of a word (Chang'an doesn't)
    const split = str => {
      const out = ['']; let depth = 0, q = '';
      for (let i = 0; i < str.length; i++) {
        const c = str[i], cur = out[out.length - 1];
        if (q) { if (c === q && /^\s*([,\]}]|$)/.test(str.slice(i + 1))) q = ''; }
        else if ((c === '"' || c === "'") && /(^|[:\[,])\s*$/.test(cur)) q = c;
        else if (c === '[') depth++; else if (c === ']') depth--;
        else if (c === ',' && !depth) { out.push(''); continue; }
        out[out.length - 1] += c;
      }
      return out;
    };
    if (m && m[3]) for (const part of split(m[3])) {
      const kv = part.split(':'); if (kv.length < 2) continue;
      const k = kv.shift().trim(), raw = kv.join(':').trim();
      params[k] = /^\[[\s\S]*\]$/.test(raw) ? split(raw.slice(1, -1)).map(value) : value(raw);
    }
    return { name: (m && m[1] || 'caption').toLowerCase(), params };
  }
  // dates inside a span ("1945-08-06T08:15:17+09:00 / +0s", "-66043000 / +0s", "1492-10-12") -> astronomical year
  // also written dates: "21 September 325 BC", "October 1805", "c. 1350 CE", "AD 79"
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const AGO = /(\d+(?:\.\d+)?)\s*(ga|ma|ka|kyr|(?:cal\.?\s*)?(?:radiocarbon\s+)?(?:yr\s*|years\s*)?bp|(?:thousand|million|billion)?\s*years\s+ago)\b/;
  const norm = t => t.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1');     // "12,900" -> "12900"
  function spanYear(span) {
    const whole = String(span || ''), s = whole.split('/')[0].trim();
    const iso = s.match(/^(-?\d+)(?:-(\d{2}))?(?:-(\d{2}))?(?:T|\s*$)/);
    if (iso) {
      const y = +iso[1], mo = iso[2] ? +iso[2] - 1 : 0, d = iso[3] ? +iso[3] - 1 : 0;
      return Math.abs(y) > 99999 ? y : y + (mo * 30.44 + d) / 365.25;
    }
    const low = norm(s), all = norm(whole);
    // "12,900 cal BP / 11,700 cal BP", or "c. 24,000 / 16,000 cal BP" with the unit written once at the end
    const unitOnce = !low.match(AGO) && all.match(AGO) && low.match(/(\d+(?:\.\d+)?)/);
    const ago = low.match(AGO) || (unitOnce ? [null, unitOnce[1], all.match(AGO)[2]] : null);
    if (ago) {
      const n = +ago[1], u = ago[2];
      const mult = /^ga|billion/.test(u) ? 1e9 : /^ma|million/.test(u) ? 1e6 : /^ka|kyr|thousand/.test(u) ? 1e3 : 1;
      if (/bp/.test(u)) return 1950 - n;                                 // BP counts back from 1950
      return n * mult < 1e5 ? 2000 - n * mult : -n * mult;               // "4,000 years ago" is about 2000 BCE
    }
    const cen = low.match(/(\d{1,2})(?:st|nd|rd|th)\s+century\s*(bce|b\.?c\.?)?/);
    if (cen) return cen[2] ? 1 - (+cen[1] * 100 - 50) : +cen[1] * 100 - 50; // middle of the century
    const bc = low.match(/(\d{1,7})\s*(bce|b\.?\s?c\.?)(?![a-z])/);
    const ad = low.match(/\b(?:ad|a\.d\.)\s*(\d{1,4})\b|\b(\d{1,4})(?:\s*[-–]\s*\d{1,4})?\s*(?:ce|a\.?d\.?)(?![a-z])|\b(\d{3,4})\b/);
    let y = bc ? 1 - +bc[1] : ad ? +(ad[1] || ad[2] || ad[3]) : null;
    const mi = MONTHS.findIndex(m => new RegExp(`\\b${m}[a-z]*\\b`).test(low));
    if (mi >= 0 && !bc && !(ad && (ad[1] || ad[2] || ad[3]))) {
      // a day and month with no year in this part ("21 April / 12 August 1949"): take the year from the whole span;
      // failing that, the last number is the year ("24 August 79")
      const yr = all.match(/\b(\d{3,4})\b(?!.*\b\d{3,4}\b)/), nums = low.match(/\d+/g);
      y = yr ? +yr[1] : nums ? +nums[nums.length - 1] : null;
    }
    if (y == null) return null;
    if (mi >= 0) {
      const day = low.match(/\b([0-3]?\d)(?:st|nd|rd|th)?\b(?=\s+[a-z]+\s)/) || low.match(/\b[a-z]+\s+([0-3]?\d)\b/);
      const d = day && +day[1] >= 1 && +day[1] <= 31 ? +day[1] - 1 : 0;
      y += (mi * 30.44 + d) / 365.25;
    }
    return y;
  }

  // ---------- scene helpers
  function anchor(ctx, lat, lng, alt = 0.004) { const c = ctx.globe.getCoords(lat, lng, alt); return new THREE.Vector3(c.x, c.y, c.z); }
  function surfaceRing(ctx, lat, lng, radiusKm, color, filled, into = layer) {
    const rad = Math.max(0.4, radiusKm / 63.71);     // km -> globe units (R = 100 = 6371 km)
    const geo = filled ? new THREE.CircleGeometry(rad, 64) : new THREE.RingGeometry(rad * 0.86, rad, 96);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: filled ? 0.28 : 0.9, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(anchor(ctx, lat, lng, 0.006)); mesh.lookAt(0, 0, 0); mesh.renderOrder = 5;
    into.add(mesh); return mesh;
  }
  function greatCircle(ctx, pts, alt = 0.01) {     // interpolated points along consecutive waypoints
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = anchor(ctx, pts[i].lat, pts[i].lon, 0).normalize(), b = anchor(ctx, pts[i + 1].lat, pts[i + 1].lon, 0).normalize();
      const n = Math.max(8, Math.ceil(a.angleTo(b) * 60));
      for (let k = 0; k <= n; k++) { const v = new THREE.Vector3().copy(a).lerp(b, k / n).normalize(); out.push(v.multiplyScalar(R * (1 + alt + 0.02 * Math.sin(Math.PI * k / n) * a.angleTo(b)))); }
    }
    return out;
  }
  // A soft round glow, shared by every route's head.
  let glowTex = null;
  function glowTexture() {
    if (glowTex) return glowTex;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,0.65)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    return (glowTex = new THREE.CanvasTexture(c));
  }
  // The route as a smooth curve: great-circle hops between waypoints, rounded through a centripetal Catmull-Rom
  // spline and resampled at even spacing, so the line has no kinks and draws at a steady pace. It is a thin tube
  // with a wider additive glow, a faint preview of the whole route ahead, and a glowing head at the drawn tip.
  // trace.count is the number of steps; trace.at(n) is the point n steps along; trace.drawn / trace.draw(n) reveal it.
  function traceLine(ctx, pts, color) {
    // thin the great-circle points to about one per degree, then round each turn with three passes of Chaikin
    // corner cutting (ends kept), so a change of heading at a waypoint becomes a gentle bend, not a kink
    const dense = greatCircle(ctx, pts);
    let raw = [dense[0]];                              // 1.7 globe units is about one degree of arc
    for (let i = 1; i < dense.length - 1; i++) if (dense[i].distanceTo(raw[raw.length - 1]) >= 1.7) raw.push(dense[i]);
    raw.push(dense[dense.length - 1]);
    if (raw.length < 3) raw = dense;                   // a very short route: nothing to thin
    for (let pass = 0; pass < 3; pass++) {
      const out = [raw[0]];
      for (let i = 0; i < raw.length - 1; i++) out.push(raw[i].clone().lerp(raw[i + 1], 0.25), raw[i].clone().lerp(raw[i + 1], 0.75));
      out.push(raw[raw.length - 1]); raw = out;
    }
    const curve = new THREE.CatmullRomCurve3(raw, false, 'centripetal');
    const steps = Math.max(64, Math.min(1600, Math.round(curve.getLength() * 3)));
    const verts = curve.getSpacedPoints(steps), smooth = new THREE.CatmullRomCurve3(verts, false, 'centripetal');
    const radial = 6, perStep = radial * 6;           // index count TubeGeometry uses per tubular segment
    const tube = (r, opacity, additive) => {
      const geo = new THREE.TubeGeometry(smooth, steps, r, radial, false);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
      mesh.renderOrder = 6; layer.add(mesh); return mesh;
    };
    const ghost = tube(0.07, 0.16, false);          // the whole route, faint, so the viewer sees where it goes
    const glow = tube(0.42, 0.22, true), core = tube(0.11, 0.98, false);
    const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    head.renderOrder = 7; head.visible = false; layer.add(head);
    let drawn = 0, pulse = 0;
    const draw = n => {
      drawn = Math.max(0, Math.min(steps, n));
      for (const m of [glow, core]) m.geometry.setDrawRange(0, Math.round(drawn) * perStep);
      head.visible = drawn > 0 && drawn < steps;
      if (head.visible) {
        const i = Math.floor(drawn);
        head.position.copy(verts[i]).lerp(verts[Math.min(steps, i + 1)], drawn - i);
        pulse += 0.12; head.scale.setScalar(2.4 + 0.5 * Math.sin(pulse));
      }
    };
    draw(0);
    // the step nearest a place, searching only ahead of `from`, so a route that returns home ends at its end
    const stepOf = (lat, lng, from = 0) => {
      const p = anchor(ctx, lat, lng, 0).normalize();
      let best = steps, bd = Infinity;
      for (let i = Math.ceil(from); i <= steps; i++) { const d = verts[i].clone().normalize().distanceToSquared(p); if (d < bd) { bd = d; best = i; } }
      return best;
    };
    // the step at waypoint i, by its share of the route's length: the steps are evenly spaced, and a route that passes
    // near one place twice (out from Plymouth, home to Falmouth) can't confuse it
    const dirs = pts.map(w => anchor(ctx, w.lat, w.lon, 0).normalize()), run = [0];
    for (let i = 1; i < dirs.length; i++) run.push(run[i - 1] + dirs[i - 1].angleTo(dirs[i]));
    // route-shape points (via) bend the line over open water but are not stops, so stop i is the i-th point that is not one
    const stopAt = []; pts.forEach((w, k) => { if (!w.via) stopAt.push(k); });
    const stopStep = i => Math.round(steps * run[stopAt[Math.min(i, stopAt.length - 1)] ?? 0] / (run[run.length - 1] || 1));
    return { count: steps, verts, at: n => verts[Math.max(0, Math.min(steps, n))], get drawn() { return drawn; }, draw, stepOf, stopStep, ghost };
  }
  // time counts only while playing, so a pause doesn't eat into the beat; a skip finishes the beat at once
  const tween = (ms, fn) => new Promise(res => {
    const id = run; let last = performance.now(), elapsed = 0;
    (function step(now) {
      if (id !== run) return res(false);
      if (skip) { fn(1); return res(true); }
      if (!paused) elapsed += now - last;
      last = now;
      if (paused) { requestAnimationFrame(step); return; }
      const k = Math.min(1, elapsed / ms); fn(k);
      k < 1 ? requestAnimationFrame(step) : res(true);
    })(last);
  });
  const wait = ms => tween(ms, () => {});
  const flightTime = (ctx, lat, lng) => { const p = ctx.globe.pointOfView(); return clamp(700 + anchor(ctx, p.lat, p.lng, 0).normalize().angleTo(anchor(ctx, lat, lng, 0).normalize()) * 800, 800, 2200); };
  let filmOn = false;   // while the film plays the camera is the film's: scenes draw, but don't fly
  // the globe runs a new flight beside one still in the air and the one that lands last wins, so a new flight (after a
  // quick skip) always lands after the one before it
  let landing = 0;
  const fly = (ctx, lat, lng, altitude, ms) => {
    if (filmOn) return;
    const now = performance.now(), t = reduced ? 0 : Math.max(ms ?? flightTime(ctx, lat, lng), landing + 80 - now);
    landing = now + t; ctx.globe.pointOfView({ lat, lng, altitude }, t);
    // arrows drawn for a view from much higher up would cross this one as thick beams
    for (const g of marks) if (g.userData.alt > altitude * 2.2) g.visible = false;
  };
  // a counter keeps the decimals its record gives (13.8, not 14)
  const decimals = n => Math.min(3, (String(n).split('.')[1] || '').length);
  const fmt = (n, d = 0) => n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // Camera heights (globe radii above the surface). A route is framed by its own extent, so a march across one
  // province stays close and a voyage across an ocean pulls back only as far as it needs.
  function routeView(ctx, wp) {
    const dirs = wp.map(w => anchor(ctx, w.lat, w.lon, 0).normalize());
    const c = dirs.reduce((s, d) => s.add(d), new THREE.Vector3()).normalize();
    const span = Math.max(...dirs.map(d => d.angleTo(c)));                   // radians from the centre to the farthest stop
    const g = ctx.globe.toGeoCoords({ x: c.x * R, y: c.y * R, z: c.z * R });
    return { lat: g.lat, lng: g.lng, overview: clamp(span * 2.1, 0.3, 1.05), follow: clamp(span * 1.1, 0.22, 0.6) };
  }
  // the height to view a place from: close for a town, and high enough to take in the whole of a wide area
  const pointAlt = km => clamp(Math.max(Math.min(km / 450, 0.6), km / 1600), 0.18, 2.4);

  // Smooth follow: each frame the camera direction eases toward the target with a time constant, instead of
  // snapping to the newest vertex (which stutters), and the target itself is interpolated between vertices.
  // It starts gently and the height eases too, so taking over from a flight is never a jolt or a sudden zoom.
  function follower(ctx, altitude, tau = 220) {
    const cam0 = ctx.globe.camera().position.clone().normalize(), born = performance.now();
    let dir = cam0, last = born, alt = ctx.globe.pointOfView().altitude;
    return target => {
      const now = performance.now(), dt = Math.min(64, now - last); last = now;
      dir = dir.clone().lerp(target.clone().normalize(), (1 - Math.exp(-dt / tau)) * Math.min(1, (now - born) / 600)).normalize();
      alt += (altitude - alt) * (1 - Math.exp(-dt / 500));
      const g = ctx.globe.toGeoCoords({ x: dir.x * R, y: dir.y * R, z: dir.z * R });
      ctx.globe.pointOfView({ lat: g.lat, lng: g.lng, altitude: alt }, 0);
    };
  }
  // the clock runs to a date instead of jumping there, so continents glide and the display counts; each frame can do more
  const glideTime = (ctx, year, dur, onFrame) => {
    const from = ctx.getTime ? ctx.getTime() : year;
    return tween(dur, k => { ctx.setTime(from + (year - from) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2)); onFrame?.(); });
  };

  // ---------- prehistoric scenes: effects for moments with no reconstruction to draw. The place, and the size where the
  // record states one, come from the record; the motion is illustrative, and the viewer labels it as schematic.
  const glow = (color, size, opacity = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size); s.renderOrder = 8; return s;
  };
  const unit = (ctx, p) => anchor(ctx, p.lat, p.lng, 0).normalize();
  const tangents = dir => { const u = new THREE.Vector3(0, 1, 0).cross(dir); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize(); return [u, dir.clone().cross(u)]; };
  // ---------- keeping effects on the ground. An effect is drawn where its place stood when it began, but in deep time
  // that place rides a plate: the date can move on while it plays (the film, a glide, a scrub), and the plate model can
  // arrive after it was drawn. So each effect hangs in a group pinned to its present-day place, and every frame the
  // group is turned with that place's plate: its position, and its heading from a second point just north of it.
  let anchors = [], rideNow = p => p, toVec = null;
  const _m0 = new THREE.Matrix4(), _m1 = new THREE.Matrix4(), NUDGE = 0.5;   // degrees north for the heading
  function frameAt(raw) {
    const dn = raw.lat > 89 ? -NUDGE : NUDGE, p = rideNow(raw), q = rideNow({ lat: raw.lat + dn, lng: raw.lng });
    const up = toVec(p.lat, p.lng), n = toVec(q.lat, q.lng), along = n.clone().addScaledVector(up, -n.dot(up));
    // the second point rode another plate (near a boundary): keep just the position, not the heading
    const step = (Math.abs(dn) * Math.PI) / 180, ok = along.lengthSq() > 1e-12 && Math.abs(n.angleTo(up) - step) < 0.25 * step;
    return { up, along: ok ? along.normalize().multiplyScalar(Math.sign(dn)) : null };
  }
  function pinTo(raw) {
    const g = new THREE.Group(); layer?.add(g);
    if (toVec && raw && Number.isFinite(raw.lat) && Number.isFinite(raw.lng)) anchors.push({ g, raw, base: frameAt(raw) });
    return g;
  }
  function reanchor() {
    anchors = anchors.filter(a => a.g.parent);
    for (const a of anchors) {
      const b = a.base, now = frameAt(a.raw);
      if (b.along && now.along) {
        _m0.makeBasis(b.along.clone().cross(b.up), b.along, b.up); _m1.makeBasis(now.along.clone().cross(now.up), now.along, now.up);
        a.g.quaternion.setFromRotationMatrix(_m1.multiply(_m0.transpose()));
      } else a.g.quaternion.setFromUnitVectors(b.up, now.up);
    }
  }
  function startAnchoring(ctx, ride, id) {
    anchors = []; rideNow = ride; toVec = (lat, lng) => anchor(ctx, lat, lng, 0).normalize();
    (function tick() { if (id !== run) return; reanchor(); placeTags(ctx); requestAnimationFrame(tick); })();
  }
  const sceneGroup = o => pinTo(o?.raw);
  const ms = t => (reduced ? 1 : t);
  const flyThere = async (ctx, at, alt) => {
    if (filmOn) return;
    const d = flightTime(ctx, at.lat, at.lng);
    fly(ctx, at.lat, at.lng, alt, reduced ? 0 : d); await wait(ms(d));
  };
  // a patch of the sphere around a direction that follows the curve at any size; "hollow" keeps only the outer band,
  // "rough" frays the edge like a lava front
  function patch(dir, color, opacity, { hollow = 0, rough = 0 } = {}) {
    const seg = 96, rings = hollow ? 1 : 8, pos = new Float32Array((seg + 1) * (rings + 1) * 3), idx = [], [u, v] = tangents(dir);
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s; idx.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 6; m.frustumCulled = false;
    const fray = Array.from({ length: seg + 1 }, (_, s) => { const t = (s % seg) / seg * Math.PI * 2; return 1 + rough * (0.55 * Math.sin(t * 3 + dir.x * 9 + rough * 40) + 0.3 * Math.sin(t * 7 + dir.y * 7 + rough * 90) + 0.15 * Math.sin(t * 17 + dir.z * 5)); });
    m.setAngle = a => {
      let n = 0;
      for (let r = 0; r <= rings; r++) for (let s = 0; s <= seg; s++) {
        const th = a * fray[s] * (hollow ? (r ? 1 : hollow) : r / rings), t = (s / seg) * Math.PI * 2, c = Math.cos(th), k = Math.sin(th), x = Math.cos(t) * k, y = Math.sin(t) * k;
        pos[n++] = (dir.x * c + u.x * x + v.x * y) * R * 1.007; pos[n++] = (dir.y * c + u.y * x + v.y * y) * R * 1.007; pos[n++] = (dir.z * c + u.z * x + v.z * y) * R * 1.007;
      }
      geo.attributes.position.needsUpdate = true;
    };
    m.setAngle(0.0001);
    return m;
  }
  // particles leaving a point: a single throw, or with "loop" a steady stream
  function burst(dir, n, color, size, { spread, height, loop = false, drift = 0 }) {
    const pos = new Float32Array(n * 3), [u, v] = tangents(dir), seed = Array.from({ length: n }, () => [Math.random() * Math.PI * 2, Math.random(), Math.random()]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTexture(), color, size, transparent: true, opacity: 0.9, depthWrite: false, blending: loop ? THREE.NormalBlending : THREE.AdditiveBlending }));
    p.frustumCulled = false; p.renderOrder = 7;
    p.step = k => {
      seed.forEach(([th, a, b], i) => {
        const t = loop ? (k * 3 + b) % 1 : k, d = spread * a * (loop ? t : 1 - (1 - t) * (1 - t)), h = height * (loop ? t * (0.6 + a * 0.4) : 4 * t * (1 - t) * (0.4 + b * 0.6));
        const x = dir.x + (u.x * Math.cos(th) + v.x * Math.sin(th)) * d + u.x * drift * t, y = dir.y + (u.y * Math.cos(th) + v.y * Math.sin(th)) * d + u.y * drift * t, z = dir.z + (u.z * Math.cos(th) + v.z * Math.sin(th)) * d + u.z * drift * t;
        const f = (R * (1.01 + h)) / Math.hypot(x, y, z);
        pos[i * 3] = x * f; pos[i * 3 + 1] = y * f; pos[i * 3 + 2] = z * f;
      });
      geo.attributes.position.needsUpdate = true;
    };
    p.step(0);
    return p;
  }
  const shell = (color, level) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(R * 1.012, 48, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false }));
    m.renderOrder = 5; m.userData.level = level; return m;
  };
  // an area around a place, lying on the curve of the globe and growing to its size; one as big as the Earth is a veil of
  // light over the whole globe. Returns a function that draws it at a share of its size.
  function area(ctx, at, km, color, into) {
    into.userData.area = true;
    if (km >= 8000) { const v = shell(color, 0.16); v.material.blending = THREE.AdditiveBlending; into.add(v); return k => { v.material.opacity = 0.16 * k + 0.12 * Math.sin(Math.PI * k); }; }
    const dir = unit(ctx, at), fill = patch(dir, color, 0.26), edge = patch(dir, color, 0.8, { hollow: 0.975 }), full = Math.max(km / 6371, 0.004);
    into.add(fill, edge);
    return k => { const e = full * (0.2 + 0.8 * (1 - (1 - k) * (1 - k))); fill.setAngle(e); edge.setAngle(e); };
  }
  const FOLLOW = { india: [20, 78] };
  const SCENES = {
    // an asteroid comes in, a flash, shock rings and ejecta, and a crater left glowing. km: the crater, where the record says
    async impact(ctx, at, o) {
      const g = sceneGroup(o), dir = unit(ctx, at), km = o.km || 100, end = dir.clone().multiplyScalar(R), side = new THREE.Vector3(0.3, 1, 0.2).cross(dir).normalize();
      await flyThere(ctx, at, o.alt ?? clamp(km / 200, 0.4, 1));
      if (!o.alive()) return;
      const start = dir.clone().multiplyScalar(R * 1.9).add(side.multiplyScalar(R * 0.7)), head = glow('#fff3d6', 4), tail = Array.from({ length: 16 }, (_, i) => glow('#ffb45e', 3 - i * 0.14, 0.55 - i * 0.03));
      g.add(head, ...tail);
      await tween(ms(1000), k => { const f = k * k; head.position.lerpVectors(start, end, f); tail.forEach((t, i) => t.position.lerpVectors(start, end, Math.max(0, f - (i + 1) * 0.012))); });
      g.remove(head, ...tail);
      if (!o.alive()) return;
      const reach = Math.max(500, km * 10) / 6371, crater = patch(dir, '#ff7a2a', 0.9, { rough: 0.08 }), rings = [0, 1, 2].map(() => patch(dir, '#ffe0b0', 0.8, { hollow: 0.93 }));
      const flash = glow('#ffffff', 12); flash.position.copy(dir).multiplyScalar(R * 1.02);
      const ejecta = burst(dir, 260, '#ff8f3c', 1.6, { spread: Math.min(0.5, reach * 1.2), height: 0.16 });
      g.add(crater, ...rings, flash, ejecta); crater.setAngle(Math.max(40, km / 2) / 6371);
      await tween(ms(3000), k => {
        flash.scale.setScalar(12 + 70 * Math.min(1, k * 5)); flash.material.opacity = Math.max(0, 1 - k * 3.2);
        rings.forEach((r, i) => { const p = Math.max(0, Math.min(1, (k - i * 0.14) / 0.72)); r.setAngle(0.002 + reach * p); r.material.opacity = 0.8 * (1 - p); });
        ejecta.step(k); ejecta.material.opacity = 0.9 * (1 - k * k);
        crater.material.opacity = 0.9 - 0.55 * k;
      });
      g.remove(flash, ejecta, crater, ...rings);
    },
    // lava spreading over the land with ash rising downwind. km: the lava's reach, ash: an ash cloud's, where the record says
    async eruption(ctx, at, o) {
      const g = sceneGroup(o), dir = unit(ctx, at), km = o.km || 500, ash = o.ash || km * 0.8, angle = km / 6371, dur = Math.max(4200, o.ms - 1000);
      await flyThere(ctx, at, o.alt ?? clamp(Math.max(km, ash) / 500, 0.45, 1.3));
      if (!o.alive()) return;
      const lava = patch(dir, '#ff6a1f', 0.85, { rough: 0.22 }), core = patch(dir, '#ffd27a', 0.8, { rough: 0.3 }), cloud = patch(dir, '#8a8580', 0, { rough: 0.3 }), plume = burst(dir, 320, '#8f8780', 3.6, { spread: Math.min(0.5, ash / 6371), height: clamp(ash / 6000, 0.05, 0.14), loop: true, drift: 0.08 });
      const light = glow('#ff8a3a', 8, 0.7); light.position.copy(dir).multiplyScalar(R * 1.02);
      g.add(lava, core, cloud, plume, light);
      await tween(ms(dur), k => {
        const e = 1 - (1 - k) * (1 - k);
        lava.setAngle(0.002 + angle * e); core.setAngle(0.001 + angle * 0.55 * Math.min(1, k * 1.3));
        core.material.opacity = 0.8 * (1 - k * 0.8); lava.material.color.setHSL(0.05, 0.95, 0.55 - 0.3 * k);
        cloud.setAngle(0.002 + (ash / 6371) * e); cloud.material.opacity = 0.42 * Math.min(1, k * 2);
        plume.step(k); light.material.opacity = (0.55 + 0.15 * Math.sin(k * 40)) * (1 - k * 0.5); light.scale.setScalar(8 + Math.min(40, km / 25) * e);
      });
      g.remove(plume, light, core, lava, cloud);   // fixed to the sphere, so it can't stay while the plates move on
    },
    // the whole globe darkens and recovers: darkness after an impact, or a dying ocean
    async dim(ctx, at, o) {
      const g = sceneGroup(o), s = shell(o.color || '#06040a', o.level ?? 0.62), dir = unit(ctx, at), rings = [0, 1].map(() => patch(dir, o.color ? '#ffffff' : '#ff6a5a', 0.5, { hollow: 0.95 }));
      g.add(s, ...rings);
      fly(ctx, at.lat, at.lng, o.alt ?? 1.5, 900);
      await tween(ms(Math.max(4200, o.ms)), k => {
        s.material.opacity = s.userData.level * Math.pow(Math.sin(Math.PI * Math.min(1, k * 1.02)), 0.6);
        rings.forEach((r, i) => { const p = (k * 2 + i * 0.5) % 1; r.setAngle(0.01 + 0.9 * p); r.material.opacity = 0.5 * (1 - p) * (1 - k); });
      });
      g.remove(s, ...rings);
    },
    // waves running out from a point
    async wave(ctx, at, o) {
      const g = sceneGroup(o), dir = unit(ctx, at), km = o.km || 1000, reach = km / 6371, rings = [0, 1, 2, 3].map(() => patch(dir, '#9fdcf5', 0.8, { hollow: 0.965 }));
      g.add(...rings);
      fly(ctx, at.lat, at.lng, o.alt ?? clamp(km / 2000, 0.45, 1), 900);
      await tween(ms(Math.max(4200, o.ms)), k => rings.forEach((r, i) => { const p = Math.min(1, Math.max(0, k * 1.3 - i * 0.1)); r.setAngle(0.002 + reach * p); r.material.opacity = 0.85 * (1 - p); }));
      g.remove(...rings);
    },
    // many small impacts over one side of a young planet
    async bombard(ctx, at, o) {
      const g = sceneGroup(o), dir = unit(ctx, at), [u, v] = tangents(dir), n = 16, dur = Math.max(5200, o.ms - 1000);
      await flyThere(ctx, at, o.alt ?? 1.5);
      if (!o.alive()) return;
      const hits = Array.from({ length: n }, (_, i) => {
        const th = i * 2.4, d = 0.15 + 0.65 * Math.sqrt(i / n), p = dir.clone().add(u.clone().multiplyScalar(Math.cos(th) * d)).add(v.clone().multiplyScalar(Math.sin(th) * d)).normalize();
        const ring = patch(p, '#ffc48a', 0, { hollow: 0.9 }), scar = patch(p, '#ff7a2a', 0, { rough: 0.1 }), flash = glow('#ffffff', 10, 0); flash.position.copy(p).multiplyScalar(R * 1.02);
        g.add(ring, scar, flash); scar.setAngle(0.012 + 0.018 * (i % 3)); return { ring, scar, flash, at: i / n * 0.8 };
      });
      await tween(ms(dur), k => hits.forEach(h => {
        const q = (k - h.at) / 0.2; if (q < 0) return;
        const p = Math.min(1, q); h.flash.material.opacity = Math.max(0, 1 - p * 2.6); h.flash.scale.setScalar(6 + 16 * p);
        h.ring.setAngle(0.005 + 0.09 * p); h.ring.material.opacity = 0.8 * (1 - p); h.scar.material.opacity = 0.8 - 0.45 * Math.min(1, q / 3);
      }));
    },
    // a Mars-sized body strikes, and the debris gathers into the Moon
    async giant(ctx, at, o) {
      const g = sceneGroup(o), dir = unit(ctx, at), side = new THREE.Vector3(0.2, 1, 0.1).cross(dir).normalize(), dur = Math.max(4600, o.ms - 3200);
      await flyThere(ctx, at, 3.2);
      if (!o.alive()) return;
      const start = dir.clone().multiplyScalar(R * 3.4).add(side.clone().multiplyScalar(R * 2.6)), end = dir.clone().multiplyScalar(R * 1.3);
      const body = new THREE.Mesh(new THREE.SphereGeometry(R * 0.53, 32, 24), new THREE.MeshBasicMaterial({ color: '#5a4436' })), rim = glow('#ff9a4a', R * 1.5, 0.35);
      g.add(body, rim);
      await tween(ms(1900), k => { const f = k * k; body.position.lerpVectors(start, end, f); rim.position.copy(body.position); rim.material.opacity = 0.2 + 0.5 * f; });
      g.remove(body, rim);
      if (!o.alive()) return;
      const flash = glow('#ffffff', R * 3), n = 900, pos = new Float32Array(n * 3), geo = new THREE.BufferGeometry(), [u, v] = tangents(new THREE.Vector3(0.25, 0.95, 0.15).normalize());
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const debris = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTexture(), color: '#ffbf7a', size: 4.4, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })), seed = Array.from({ length: n }, () => [Math.random() * Math.PI * 2, 1.12 + Math.random() * 1.5]);
      const moon = glow('#fff0d8', 1, 0); debris.frustumCulled = false;
      flash.position.copy(dir).multiplyScalar(R * 1.1); g.add(flash, debris, moon);
      await tween(ms(dur), k => {
        flash.material.opacity = Math.max(0, 1 - k * 3.5); flash.scale.setScalar(R * (3 + 4 * k));
        const gather = Math.max(0, (k - 0.45) / 0.55), mt = 2.4 + k * 2.2, mx = Math.cos(mt) * R * 2.1, my = Math.sin(mt) * R * 2.1;
        seed.forEach(([th, r], i) => {
          const a = th + k * (3.4 / r), x = Math.cos(a) * r * R * Math.min(1, k * 5), y = Math.sin(a) * r * R * Math.min(1, k * 5), f = gather * gather;
          const px = x + (mx - x) * f, py = y + (my - y) * f;
          pos[i * 3] = u.x * px + v.x * py; pos[i * 3 + 1] = u.y * px + v.y * py; pos[i * 3 + 2] = u.z * px + v.z * py;
        });
        geo.attributes.position.needsUpdate = true;
        debris.material.opacity = 0.95 * (1 - gather * 0.75); moon.material.opacity = gather; moon.scale.setScalar(4 + 40 * gather);
        moon.position.set(u.x * mx + v.x * my, u.y * mx + v.y * my, u.z * mx + v.z * my);
      });
    },
    // time runs through a span while the continents glide; the camera stays with a place on the moving land
    async plates(ctx, at, o) {
      const alt = o.alt ?? 1.7, follow = reduced ? null : follower(ctx, alt, 420), tip = new THREE.Vector3();
      const track = () => { const p = o.ride({ lat: at.lat, lng: at.lng }); if (follow) follow(tip.copy(anchor(ctx, p.lat, p.lng, 0))); else fly(ctx, p.lat, p.lng, alt, 0); };
      await glideTime(ctx, -o.from_ma * 1e6, ms(1200), track);
      if (!o.alive()) return;
      await tween(ms(Math.max(4200, o.ms - 1200)), k => {
        ctx.setTime(-(o.from_ma + (o.to_ma - o.from_ma) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2)) * 1e6);
        track();
      });
    },
    // the clock moves to a date and the camera to a place
    async arrive(ctx, at, o) {
      fly(ctx, at.lat, at.lng, o.alt ?? 1.4, reduced ? 0 : 1400);
      if (o.year != null) await glideTime(ctx, o.year, ms(1400));
      if (!o.alive()) return;
      const d = dirPulse(ctx, at, o); await tween(ms(Math.max(4200, o.ms)), k => d(k));
    },
  };
  const dirPulse = (ctx, at, o) => { const g = sceneGroup(o), rings = [0, 1, 2].map(() => surfaceRing(ctx, at.lat, at.lng, 90, new THREE.Color('#d9b36a'), false, g)); return k => rings.forEach((m, j) => { const p = (k * 2 + j / 3) % 1; m.scale.setScalar(0.15 + p * 1.6); m.material.opacity = 0.9 * (1 - p); }); };

  // ---------- story verbs: what a map in a lecture would draw, from what the record states. They stay on the globe for the
  // rest of the sequence, so each beat adds to the picture.
  //   polity.show { names: [Roman Republic], as_of: -200, label: 'Rome' }   the dated border from the Cliopatria dataset (borders.js)
  //   sites.show { at: [lat, lon, lat, lon], labels: [A, B] }                places, one after another
  //   flow.arcs { from: [lat, lon], to: [lat, lon, lat, lon], labels: [A, B] } something spreading from one place to others
  //   flow.arcs { from: [lat, lon, lat, lon], to: [lat, lon], labels: [A] }   or gathering from several places to one
  //   route.draw { points: [lat, lon, lat, lon, lat, lon], labels: [A, B, C] } one journey, in order
  //   chart.bars { labels: [A, B], values: [3, 10], unit: million }          figures compared, beside the caption
  // Any of them takes alt (camera height in globe radii). keep: 0 first clears the borders already shown; borders also go once the story is 150 years away from them.
  const STORY = /^(polity\.show|sites\.show|flow\.arcs|route\.draw|chart\.bars)$/;
  const pairs = a => { const out = []; for (let i = 0; Array.isArray(a) && i + 1 < a.length; i += 2) if (Number.isFinite(a[i]) && Number.isFinite(a[i + 1])) out.push({ lat: a[i], lon: a[i + 1] }); return out; };
  const REALM_COLORS = ['#e8b84f', '#5fb3d4', '#d9705a', '#8fc27a', '#b48ad6', '#e39a5b'];
  let realms = [], realmMesh = null, tags = [], marks = [], beatNo = 0;
  // the borders are painted on one canvas round the globe, a little above the everyday border wash
  function realmLayer() {
    if (realmMesh?.parent) return realmMesh;
    const c = document.createElement('canvas'); c.width = matchMedia('(pointer: coarse)').matches ? 2048 : 4096; c.height = c.width / 2;
    const m = new THREE.Mesh(new THREE.SphereGeometry(R * 1.003, 96, 64), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.y = -Math.PI / 2; m.renderOrder = 4; m.userData.canvas = c;
    layer.add(m); return (realmMesh = m);
  }
  function paintRealms() {
    const m = realmLayer(), c = m.userData.canvas, g = c.getContext('2d'), W = c.width, H = c.height;
    g.clearRect(0, 0, W, H); g.lineJoin = 'round'; g.lineWidth = W / 1600;
    for (const r of realms) {
      g.beginPath();
      for (const ring of r.rings) { ring.forEach(([lon, lat], i) => { const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); }
      g.fillStyle = g.strokeStyle = r.color;
      g.globalAlpha = 0.36 * r.k; g.fill('evenodd'); g.globalAlpha = 0.95 * r.k; g.stroke();
    }
    g.globalAlpha = 1; m.material.map.needsUpdate = true;
  }
  // a name on the globe, hidden while its place is on the far side or its box would cover a newer name
  function tag(ctx, lat, lon, text, color = '#fff4d8') {
    if (!text || tags.some(t => t.text === String(text) && Math.abs(t.lat - lat) + Math.abs(t.lon - lon) < 1)) return;
    const c = document.createElement('canvas'), g = c.getContext('2d'), res = 3, font = `600 ${13 * res}px Spectral, Georgia, serif`;
    g.font = font; c.width = Math.ceil(g.measureText(text).width) + 12 * res; c.height = 20 * res;
    g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4 * res; g.strokeStyle = 'rgba(6,9,16,0.85)';
    g.strokeText(text, 6 * res, c.height / 2); g.fillStyle = color; g.fillText(text, 6 * res, c.height / 2);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
    s.renderOrder = 9; s.center.set(0.5, -0.35); s.visible = false; s.raycast = () => {};
    pinTo({ lat, lng: lon }).add(s); s.position.copy(anchor(ctx, lat, lon, 0.006));
    tags.push({ s, beat: beatNo, lat, lon, text: String(text), w: c.width / res, h: c.height / res });
  }
  const _tp = new THREE.Vector3();
  function placeTags(ctx) {
    if (!tags.length) return;
    const cam = ctx.globe.camera(), H = ctx.globe.height(), W = innerWidth, k = 2 * Math.tan(cam.fov * Math.PI / 360) / H, cd = cam.position.length(), taken = [];
    for (const t of [...tags].reverse()) {
      t.s.visible = false; if (!t.s.parent?.parent || t.beat < beatNo - 1) continue;   // names stay for the next beat, then make room
      t.s.getWorldPosition(_tp);
      if (_tp.dot(cam.position) / (_tp.length() * cd) < R / cd + 0.06) continue;
      _tp.project(cam);
      const x = (_tp.x + 1) * W / 2, y = (1 - _tp.y) * H / 2, b = [x - t.w / 2, y - t.h * 1.4, x + t.w / 2, y];
      if (taken.some(a => b[0] < a[2] && b[2] > a[0] && b[1] < a[3] && b[3] > a[1])) continue;
      taken.push(b); t.s.visible = true; t.s.scale.set(t.w * k, t.h * k, 1);
    }
  }
  function dot(ctx, p, color, into, size = 1) {
    const d = glow(color, 2.4 * size, 0.8), core = glow('#ffffff', 0.9 * size); d.position.copy(anchor(ctx, p.lat, p.lon, 0.008)); core.position.copy(d.position);
    into.add(d, core); return d;
  }
  // an arc or a leg: a thin tube lifted off the ground in proportion to its length, drawn from its start
  function leg(ctx, a, b, color, into, lift = 0.16, size = 1) {
    const p = anchor(ctx, a.lat, a.lon, 0).normalize(), q = anchor(ctx, b.lat, b.lon, 0).normalize(), w = p.angleTo(q), pts = [];
    for (let i = 0; i <= 48; i++) { const t = i / 48; pts.push((w < 1e-4 ? p.clone() : p.clone().multiplyScalar(Math.sin((1 - t) * w)).addScaledVector(q, Math.sin(t * w)).divideScalar(Math.sin(w))).normalize().multiplyScalar(R * (1.006 + lift * w * Math.sin(Math.PI * t)))); }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.16 * size, 6, false), m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false }));
    m.renderOrder = 7; m.draw = k => geo.setDrawRange(0, Math.round(64 * clamp(k, 0, 1)) * 36); m.draw(0); into.add(m); return m;
  }
  // the camera height and centre that fit a set of places
  function frameOf(ctx, pts, alt) {
    const dirs = pts.map(p => anchor(ctx, p.lat, p.lon, 0).normalize()), c = dirs.reduce((s, d) => s.add(d), new THREE.Vector3());
    if (c.lengthSq() < 1e-6) c.copy(dirs[0]); c.normalize();
    // how far the points reach east-west and north-south, seen from above the middle; the middle of that box is the target
    let wide = 0, tall = 0;
    const span = Math.max(...dirs.map(d => d.angleTo(c)));
    for (let pass = 0; pass < 2 && span < 1.2; pass++) {
      const east = new THREE.Vector3(0, 1, 0).cross(c); if (east.lengthSq() < 1e-6) break; east.normalize();
      const north = c.clone().cross(east), x = dirs.map(d => Math.atan2(d.dot(east), d.dot(c))), y = dirs.map(d => Math.atan2(d.dot(north), d.dot(c)));
      const x0 = Math.min(...x), x1 = Math.max(...x), y0 = Math.min(...y), y1 = Math.max(...y);
      wide = (x1 - x0) / 2; tall = (y1 - y0) / 2;
      if (!pass) c.addScaledVector(east, Math.tan((x0 + x1) / 2)).addScaledVector(north, Math.tan((y0 + y1) / 2)).normalize();
    }
    // high enough that all of it fits above the caption, and between the sides of a narrow screen
    const t = Math.tan(ctx.globe.camera().fov * Math.PI / 360), fit = span < 1.2 ? Math.max(tall / (t * 0.5), wide / (t * 0.8 * innerWidth / ctx.globe.height())) : 2.4;
    const narrow = clamp(0.75 * ctx.globe.height() / innerWidth, 1, 1.5), g = ctx.globe.toGeoCoords({ x: c.x * R, y: c.y * R, z: c.z * R });
    return { lat: g.lat, lng: g.lng, alt: alt == null ? clamp(fit, pts.length > 1 ? 0.14 : 0.3, 2.4) : clamp(alt * narrow, 0.1, 2.4) };
  }
  // borders shown for one time do not stay on the map once the story has moved far past it (or when a beat says keep: 0)
  const REALM_YEARS = 150;
  function dropOldRealms(name, params, year) {
    if (name === 'polity.show' || !realms.length) return;   // polity.show looks after its own
    const kept = params.keep === 0 ? [] : realms.filter(r => !Number.isFinite(year) || Math.abs(year - r.year) <= REALM_YEARS);
    if (kept.length !== realms.length) { realms = kept; paintRealms(); }
  }
  // the picture builds up, but the newest beat leads: older arrows and points fade back
  function recede() {
    for (const g of layer?.children || []) if (g.userData.area) for (const o of g.children) o.material.opacity *= 0.45;
    marks = marks.filter(m => m.parent);
    for (const g of marks) for (const o of g.children) { o.userData.full ??= o.material.opacity; o.material.opacity = o.userData.full * 0.3; }
  }
  // draw one story beat. done: draw it finished at once (stepping back and forth). Returns the time it still needs.
  async function story(ctx, id, name, params, year, home, dur, done) {
    const color = params.color || '#ffd98a', labels = params.labels || [], move = f => done || fly(ctx, f.lat, f.lng, f.alt);
    if (name === 'chart.bars') { ctx.chart?.(labels.map((l, i) => [String(l), (params.values || [])[i]]), params.unit); if (!done) { move(frameOf(ctx, [Number.isFinite(params.lat) && Number.isFinite(params.lon) ? { lat: params.lat, lon: params.lon } : { lat: home.lat, lon: home.lng }], params.alt ?? 1.1)); await wait(dur); } return; }
    // In deep time the points ride their plates to where they lay at that date. The land moves on before the next beat, so
    // nothing drawn here is kept for it.
    const deep = (year ?? 0) < -1e6, there = a => (deep && ctx.ride ? pairs(a).map(p => { const q = ctx.ride({ lat: p.lat, lng: p.lon }); return { lat: q.lat, lon: q.lng }; }) : pairs(a));
    if (deep) { if (done) return; for (const g of marks) g.visible = false; }
    if (name === 'polity.show') {
      const names = [].concat(params.names || []).map(String), got = await window.Borders?.shapesAt(names, params.as_of ?? Math.floor(year)) || [];
      if (id !== run) return;
      if (params.keep === 0) realms = [];
      const before = realms.filter(r => names.includes(r.name)), fresh = got.map(s => ({ ...s, year, k: 0, color: params.color || before.find(b => b.name === s.name)?.color }));
      for (const f of fresh) { f.color = f.color || REALM_COLORS.find(c => !realms.some(r => r.color === c)) || REALM_COLORS[0]; realms.push(f); }
      const swap = k => { fresh.forEach(f => { f.k = k; }); before.forEach(b => { b.k = 1 - k; }); if (k >= 1) realms = realms.filter(r => !before.includes(r)); paintRealms(); };
      const pts = fresh.flatMap(f => f.rings.filter(r => r.length >= Math.max(...f.rings.map(x => x.length)) * 0.3).flatMap(r => r.filter((_, i) => i % 5 === 0).map(([lon, lat]) => ({ lat, lon }))));
      if (done) return swap(1);
      if (pts.length) move(frameOf(ctx, pts, params.alt));
      let shown = -1;
      await tween(dur, k => { const s = Math.min(12, Math.floor(k * 40)); if (s !== shown) { shown = s; swap(s / 12); if (s === 12) fresh.forEach((f, i) => { const t = params.label && !i ? params.label : f.name; tag(ctx, f.lat, f.lon, t, f.color); }); } });
      return;
    }
    const many = there(params.from), from = many[0] || { lat: home.lat, lon: home.lng }, gather = name === 'flow.arcs' && many.length > 1, to = there(params.at || params.points || params.to);
    if (!to.length) return done ? null : wait(dur);
    const g = pinTo(null), view = frameOf(ctx, name === 'flow.arcs' ? [from, ...many, ...to] : to, params.alt), size = clamp(view.alt * 0.9, 0.35, 1.3);   // drawn finer the closer the camera
    marks.push(g); g.userData.alt = view.alt;
    const arcs = name === 'flow.arcs', route = name === 'route.draw', legs = gather ? many.map(p => leg(ctx, p, to[0], color, g, 0.16, size)) : arcs ? to.map(p => leg(ctx, from, p, color, g, 0.16, size)) : route ? to.slice(1).map((p, i) => leg(ctx, to[i], p, color, g, 0.05, size)) : [];
    if (arcs) (gather ? many : [from]).forEach(p => dot(ctx, p, color, g, size));
    const n = to.length, reached = new Set(), reach = i => { if (reached.has(i)) return; reached.add(i); dot(ctx, to[i], color, g, size); tag(ctx, to[i].lat, to[i].lon, labels[i]); };
    if (done) { legs.forEach(l => l.draw(1)); to.forEach((_, i) => reach(i)); return; }
    move(view);
    await tween(dur, k => {
      const t = clamp((k - 0.12) / 0.6, 0, 1);              // a moment for the camera, then the drawing, then time to look
      if (route) { const m = legs.length, f = t * m; legs.forEach((l, i) => l.draw(f - i)); for (let i = 0; i < n; i++) if (f >= i && k > 0.12) reach(i); }
      else if (gather) { legs.forEach((l, i) => l.draw(clamp((t - i / legs.length * 0.6) / 0.4, 0, 1))); if (t >= 0.5) reach(0); }
      else if (arcs) legs.forEach((l, i) => { const f = clamp((t - i / n * 0.6) / 0.4, 0, 1); l.draw(f); if (f >= 1) reach(i); });
      else to.forEach((_, i) => { if (k > 0.12 && t >= i / n) reach(i); });
    });
  }

  // ---------- build beats: record's own, or a generated point template for outlines (spec 6.2)
  function beatsFor(rec) {
    const own = rec.animation?.beats;
    if (own && own.length) return own;
    const wp = (rec.where?.geometry?.waypoints || []).filter(w => !w.via);
    // a dated route: one step per stop, moving the clock along with it
    if (wp.length >= 3 && wp.every(w => typeof w.year === 'number')) return wp.map((w, i) => ({ span: String(w.year), action: i ? `path.trace { stop: ${i} }` : `pulse { lat: ${w.lat}, lon: ${w.lon}, radius_km: 60, route_view: 1 }`, caption: `${w.date}. ${w.label}` }));
    const b = [{ span: String(rec.when?.start?.year ?? ''), action: `pulse { radius_km: ${Math.max(30, rec.where?.uncertainty_km || 40)} }`, caption: rec.summary || rec.title }];
    if (wp.length >= 2) b.push({ span: String(rec.when?.start?.year ?? ''), action: 'path.trace {}', caption: `Route: ${wp.map(w => w.label || '').filter(Boolean).slice(0, 4).join(' → ')}` });
    return b;
  }

  // While a sequence plays the caption and timeline cover the lower part of the screen, so the picture is raised: what the
  // camera looks at then stands in the middle of the space above them. It eases up at the start and back down at the end.
  let raised = 0, raiseRun = 0, raiseCtx = null;
  const setRaise = k => {
    raised = k; const cam = raiseCtx.globe.camera(), w = innerWidth, h = raiseCtx.globe.height();
    if (k > 0) cam.setViewOffset(w, h, 0, h * k, w, h); else cam.clearViewOffset();
  };
  function raise(to) {
    if (!raiseCtx) return;
    const from = raised, mine = ++raiseRun, t0 = performance.now(), ms = reduced ? 0 : 700;
    if (from === to) return;
    const step = () => {
      if (mine !== raiseRun) return;
      const k = ms ? clamp((performance.now() - t0) / ms, 0, 1) : 1;
      setRaise(from + (to - from) * k * k * (3 - 2 * k));
      if (k < 1) requestAnimationFrame(step);
    };
    step();
  }

  async function play(rec, ctx) {
    stop(); const id = ++run; paused = false;
    if (!raiseCtx) addEventListener('resize', () => { if (raised > 0) setRaise(raised); });
    raiseCtx = ctx; raise(0.16);
    layer = new THREE.Group(); ctx.globe.scene().add(layer); realms = []; realmMesh = null; tags = []; marks = [];
    active = rec;
    const ride = p => (ctx.ride ? ctx.ride(p) : p);
    startAnchoring(ctx, ride, id);
    const color = new THREE.Color(ctx.color || '#d9b36a');
    const beats = beatsFor(rec), wpAll = rec.where?.geometry?.waypoints || [], wp = wpAll.filter(w => !w.via), regions = rec.where?.geometry?.regions || [];
    const total = rec.animation?.duration_s ? rec.animation.duration_s * 1000 : beats.length * 6000;
    const per = Math.max(4200, Math.min(9000, total / beats.length));
    const home = { lat: rec.where?.lat ?? 0, lng: rec.where?.lon ?? 0 };
    beatCount = beats.length; cur = 0; ctx.onStart(beats.length);
    const view = wp.length >= 2 ? routeView(ctx, wpAll) : null;
    let wpIndex = 0, trace = null;
    // a beat that moves along the route: a route verb, or a moving marker/person that names where it goes ("marker.pin" stays put)
    const isPath = (name, params = {}) => !STORY.test(name) && wp.length >= 2 && (/path|trace|route|march|voyage|migrat/.test(name) || /person|marker/.test(name) && Array.isArray(params.to));
    const isPt = a => Array.isArray(a) && Number.isFinite(a[0]) && Number.isFinite(a[1]);
    // how far along the route a moving beat ends: the stop or "to" point it names, else the end of the route
    const pathEnd = params => Number.isFinite(params.stop) ? trace.stopStep(params.stop) : isPt(params.to) ? Math.max(trace.drawn, trace.stepOf(params.to[0], params.to[1], trace.drawn)) : trace.count;
    const located = p => (Number.isFinite(p.lat) && Number.isFinite(p.lon)) || isPt(p.at) || isPt(p.anchor) || (isPt(p.to) && !wp.length);
    // which point does beat i happen at? explicit lat/lon, a waypoint named in the caption, or the next waypoint
    const placeOf = (i, params) => {
      if (Number.isFinite(params.lat) && Number.isFinite(params.lon)) return { lat: params.lat, lng: params.lon };
      if (isPt(params.anchor)) return { lat: params.anchor[0], lng: params.anchor[1] };
      if (isPt(params.to) && !wp.length) return { lat: params.to[0], lng: params.to[1] };
      if (isPt(params.at)) return { lat: params.at[0], lng: params.at[1] };
      if (wp.length) {
        const cap = String(beats[i].caption || '').toLowerCase();
        const hit = wp.findIndex(w => String(w.label || '').split(/[,:(]/)[0].trim().length > 3 && cap.includes(String(w.label).split(/[,:(]/)[0].trim().toLowerCase()));
        if (hit >= 0) wpIndex = hit; return { lat: wp[wpIndex].lat, lng: wp[wpIndex].lon };
      }
      if (regions.length) { const r = regions[i % regions.length]; return { lat: r.lat, lng: r.lon }; }
      return home;
    };
    // a beat that has a scene: the one this record is given, a scene named outright, or a verb that describes one
    const sceneFor = (i, name, params) => {
      if (ctx.scene && i === (ctx.scene.beat || 0)) return ctx.scene;
      if (name.startsWith('scene.')) return { ...params, type: name.slice(6) };
      if (/scrub/.test(name) && Number.isFinite(params.from_ma)) return { type: 'plates', from_ma: params.from_ma, to_ma: params.to_ma, at: params.at || FOLLOW[params.follow], alt: params.alt };
      if (Array.isArray(params.waypoints_ma)) return { type: 'plates', from_ma: params.waypoints_ma[0], to_ma: params.waypoints_ma[params.waypoints_ma.length - 1], at: FOLLOW[params.feature] };
      if (name === 'impact.sequence') return { type: 'giant' };
      if (name === 'overlay.wave') return { type: 'wave', km: 1000 };
      if (name === 'layer.climate' && /darkness/.test(String(params.effect))) return { type: 'dim' };
      if (name === 'layer.ocean') return { type: 'dim', color: params.field === 'ph' ? '#7a8f2a' : '#a83a1e', level: 0.32 };
      return null;
    };
    const after = (name, params) => { wpIndex = isPath(name, params) ? wp.length - 1 : wp.length ? Math.min(wp.length - 1, wpIndex + 1) : wpIndex; };
    // jumping (back, or ahead by several beats): redraw the scene as it stood when beat t began, with routes and
    // filled regions from earlier beats already complete and passing pulses left out
    const rebuildTo = async t => {
      while (layer.children.length) layer.remove(layer.children[0]);
      wpIndex = 0; trace = null; realms = []; realmMesh = null; tags = []; marks = []; ctx.chart?.(null);
      for (let j = 0; j < t; j++) {
        beatNo = j; recede();
        const { name, params } = parseAction(beats[j].action), raw = placeOf(j, params), at = ride(raw), sc = sceneFor(j, name, params);
        if (sc) { if (sc.type === 'plates') ctx.setTime(-sc.to_ma * 1e6); after(name, params); continue; }
        dropOldRealms(name, params, spanYear(beats[j].span));
        if (STORY.test(name)) { if (name !== 'chart.bars') await story(ctx, id, name, params, spanYear(beats[j].span) ?? startYear, home, 0, true); if (id !== run) return; after(name, params); continue; }
        if (isPath(name, params)) { trace = trace || traceLine(ctx, wpAll, color); trace.draw(pathEnd(params)); }
        if (params.label && located(params)) tag(ctx, raw.lat, raw.lng, params.label);
        if (isPath(name, params)) { /* drawn above */ }
        else if (/region|fill|area|front/.test(name)) area(ctx, at, params.radius_km || (params.radius_m ? params.radius_m / 1000 : 200), params.color ? new THREE.Color(params.color) : color, pinTo(raw))(1);
        after(name, params);
      }
    };
    // the opening: a scene that sets its own date and view takes it from here, with no flight in and back out first
    const first = parseAction(beats[0]?.action), firstScene = sceneFor(0, first.name, first.params);
    const startYear = spanYear(beats[0]?.span) ?? rec.when?.start?.year;
    if (startYear != null && !(firstScene?.type === 'plates' || firstScene?.ma != null)) ctx.setTime(startYear);
    // in deep time places ride the plates: wait for the plate model, so the first flight goes where the land will be
    await ctx.ready?.(); if (id !== run) return;
    if (!firstScene && !first.params.route_view) {
      const open = view || ride(home);
      await flyThere(ctx, open, view ? view.overview : 0.45);
    }
    for (let i = 0; ; i++) {
      if (id !== run) return;
      if (i >= beats.length) { // the end: a short hold, unless the viewer steps back into the sequence
        await wait(900); if (id !== run) return;
        if (seekTo == null) break;
      } else {
        cur = i;
        await runBeat(i);
        if (id !== run) return;
      }
      skip = false;
      if (seekTo != null) { const t = seekTo; seekTo = null; if (t !== i + 1) { await rebuildTo(t); if (id !== run) return; } i = t - 1; }
    }
    cleanup(ctx); ctx.onEnd();

    async function runBeat(i) {
      beatNo = i; recede();
      const beat = beats[i], { name, params } = parseAction(beat.action);
      const y = spanYear(beat.span), was = ctx.getTime ? ctx.getTime() : y, held = sceneFor(i, name, params);
      ctx.caption(i, beat.caption || '', beat.consequence); ctx.chart?.(null); ctx.image?.(Number.isInteger(beat.media) ? rec.media?.[beat.media] : null);
      const hold = reduced ? 3000 : Math.max(per, String(beat.caption || '').length * 55);    // long enough to read the caption
      if (y != null && !(held?.type === 'plates' || held?.ma != null)) {
        const deep = Math.max(Math.abs(y), Math.abs(was)) >= 1e7;
        if (reduced || (deep && Math.abs(y - was) > 3e8)) ctx.setTime(y);
        else if (deep) { if (y !== was) await glideTime(ctx, y, ms(1000)); if (id !== run) return; }   // the land moves first, so the beat lands where its place then lay
        else glideTime(ctx, y, 800);
      }
      // skipping ahead can get here before the plate model has arrived: without it the points would sit at today's places
      if (y != null && y < -2e6 && ctx.ready) { await ctx.ready(); await new Promise(requestAnimationFrame); if (id !== run) return; }
      dropOldRealms(name, params, y);
      if (STORY.test(name)) { await story(ctx, id, name, params, y ?? startYear, home, hold, false); after(name, params); return; }
      const sc = held;
      if (sc) {
        ctx.schematic?.();
        const raw = sc.at ? { lat: sc.at[0], lng: sc.at[1] } : placeOf(i, params), started = performance.now();
        if (sc.ma != null) {
          const follow = reduced ? null : follower(ctx, sc.alt ?? 1.6, 420), tip = new THREE.Vector3();
          await glideTime(ctx, -sc.ma * 1e6, ms(1200), () => { const p = ride(raw); if (follow) follow(tip.copy(anchor(ctx, p.lat, p.lng, 0))); });
          if (id !== run) return;
        }
        const target = hold;
        await SCENES[sc.type](ctx, sc.type === 'plates' ? raw : ride(raw), { ...sc, raw, ms: target, ride, alive: () => id === run });
        const left = target - (performance.now() - started);
        if (left > 0 && id === run) await wait(left);
        after(name, params); return;
      }
      const raw = placeOf(i, params), at = ride(raw);
      if (params.label && located(params)) tag(ctx, raw.lat, raw.lng, params.label);   // a beat that names its own place writes the name there
      if (isPath(name, params)) {
        trace = trace || traceLine(ctx, wpAll, color);
        const from = trace.drawn, to = pathEnd(params);
        const follow = reduced ? null : follower(ctx, view ? view.follow : 0.5), tip = new THREE.Vector3();
        await tween(hold, k => {
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;        // ease in and out along the route
          const f = from + (to - from) * e, n = Math.floor(f);
          trace.draw(f);
          if (follow) follow(tip.copy(trace.at(n)).lerp(trace.at(n + 1), f - n));
        });
        after(name, params); return;
      }
      // a number that names a place goes there at the height the story is told from; one without a place leaves the camera alone
      if (/numbers/.test(name)) { if (located(params)) fly(ctx, at.lat, at.lng, params.alt ?? clamp(ctx.globe.pointOfView().altitude, 0.35, 1.2)); }
      else fly(ctx, at.lat, at.lng, params.route_view && view ? view.follow : pointAlt(params.radius_km || (params.radius_m || 0) / 1000 || 120));
      if (/region|fill|area|front/.test(name)) {
        const a = area(ctx, at, params.radius_km || (params.radius_m ? params.radius_m / 1000 : 200), params.color ? new THREE.Color(params.color) : color, pinTo(raw));
        await tween(hold, k => a(Math.min(1, k * 1.6)));
      } else if (/numbers|counter/.test(name)) {
        const [lo, hi] = Array.isArray(params.range) ? params.range : Number.isFinite(params.value) ? [params.value, params.value] : [params.from || 0, params.to || 0];
        const d = Math.max(decimals(lo), decimals(hi)), pre = params.prefix ? `${params.prefix} ` : '', post = params.unit ? (/^percent$/.test(params.unit) ? '%' : /^%/.test(params.unit) ? params.unit : ` ${params.unit}`) : '';
        await tween(hold, k => { const e = Math.min(1, k * 2); ctx.caption(i, beat.caption || '', beat.consequence, pre + (lo === hi ? fmt(lo * e, d) : `${fmt(lo * e, d)}–${fmt(hi * e, d)}`) + post); });
      } else { // pulse, layer.*, overlay.*, camera, anything else: a pulse at the beat's place
        const km = params.radius_km || (params.radius_m ? params.radius_m / 1000 : 60);
        const g = pinTo(raw), rings = [0, 1, 2].map(() => surfaceRing(ctx, at.lat, at.lng, km, color, false, g));
        await tween(hold, k => rings.forEach((m, j) => { const p = (k * 2 + j / 3) % 1; m.scale.setScalar(0.15 + p * 1.6); m.material.opacity = 0.9 * (1 - p); }));
        g.parent?.remove(g); // the layer is gone if the sequence was stopped mid-pulse
      }
      after(name, params);
    }
  }
  // ---------- the film: one continuous shot rather than a series of stops. Time never halts, it only slows for the big moments, and
  // the camera eases along a planned path, so nothing cuts or whips. f is the script in deeptime.json; ctx.ui draws the words.
  function film(f, ctx) {
    raiseRun++; raised = 0;   // the film frames its own picture
    stop(); const id = ++run; paused = false; filmOn = true;
    layer = new THREE.Group(); ctx.globe.scene().add(layer);
    active = { id: 'film' };
    const ride = p => (ctx.ride ? ctx.ride(p) : p);
    startAnchoring(ctx, ride, id);
    const smooth = k => { k = clamp(k, 0, 1); return k * k * k * (k * (6 * k - 15) + 10); };
    // time: a monotone cubic through the script's points, so its speed changes smoothly and it never runs backward
    const T = f.time, n = T.length, d = T.slice(0, -1).map((p, i) => (T[i + 1][1] - p[1]) / (T[i + 1][0] - p[0])), m = T.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])));
    const maAt = t => {
      const i = Math.max(0, Math.min(n - 2, T.findIndex(p => p[0] > t) - 1 < 0 ? (t <= T[0][0] ? 0 : n - 2) : T.findIndex(p => p[0] > t) - 1)), h = T[i + 1][0] - T[i][0], u = clamp((t - T[i][0]) / h, 0, 1), u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * T[i][1] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * T[i + 1][1] + (u3 - u2) * h * m[i + 1];
    };
    // the camera's goal at a moment, eased from one key to the next; moving points are read at the date being shown
    const place = k => { const p = k.ride ? ride({ lat: k.ride[0], lng: k.ride[1] }) : { lat: k.at[0], lng: k.at[1] }; return anchor(ctx, p.lat, p.lng, 0).normalize(); };
    const K = f.camera, aim = new THREE.Vector3();
    const goal = t => {
      let i = K.findIndex(k => k.s > t) - 1; if (i < 0) i = t <= K[0].s ? 0 : K.length - 2;
      const a = K[i], b = K[Math.min(K.length - 1, i + 1)], e = smooth((t - a.s) / Math.max(0.001, b.s - a.s)), p = place(a), q = place(b), w = p.angleTo(q);
      if (w < 1e-4) aim.copy(q); else aim.copy(p).multiplyScalar(Math.sin((1 - e) * w)).addScaledVector(q, Math.sin(e * w)).divideScalar(Math.sin(w));
      // on a tall, narrow screen the camera stands further back, so the globe still fits across
      return { dir: aim.clone().normalize(), alt: (a.alt + (b.alt - a.alt) * e) * clamp(0.66 * ctx.globe.height() / innerWidth, 1, 1.5) };
    };
    let clock = 0, last = performance.now(), chapter = -2, fired = new Set(), dir = null, alt = 0, held = 0, pending = null, seekTimer = 0;
    const put = () => { const g = ctx.globe.toGeoCoords({ x: dir.x * R, y: dir.y * R, z: dir.z * R }); ctx.globe.pointOfView({ lat: g.lat, lng: g.lng, altitude: alt }, 0); };
    const snap = t => { ctx.setTime(-maAt(t) * 1e6); const g = goal(t); dir = g.dir; alt = g.alt; put(); };
    const chapterAt = t => { let c = -1; f.chapters.forEach((x, i) => { if (x.s <= t) c = i; }); return c; };
    const frame = now => {
      if (id !== run) return;
      const dt = Math.min(100, now - last); last = now;
      if (!paused) clock += dt / 1000;
      const c = chapterAt(clock);
      if (reduced) { if (c !== held || dir === null) { held = c; snap(c < 0 ? 0 : f.chapters[c].s + 3); } }   // no motion: each chapter holds still
      else {
        ctx.setTime(-maAt(clock) * 1e6);
        const g = goal(clock), k = paused ? 0 : 1 - Math.exp(-dt / 700);
        dir = dir.clone().lerp(g.dir, k).normalize(); alt += (g.alt - alt) * k; put();
        for (const e of f.effects) if (!fired.has(e) && clock >= e.s) {
          fired.add(e);
          if (clock < e.s + 1) { const raw = { lat: e.at[0], lng: e.at[1] }; SCENES[e.type](ctx, ride(raw), { ...e, raw, ms: e.ms ?? 5000, ride, alive: () => id === run }); }
        }
      }
      if (c !== chapter) { chapter = c; ctx.ui.chapter(c < 0 ? null : f.chapters[c]); }
      ctx.ui.progress(clock / f.length, maAt(clock));
      if (clock >= f.length) {
        ctx.ui.fade(true); run++; filmOn = false;
        setTimeout(() => { cleanup(ctx); ctx.onEnd(); ctx.ui.fade(false); }, 900);
        return;
      }
      requestAnimationFrame(frame);
    };
    filmControl = {
      // to a chapter, behind a quick fade, since this is the one cut the film allows
      to(i) {
        pending = Math.max(-1, Math.min(i, f.chapters.length - 1));
        const t = pending < 0 ? 0 : f.chapters[pending].s + 0.01;
        ctx.ui.fade(true);
        clearTimeout(seekTimer);
        seekTimer = setTimeout(() => {
          pending = null;
          if (id !== run) return;
          while (layer.children.length) layer.remove(layer.children[0]);
          clock = t; fired = new Set(f.effects.filter(e => e.s + 1 <= t)); snap(t); last = performance.now(); ctx.ui.fade(false);
        }, 320);
      },
      step(delta) { this.to((pending ?? chapterAt(clock)) + delta); },   // quick presses add up
    };
    // opening: from black, with the date and view already set
    ctx.ui.fade(true);
    setTimeout(() => {
      if (id !== run) return;
      snap(0); ctx.ui.title(true);
      setTimeout(() => { if (id !== run) return; last = performance.now(); ctx.ui.fade(false); requestAnimationFrame(frame); }, 500);
    }, 500);
  }
  let filmControl = null;
  function cleanup(ctx) { if (layer && layer.parent) layer.parent.remove(layer); layer = null; active = null; if (!filmOn) raise(0); }
  function stop() { run++; filmOn = false; paused = false; skip = false; seekTo = null; if (layer && layer.parent) layer.parent.remove(layer); layer = null; active = null; raise(0); }
  function setPaused(p) { paused = p; }
  // step to another beat: the current one finishes at once and playback continues from beat i (clamped to the sequence)
  function goTo(i) { if (!active) return; seekTo = Math.max(0, Math.min(beatCount - 1, i)); skip = true; }
  function step(delta) { goTo((seekTo ?? cur) + delta); }
  window.Sequence = { play, film, stop, setPaused, goTo, step, get filmControl() { return filmControl; }, get playing() { return !!active; }, get recordId() { return active?.id || null; }, get beat() { return cur; }, STORY, parseAction, spanYear };
})();
