// Browser smoke test of the built site: loads it in headless Chromium at 1440×900 and as a phone, and fails on any
// page error or a broken core path (pins load, a record opens, search finds, a link restores its place, Back closes).
// Every request to another host is blocked, so the site must run on its own files (fonts fall back, images go blank).
// Usage: node viewer/build-static.mjs dist && node viewer/test/smoke.mjs dist
// Needs Playwright (viewer/test/package.json pins it): cd viewer/test && npm ci && npx playwright install chromium
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const ROOT = path.resolve(process.argv[2] || 'dist');
if (!fs.existsSync(path.join(ROOT, 'index.html'))) { console.error(`no built site in ${ROOT}: run node viewer/build-static.mjs first`); process.exit(2); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.xml': 'application/xml' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(ROOT, p.endsWith('/') ? p + 'index.html' : p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
// served under a made-up host name, not localhost, so the viewer behaves as on the published site (no live refresh)
const BASE = `http://atlas.test:${server.address().port}/`;

const BUDGET = JSON.parse(fs.readFileSync(new URL('./budget.json', import.meta.url), 'utf8'));
const MB = n => `${(n / 1e6).toFixed(2)} MB`;
const fails = [];
const check = (ok, what) => { console.log(`${ok ? '  ok ' : '  FAIL'} ${what}`); if (!ok) fails.push(what); };
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP atlas.test 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function run(name, opts, budget) {
  console.log(name);
  const ctx = await browser.newContext(opts);
  await ctx.route(u => !u.href.startsWith(BASE), r => r.abort());
  // a stand-in voice: it writes down what it is asked to read, and finishes only when told to
  await ctx.addInitScript(() => {
    const said = (window.__said = []), queue = [];
    window.__spoken = () => { while (queue.length) { const u = queue.shift(); u.onend?.({}); } };
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ name: 'Test', lang: 'en-GB', voiceURI: 'test', default: true }], speak: u => { if (u.text.trim()) { said.push(u.text); queue.push(u); } }, cancel: () => { queue.length = 0; }, addEventListener() {} } });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  });
  const page = await ctx.newPage(), pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e.stack || e).slice(0, 400)));
  const loaded = [];   // [path, bytes] of every response from the site
  page.on('response', r => r.body().then(b => loaded.push([r.url().slice(BASE.length - 1), b.length]), () => {}));
  const ready = () => page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('gone') && window.atlas?.state.pins.length, null, { timeout: 90000 });
  const soon = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 }).then(() => true, () => false);

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  check(await ready().then(() => true, () => false), 'the loading screen clears');
  const pins = await page.evaluate(() => window.atlas?.state.pins.length || 0);
  check(pins > 2000, `more than 2,000 pins load (${pins})`);
  const first = await page.evaluate(() => document.querySelector('#now').firstChild?.textContent);
  check(first === '500 BCE', `a first visit opens at 500 BCE (${first})`);
  if (budget) {   // what a first visit downloads with no interaction, including the loads the page starts once idle
    await page.waitForTimeout(15000);
    const total = loaded.reduce((a, [, n]) => a + n, 0);
    console.log(`       first load: ${loaded.length} requests, ${MB(total)}; largest: ${[...loaded].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([u, n]) => `${u} ${MB(n)}`).join(', ')}`);
    check(total <= budget, `first load within budget (${MB(total)} of ${MB(budget)}, viewer/test/budget.json)`);
    check(!loaded.some(([u]) => u.includes('paleo/morph.json')), 'the plate model is not loaded until deep time is asked for');
  }
  // a first visit opens on the list of what is in view, with no dialog in the way
  check(await soon(() => document.querySelector('#panel').dataset.card === 'browse' && !document.querySelector('#panel').hidden && document.querySelectorAll('#d-body .rows button[data-id]').length > 5), 'a first visit opens on the list');
  check(await page.evaluate(() => /^\d+ entries in view$/.test(document.querySelector('.b-head h2').textContent) && !!document.querySelector('.b-hint') && !document.querySelector('dialog[open]')), 'the list says how many entries are in view, with one line of help and no dialog');
  check(await page.evaluate(() => /▶ \d+ steps/.test(document.querySelector('#d-body .rows').textContent)), 'the list marks the entries that have a story');
  // what the list calls in view is what the globe shows: every one's place is on the open part of the screen
  const strays = await page.evaluate(async () => {
    const { openArea } = await import('./app/drawer.js'), a = openArea(), g = window.atlas.globe, n = parseInt(document.querySelector('.b-head h2').textContent);
    return [...document.querySelectorAll('#d-body .b-main > .rows:first-of-type button')].slice(0, n).filter(b => { const p = window.atlas.state.pins.find(x => x.id === b.dataset.id), s = g.getScreenCoords(p.lat, p.lon, 0); return s.x < a.left - 2 || s.x > a.right + 2 || s.y < a.top - 2 || s.y > a.bottom + 2; }).length;
  });
  check(strays === 0, `every entry listed as in view is on the open part of the globe (${strays} are not)`);
  // turning the globe changes the list
  const listed = await page.evaluate(() => document.querySelector('.rows button').dataset.id);
  await page.evaluate(() => window.atlas.globe.pointOfView({ lat: 0, lng: -80, altitude: 1.6 }, 0));
  check(await soon(id => document.querySelector('.rows button')?.dataset.id !== id, listed), 'turning the globe changes the list');
  await page.evaluate(() => window.atlas.globe.pointOfView({ lat: 28, lng: 25, altitude: 1.9 }, 0));
  await soon(id => document.querySelector('.rows button')?.dataset.id === id, listed); // the list has followed the globe back
  // Any date lists all of history; This date returns
  const inView = () => page.evaluate(() => parseInt(document.querySelector('.b-head h2').textContent));
  const dated = await inView();
  await page.click('[data-any="1"]');
  const all = await inView();
  await page.click('[data-any=""]');
  check(all > dated * 3 && (await inView()) <= dated * 1.2, `Any date lists every entry in view (${dated} at this date, ${all} at any)`);
  // a topic narrows the list and the globe together
  await page.click('#topics [data-k="wars_conflict"]');
  const war = await page.evaluate(async () => { const { visiblePins } = await import('./app/pins.js'); const s = window.atlas.state, by = new Map(s.pins.map(p => [p.id, p])); return { map: visiblePins().every(p => p.domains.includes('wars_conflict')), list: [...document.querySelectorAll('.rows button[data-id]')].every(b => by.get(b.dataset.id).domains.includes('wars_conflict')) }; });
  await page.click('#topics [data-k=""]');
  check(war.map && war.list, 'a topic narrows the globe and the list together');
  // Tours: the film, the guided tours and the game, and what is new
  await page.click('[data-tab="tours"]');
  check(await soon(() => document.querySelectorAll('.shelf button').length >= 6 && !!document.querySelector('#film-btn') && !!document.querySelector('#game-btn') && document.querySelectorAll('#d-body .rows button').length > 0), 'Tours holds the film, the tours, the game and recent entries');
  await page.goBack();
  check(await soon(() => document.querySelector('[data-tab="explore"]').getAttribute('aria-selected') === 'true'), 'Back returns from Tours to the list');
  // a filter in force shows as a chip under the search, and its ✕ clears it
  await page.evaluate(() => { document.querySelector('#f-regions [data-k="europe"]').click(); });
  check(await soon(() => !document.querySelector('#filters').hidden && /Europe/.test(document.querySelector('#filters').textContent)), `a region filter shows as a chip (${await page.evaluate(() => document.querySelector('#filters').textContent)})`);
  await page.click('#filters .f-clear');
  check(await soon(() => document.querySelector('#filters').hidden && window.atlas.state.regions.size === 0), 'the chip’s ✕ clears the filter');
  await page.mouse.move(200, 300);
  check(await soon(() => window.atlas.state.pins.filter(p => p.summary).length > 2000), 'tooltip teasers arrive at the first pointer move');

  // a full record with sources: chosen from the data, so the test does not depend on one record's id
  const id = await page.evaluate(() => window.atlas.state.pins.find(p => !p.outline && p.importance >= 5 && p.lat != null && !p.global)?.id);
  check(!!id, `a full record of importance 5 or 6 exists (${id})`);
  await page.evaluate(id => window.atlas.goTo(id), id);
  check(await soon(() => { const p = document.querySelector('#panel'); return p && !p.hidden && p.querySelector('h2')?.textContent.trim() && p.querySelectorAll('.srcs li').length > 0; }),
    'goTo opens a panel with a title and sources');
  const shown = await page.evaluate(() => {
    const h = document.querySelector('#panel h2').getBoundingClientRect();
    return { title: h.top >= 0 && h.bottom <= innerHeight };
  });
  check(shown.title, 'the record title is on screen when the record opens');
  check(await soon(() => { const fig = document.querySelector('#panel .p-fig'), img = fig?.querySelector('img');
    return !fig || fig.hidden || !img || img.hidden || (img.complete && img.naturalWidth > 0); }), 'a picture that cannot load leaves no empty box');
  await page.waitForFunction(id => location.hash.includes(`r=${id}`), id, { timeout: 5000 }).catch(() => {});
  await page.goBack();
  check(await soon(() => document.querySelector('#panel').dataset.card === 'browse' && !window.atlas.state.selected), 'Back returns from the record to the list');

  const phone = await page.evaluate(() => innerWidth <= 760);
  if (phone) {
    await page.click('#layers-btn');
    check(await soon(() => { const d = document.querySelector('#panel'), t = document.querySelector('#time').getBoundingClientRect();
      return !d.hidden && d.dataset.card === 'layers' && d.querySelector('#f-regions') && d.getBoundingClientRect().bottom <= t.top + 1; }),
      'Layers opens in the drawer, which stands on the time console rather than covering it');
    await page.keyboard.press('Escape');
    check(await soon(() => document.querySelector('#panel').dataset.card === 'browse'), 'Escape returns to the list');
    const under = await page.evaluate(async () => {
      const { labelBoxes } = await import('./app/pins.js'), h = document.querySelector('#topics').getBoundingClientRect();
      return labelBoxes.filter(([a, b, c, d]) => a < h.right && c > h.left && b < h.bottom && d > h.top).length;
    });
    check(under === 0, `no pin name draws beneath the topics (${under})`);
    const strip = await page.evaluate(() => document.querySelector('#time').getBoundingClientRect().height);
    check(strip <= 170, `the strip of time takes at most 170 px of a phone (${strip}px)`);
    const small = await page.evaluate(() => [...document.querySelectorAll('button, [role=tab]')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.width && r.height && r.bottom > 0 && r.top < innerHeight && getComputedStyle(b).visibility !== 'hidden' && !b.classList.contains('mark') && !b.classList.contains('lm') && (r.width < 40 || r.height < 40);
    }).map(b => `${b.id || b.className || b.textContent.trim().slice(0, 16)} ${Math.round(b.getBoundingClientRect().width)}×${Math.round(b.getBoundingClientRect().height)}`));
    check(small.length === 0, `no visible button on the phone is under 40 px${small.length ? ': ' + small.join(', ') : ''}`);
  }
  // big stories are named along the strip, none cut off or overlapping
  const names = await page.evaluate(() => [...document.querySelectorAll('#roll .age')].flatMap(a => { const box = a.getBoundingClientRect(), all = [...a.querySelectorAll('.lm')].map(b => { const r = b.getBoundingClientRect(); return [r.left, r.right, b.textContent]; });
    return all.map(([l, r, t], i) => ({ t, bad: l < box.left - 1 || r > box.right + 2 || all.some((o, j) => j !== i && l < o[1] && r > o[0]) })); }));
  check(names.length >= 40 && !names.some(n => n.bad), `the strip names ${names.length} big stories, none cut off or overlapping${names.some(n => n.bad) ? ': ' + names.filter(n => n.bad).map(n => n.t).join(', ') : ''}`);
  // at 1944, seen from the Pacific, a cue points to where most records are, and one click turns the globe there
  await page.evaluate(() => { window.atlas.state.t = 1944; window.atlas.render(); window.atlas.globe.pointOfView({ lat: -10, lng: -130, altitude: 2.4 }, 0); });
  const cued = await soon(() => !document.querySelector('#cue').hidden);
  check(cued, `a cue points to history out of view (${await page.evaluate(() => document.querySelector('#cue').textContent)})`);
  if (cued) {
    await page.click('#cue');
    await page.waitForTimeout(2500);
    const seen = await page.evaluate(async () => { const { pinsSeen } = await import('./app/pins.js'); return [pinsSeen.inView, pinsSeen.shown]; });
    check(seen[0] >= seen[1] / 4, `one click brings the pins into view (${seen[0]} of ${seen[1]} are on the screen)`);
  }
  await page.evaluate(() => { window.atlas.state.t = -499; window.atlas.render(); });
  // region and kind filters: Oceania and person leave only matching pins
  const only = await page.evaluate(async () => {
    const s = window.atlas.state, { pinSprites } = await import('./app/pins.js'), { domainOn } = await import('./app/time.js');
    document.querySelector('#f-regions [data-k="oceania"]').click();
    document.querySelector('#f-kinds [data-k="person"]').click();
    const matching = s.pins.filter(domainOn), bad = matching.filter(p => p.region !== 'oceania' || p.kind !== 'person').length;
    const one = matching.find(p => p.lat != null && p.start > 1500);   // go to one of them, so the globe has some to show
    if (one) { s.t = one.start; window.atlas.render(); }
    await new Promise(r => setTimeout(r, 800));
    const recs = [...pinSprites.values()].flatMap(e => e.p.cluster || [e.p]), wrong = recs.filter(p => p.region !== 'oceania' || p.kind !== 'person').length;
    document.querySelector('#f-regions [data-k="oceania"]').click(); document.querySelector('#f-kinds [data-k="person"]').click();
    s.t = -499; window.atlas.render();
    return { matching: matching.length, bad, shown: recs.length, wrong };
  });
  check(only.matching > 0 && only.bad === 0 && only.shown > 0 && only.wrong === 0, `choosing Oceania and person leaves only matching pins (${only.matching} records; ${only.shown} on the globe, ${only.wrong} not matching)`);
  // the strip of time: the date follows the finger exactly, and lands where the finger leaves it
  const at = t => page.evaluate(t => { window.atlas.state.t = t; window.atlas.render(); }, t), now = () => page.evaluate(() => window.atlas.state.t);
  const px = (a, b) => page.evaluate(async ([a, b]) => { const { xOf } = await import('./app/ages.js'); return xOf(b) - xOf(a); }, [a, b]);
  const tape = await page.locator('#tape').boundingBox(), mid = { x: tape.x + tape.width / 2, y: tape.y + 36 };
  if (phone) await page.evaluate(() => { document.querySelector('#tape').scrollLeft += 100; });
  else { await page.mouse.move(mid.x, mid.y); await page.mouse.down(); await page.mouse.move(mid.x - 100, mid.y, { steps: 5 }); await page.waitForTimeout(150); await page.mouse.up(); }
  await page.waitForTimeout(300);
  const moved = await px(-499, await now());
  check(Math.abs(moved - 100) <= 2, `dragging the strip 100 px moves the date by 100 px of time (${moved.toFixed(1)} px, to ${Math.round(await now())})`);
  await page.focus('#tape');
  const before = await now();
  await page.keyboard.press('ArrowRight');
  check(Math.abs(await px(before, await now()) - 10) < 1, 'an arrow key steps along the strip');
  const lands = [];
  for (const t of [-4e9, -6.6e7, -9000, 1066, 1969.5]) { await at(t); await page.waitForTimeout(120); lands.push(Math.abs((await now()) / t - 1) < 1e-9 && Math.abs(await page.evaluate(async () => { const { xOf } = await import('./app/ages.js'); return document.querySelector('#tape').scrollLeft - xOf(window.atlas.state.t); })) <= 1); }
  check(lands.every(Boolean), 'the strip follows a date set elsewhere, and leaves it exact');
  await page.click('#ages button:has-text("Dinosaurs")');
  check(await soon(() => { const s = window.atlas.state; return s.t >= -2.519e8 && s.t < -6.6e7 && document.querySelector('#ages [aria-current="true"]').textContent === 'Dinosaurs'; }), 'an age tapped goes there and is marked');
  check(await soon(async () => { const { pinsSeen } = await import('./app/pins.js'); return pinsSeen.inView > 0; }), 'an age never opens on an empty part of the globe');
  check(await page.evaluate(() => /Triassic/.test(document.querySelector('#roll').textContent) && /Jurassic/.test(document.querySelector('#roll').textContent)), 'the strip names the geological periods in deep time');
  await page.evaluate(() => { document.querySelector('#tape').scrollLeft = 1e6; });
  check(await soon(() => /^20\d\d CE/.test(document.querySelector('#now').textContent)), 'the strip ends today');
  // the date opens "go to a year", which says why it can't go somewhere
  await page.click('#now');
  await page.fill('#jump-year', 'xyz');
  await page.keyboard.press('Enter');
  check(await page.evaluate(() => !document.querySelector('#jump').hidden && /^Try /.test(document.querySelector('#jump-note').textContent)), 'a date that can’t be read is answered with examples');
  await page.fill('#jump-year', '1066');
  await page.keyboard.press('Enter');
  check(await page.evaluate(() => window.atlas.state.t === 1066 && document.querySelector('#jump').hidden), 'typing 1066 in "go to" goes to 1066');
  // Play moves time along the strip, its speed shows only while it runs, and taking hold of the strip stops it
  await page.click('#play');
  await page.waitForTimeout(1500);
  check(await page.evaluate(() => window.atlas.state.t > 1066 && !document.querySelector('#speed').hidden), 'Play moves time forward');
  await page.click('#play');
  check(await page.evaluate(() => document.querySelector('#speed').hidden && document.querySelector('#play').getAttribute('aria-label') === 'Play through time'), 'Play again pauses it');
  if (!phone) {   // after a drag the strip has the focus: Space still plays and pauses
    await page.focus('#tape');
    await page.keyboard.press('Space');
    const on = await page.evaluate(() => !document.querySelector('#speed').hidden);
    await page.keyboard.press('Space');
    check(on && await page.evaluate(() => document.querySelector('#speed').hidden), 'Space plays and pauses with the focus on the strip');
    // zooming in never moves the globe away, however close it already is
    const alts = await page.evaluate(async () => { const g = window.atlas.globe, wait = () => new Promise(r => setTimeout(r, 1500)); g.pointOfView({ lat: 41.9, lng: 12.5, altitude: 0.08 }, 0); await wait(); const a = g.pointOfView().altitude; document.querySelector('#zoom-in').click(); await wait(); return [a, g.pointOfView().altitude]; });
    check(alts[1] < alts[0], `zooming in close comes closer still (${alts.map(a => a.toFixed(3)).join(' to ')})`);
    // a pin's name goes when the pointer leaves the globe
    await page.evaluate(() => window.atlas.globe.pointOfView({ lat: 28, lng: 25, altitude: 1.9 }, 0));
    const over = await page.waitForFunction(async () => {   // a pin in the open, once the globe has settled on a slow machine too
      const { pinBoxes } = await import('./app/pins.js'), g = window.atlas.globe, el = g.renderer().domElement;
      if (Math.abs(g.pointOfView().altitude - 1.9) > 0.01) return null;
      return pinBoxes.filter(b => b[2] - b[0] > 18).map(b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]).find(([x, y]) => document.elementFromPoint(x, y) === el) || null;
    }, null, { timeout: 30000 }).then(h => h.jsonValue(), () => [0, 0]);
    await page.mouse.move(over[0] - 1, over[1]);
    await page.mouse.move(over[0], over[1]);
    const named = await soon(() => !!document.querySelector('.scene-tooltip').textContent);
    await page.mouse.move(150, 400);
    check(named && await soon(() => !document.querySelector('.scene-tooltip').textContent), 'a pin’s name goes when the pointer leaves the globe');
  }
  // Earth then: the list's first line opens the vital signs (no known genera in 1500), which follow the strip
  await at(1500);
  await soon(() => /1500 CE/.test(document.querySelector('.b-head p').textContent));
  await page.click('.earth-row');
  const earth = await page.evaluate(() => ({ title: document.querySelector('#d-body .d-title')?.textContent, vitals: [...document.querySelectorAll('#d-body .v-row span')].map(s => s.textContent) }));
  check(earth.title === 'Earth, 1500 CE' && earth.vitals.length >= 3 && !earth.vitals.some(t => /genera/i.test(t)), `Earth then at 1500 shows ${earth.vitals.join(', ')}`);
  await page.evaluate(async () => (await import('./app/strip.js')).moveTo(1600));
  check(await soon(() => document.querySelector('#d-body .d-title')?.textContent === 'Earth, 1600 CE'), 'Earth then follows the strip');
  await page.click('#d-back');
  check(await soon(() => document.querySelector('#panel').dataset.card === 'browse' && window.atlas.state.t === 1600), 'going back leaves the date where the strip was moved to');
  // people: their dots and the cities follow the date, a city under the pointer opens its place, and both can be turned off
  await at(1500);
  check(await soon(async () => { const { citiesNow, crowdSize } = await import('./app/people.js'); return citiesNow().length > 100 && crowdSize() > 1000; }), 'at 1500 the globe shows where people lived, and more than 100 cities');
  const beijing = () => page.evaluate(async () => { const { citiesNow } = await import('./app/people.js'); return citiesNow().find(c => c.name === 'Beijing')?.n || 0; });
  const then = await beijing();
  await at(1900);
  check((await beijing()) > then && then > 0, `Beijing grows between 1500 and 1900 (${Math.round(then)} to ${Math.round(await beijing())})`);
  check(/million|billion/.test(await page.evaluate(() => document.querySelector('.earth-row')?.textContent)) || (await soon(() => /[mb]illion people/.test(document.querySelector('.earth-row')?.textContent))), 'the list says how many people were alive');
  // names keep their size as the globe is zoomed and turned fast: one drawn before it was sized filled the screen for a frame
  const tallest = await page.evaluate(async () => {
    const g = window.atlas.globe, frame = () => new Promise(requestAnimationFrame); let most = 0;
    for (let i = 0; i < 24; i++) {
      g.pointOfView({ lat: 20 + 25 * Math.sin(i), lng: i * 45, altitude: [2.5, 0.9, 0.35][i % 3] }, 0);
      await frame();
      const px = 2 / (g.renderer().domElement.clientHeight * g.camera().projectionMatrix.elements[5]);
      g.scene().traverseVisible(o => { if (o.isSprite && !o.material.sizeAttenuation) most = Math.max(most, o.scale.y / px); });
    }
    return Math.round(most);
  });
  check(tallest > 0 && tallest < 120, `no name or pin grows large while the globe moves fast (tallest ${tallest}px)`);
  await page.evaluate(() => window.atlas.globe.pointOfView({ lat: 45, lng: 12, altitude: 0.9 }, 0));
  await soon(async () => {   // until the dots have stood still for half a second: a phone's view eases as its sheet moves
    const { onScreen } = await import('./app/people.js'), at = onScreen.slice(0, 9).map(([c, x, y]) => `${c.name} ${Math.round(x)} ${Math.round(y)}`).join(), w = (window.__dots ||= {});
    if (at !== w.at || !at) Object.assign(w, { at, since: performance.now() });
    return performance.now() - w.since > 500;
  });
  const city = await page.evaluate(async () => {   // a dot in the open, with no pin close by, nor a button that a finger's tap would be drawn to
    const { onScreen } = await import('./app/people.js'), g = window.atlas.globe, el = g.renderer().domElement, r = el.getBoundingClientRect(), pins = g.customLayerData().map(p => g.getScreenCoords(p.lat, p.lon, 0));
    for (const [c, x, y] of onScreen) if (c.a === 1 && [[0, 0], [0, -26], [0, 26], [-26, 0], [26, 0]].every(([dx, dy]) => document.elementFromPoint(x + r.left + dx, y + r.top + dy) === el) && !pins.some(p => Math.hypot(p.x - x, p.y - y) < 32)) return { name: c.name, x: x + r.left, y: y + r.top };
  });
  if (city) await (phone ? page.touchscreen.tap(city.x, city.y) : page.mouse.click(city.x, city.y));
  check(city && await soon(() => /^Near /.test(document.querySelector('.b-head h2')?.textContent) && /^About .* people, 1900 CE$/.test(document.querySelector('.b-hint')?.textContent)), `a city's dot opens what happened there, with how many lived in it (${city?.name})`);
  await page.waitForTimeout(400);
  if (city) await page.click('.b-all');
  // a marker stands on its point, above its place, and its head is what opens it
  // (looked for over a few places, as which markers stand clear of the others depends on the records)
  const findHead = () => page.evaluate(async () => {
    const { pinSprites, pinBoxes } = await import('./app/pins.js'), g = window.atlas.globe, el = g.renderer().domElement, r = el.getBoundingClientRect();
    for (const { p, sprite } of pinSprites.values()) {
      if (p.cluster || p.importance < 4 || !sprite.visible) continue;
      const at = g.getScreenCoords(p.lat, p.lon, 0), mine = pinBoxes.find(([a, , c, d]) => Math.hypot((a + c) / 2 - at.x, d - at.y) < 3);
      if (!mine) continue;
      const x = (mine[0] + mine[2]) / 2, y = mine[1] + (mine[2] - mine[0]) / 2;
      if (pinBoxes.some(b => b !== mine && b[0] < x + 16 && b[2] > x - 16 && b[1] < y + 16 && b[3] > y - 16)) continue;
      if ([[0, 0], [0, -26], [0, 26], [-26, 0], [26, 0]].every(([dx, dy]) => document.elementFromPoint(x + r.left + dx, y + r.top + dy) === el)) return { id: p.id, x: x + r.left, y: y + r.top };
    }
  });
  let head;
  for (const view of [null, { lat: 30, lng: 78 }, { lat: 38, lng: -90 }, { lat: 5, lng: 20 }, { lat: 35, lng: 115 }]) {
    if (view) { await page.evaluate(v => window.atlas.globe.pointOfView({ ...v, altitude: 0.9 }, 0), view); await page.waitForTimeout(700); }
    if ((head = await findHead())) break;
  }
  if (head) {
    if (!phone) { await page.mouse.move(head.x - 1, head.y); await page.waitForTimeout(300); }
    await (phone ? page.touchscreen.tap(head.x, head.y) : page.mouse.click(head.x, head.y));
  }
  check(head && await soon(id => window.atlas.state.selected === id, head.id), `a map pin's head opens its entry (${head?.id})`);
  await page.click('#d-back');
  await soon(() => document.querySelector('#panel').dataset.card === 'browse');
  await at(-20000);
  check(await page.evaluate(async () => { const { citiesNow, crowdSize } = await import('./app/people.js'); return !citiesNow().length && !crowdSize(); }), 'no people are drawn before the first estimate');
  await at(1600);
  await page.evaluate(() => window.atlas.globe.pointOfView({ lat: 28, lng: 25, altitude: 1.9 }, 0));
  // an entry opened from the list stacks on it, and an entry already under way leaves the date alone
  await soon(() => document.querySelector('#panel').dataset.card === 'browse' && document.querySelector('#d-body .rows button'));
  await page.click('#d-body .rows button');
  const stacked = await soon(() => document.querySelector('#panel').dataset.card === 'record' && document.querySelector('#d-back-label').textContent === 'Back to the list');
  check(stacked && (await now()) === 1600, 'an entry opened from the list names the list on its back button, and one under way leaves the date alone');
  await page.click('#d-back');
  check(await soon(() => document.querySelector('#panel').dataset.card === 'browse'), 'Back to the list returns to it');
  // an entry's page: ⋯ holds Copy link; what was happening then, and everything at its place, are part of it
  await page.evaluate(() => window.atlas.goTo('-0489-battle-of-marathon'));
  await page.waitForSelector('#p-here', { timeout: 30000 });
  await page.click('#p-more');
  check(await page.evaluate(() => !document.querySelector('#p-menu').hidden && !!document.querySelector('#p-menu #p-share')), 'the ⋯ menu on a record holds Copy link');
  check(await page.evaluate(() => { const m = document.querySelector('#p-menu').getBoundingClientRect(), p = document.querySelector('#panel').getBoundingClientRect(); return m.left >= p.left && m.right <= p.right && !!document.querySelector('#p-cite'); }), 'the ⋯ menu is whole, with Copy citation in it');
  await page.keyboard.press('Escape');
  check(await page.evaluate(() => document.querySelector('#p-menu').hidden && document.querySelector('#panel').dataset.card === 'record'), 'Escape closes the ⋯ menu and leaves the record open');
  check(await page.evaluate(() => /Play the story\s*\d+ steps/.test(document.querySelector('#play-seq').innerText) && [...document.querySelectorAll('#panel h3')].some(h => h.textContent === 'Around the same time')), 'an entry says how long its story is and what else was happening');
  await page.click('#p-here');
  check(await soon(() => / from any time$/.test(document.querySelector('.b-head p')?.textContent || '') && document.querySelectorAll('#d-body button[data-id]').length > 1), `an entry lists everything at its place (${await page.evaluate(() => document.querySelector('.b-head').innerText.replace(/\n+/g, ' '))})`);
  await page.click('.b-all');
  // What happened here: right-click Rome (on a phone, a long-press does the same) lists records near it from more than
  // one era, draws the circle searched, and a choice jumps to that record
  if (!phone) {
    await page.evaluate(() => window.atlas.globe.pointOfView({ lat: 41.9, lng: 12.5, altitude: 1.2 }));
    await page.waitForTimeout(600);
    const spot = await page.evaluate(async () => { const { openArea } = await import('./app/drawer.js'), a = openArea(); return { x: (a.left + a.right) / 2, y: (a.top + a.bottom) / 2 }; });
    await page.mouse.click(spot.x, spot.y, { button: 'right' });
    const here = await soon(() => document.querySelector('.b-head h2')?.textContent === 'This place' && / from any time$/.test(document.querySelector('.b-head p').textContent));
    const info = await page.evaluate(() => ({ eras: document.querySelectorAll('#d-body h3').length, rows: document.querySelectorAll('#d-body button[data-id]').length, ring: window.atlas.globe.pathsData().some(x => x.ring) }));
    check(here && info.eras >= 2 && info.rows >= 5 && info.ring && /Rome/.test(await page.evaluate(() => document.querySelector('#d-body').textContent)), `right-click lists what happened at a spot through time (${info.rows} records in ${info.eras} eras)`);
    const id = await page.getAttribute('#d-body button[data-id]', 'data-id');
    await page.click('#d-body button[data-id]');
    check(await soon(id => window.atlas.state.selected === id && document.querySelector('#panel').dataset.card === 'record' && !window.atlas.globe.pathsData().some(x => x.ring && x.color.startsWith('rgba(217')), id), 'choosing one opens that record and clears the circle');
    // Where and when?: a round hides the pins, takes a click on the globe as the place and the strip as the date, then
    // shows the answer's pin and a score
    await page.evaluate(() => window.atlas.startGame());
    const hidden = await soon(() => !document.querySelector('#game').hidden && window.atlas.globe.customLayerData().length === 0);
    await page.mouse.click(spot.x, spot.y);
    await soon(() => !document.querySelector('#game .g-guess').disabled);
    await page.click('#game .g-guess');
    const scored = await soon(() => document.querySelector('#game .g-score b') && window.atlas.globe.customLayerData().length === 1);
    check(hidden && scored, `a game round hides the pins, takes a guess and scores it (${await page.evaluate(() => document.querySelector('#game .g-score b')?.textContent)})`);
    check(await page.evaluate(() => document.querySelector('#panel').dataset.card === 'game' && document.querySelector('#d-body #game') !== null), 'the game is a card in the drawer');
    await page.click('#d-back');
    check(await soon(() => !window.atlas.state.game && document.querySelector('#panel').dataset.card === 'browse'), 'Back to the list leaves the game');
    // Saved: two records saved from their cards play as a tour, and its link carries the stops
    for (const r of ['-0507-classical-athens', '-0489-battle-of-marathon']) {
      await page.evaluate(r => window.atlas.goTo(r), r);
      await page.waitForSelector('#p-mine', { state: 'attached', timeout: 30000 });
      await page.evaluate(() => document.querySelector('#p-mine').click());
    }
    await page.evaluate(() => document.querySelector('#d-close').click());
    await page.click('[data-tab="saved"]');
    await page.click('#mytour .mt-play');
    check(await soon(() => window.atlas.state.tour?.custom && window.atlas.state.tour.stops.length === 2 && location.hash.includes('tour=mine&stops=')), 'two saved records play as a tour, and the address carries them');
    await page.click('#p-close');
    await soon(() => document.body.dataset.player === '0');
    await page.evaluate(() => { localStorage.removeItem('atlas.mytour'); });
  }
  if (phone) {   // in the game the button that goes on is always in sight, and leaving it returns to the date it was started from
    await at(1500);
    await page.evaluate(() => window.atlas.startGame());
    await page.waitForTimeout(800);
    const seen = sel => soon(sel => { const b = document.querySelector(sel); return b && b.getBoundingClientRect().bottom <= document.querySelector('#time').getBoundingClientRect().top; }, sel);
    const asked = await seen('.g-guess');
    await page.touchscreen.tap(195, 220);
    await soon(() => !document.querySelector('.g-guess').disabled);
    await page.click('.g-guess');
    check(asked && await seen('.g-next'), 'the game’s Guess and Next buttons are in sight on a phone');
    await page.click('#d-back');
    check(await soon(() => !window.atlas.state.game && window.atlas.state.t === 1500), 'leaving the game returns to the date it was started from');
  }
  // a tour plays itself in the player: a card a stop, each with its tour note, moving on with no click (here faster)
  const player = () => page.evaluate(() => ({ on: document.body.dataset.player, step: document.querySelector('#step-n').textContent, cards: document.querySelectorAll('.step').length, button: document.querySelector('#play').getAttribute('aria-label') }));
  await page.click('[data-tab="tours"]');
  await at(1500);
  await page.evaluate(() => { window.atlas.state.tourPace = 0.2; window.atlas.startTour('space', 0, true); });
  check(await soon(() => /Tour note/.test(document.querySelector('.step[aria-current="true"]')?.textContent || '') && document.querySelector('#panel').dataset.card === 'record'), 'a tour shows a card for its stop, marked as a tour note, and opens the entry');
  check(await page.evaluate(() => [...document.querySelectorAll('.step')].every(d => d.scrollHeight <= d.clientHeight + 1)), 'no card of the tour is cut off');
  check(await page.waitForFunction(() => { const [, a, b] = document.querySelector('#step-n').textContent.match(/^Stop (\d+) of (\d+)$/) || []; return a && a === b && document.querySelector('#play').getAttribute('aria-label') === 'Play' && window.atlas.state.openRec?.id === window.atlas.state.tour.stops.at(-1); }, null, { timeout: 90000 }).then(() => true, () => false), `a played tour reaches its last stop on its own (${(await player()).step})`);
  await page.evaluate(() => { delete window.atlas.state.tourPace; });
  // an entry's own story plays over the tour, and closing it returns to the stop; closing the tour returns to the list,
  // the date and the tab it was started from
  await page.click('.step[aria-current="true"] .s-more');
  check(await soon(() => window.Sequence.playing && /^Step 1 of/.test(document.querySelector('#step-n').textContent)), 'a stop’s own story plays over the tour');
  await page.click('#p-close');
  check(await soon(() => !window.Sequence.playing && document.body.dataset.player === '1' && /^Stop/.test(document.querySelector('#step-n').textContent)), 'closing it returns to the tour');
  await page.click('#p-close');
  check(await soon(() => document.body.dataset.player === '0' && document.querySelector('#panel').dataset.card === 'browse' && document.querySelector('[data-tab="tours"]').getAttribute('aria-selected') === 'true' && window.atlas.state.t === 1500 && !location.hash.includes('tour=')), 'closing the tour returns to Tours, at the date it was started from');
  // narration: switched on in Tours, it reads each card, and neither a tour nor a story moves on before it has finished
  const step = () => page.evaluate(() => document.querySelector('#step-n').textContent), saying = re => soon(r => new RegExp(r).test(window.__said.join(' ')), re);
  check(await page.evaluate(() => !window.__said.length && document.querySelector('#narrate')?.getAttribute('aria-pressed') === 'false' && !document.querySelector('#narrate').hidden), 'narration is offered in Tours, and is off until asked for');
  await page.click('#narrate');
  await page.evaluate(() => { window.atlas.state.tourPace = 0.01; window.atlas.startTour('africa', 0, true); });
  check(await saying('^Kingdom of Aksum\\. In northern Ethiopia'), 'a tour is read aloud');
  await page.waitForTimeout(1500);
  check(/^Stop 1 /.test(await step()), 'the tour waits for the voice');
  await page.evaluate(() => window.__spoken());
  check(await saying('Ghana Empire\\.') && /^Stop 2 /.test(await step()), 'and goes on when it has finished');
  await page.click('#play');
  await page.evaluate(() => { window.__said.length = 0; window.__spoken(); });
  await page.waitForTimeout(1200);
  check(/^Stop 2 /.test(await step()) && await page.evaluate(() => !window.__said.length), 'pausing the tour quiets it');
  await page.click('.step[aria-current="true"] .s-more');
  // the caption comes from the entry itself, so rewriting the entry does not break the check
  const opening = JSON.parse(fs.readFileSync(new URL('../../atlas/records/0300-ghana-empire.json', import.meta.url), 'utf8')).animation.beats[0].caption;
  check(await saying('^' + opening.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'a story is read aloud');
  await page.waitForTimeout(12000);
  check(/^Step 1 /.test(await step()), 'the story waits for the voice');
  await page.evaluate(() => window.__spoken());
  check(await soon(() => /^Step 2 /.test(document.querySelector('#step-n').textContent)), 'and goes on when it has finished');
  await page.click('#p-voice');
  check(await page.evaluate(() => document.querySelector('#p-voice').getAttribute('aria-pressed') === 'false' && localStorage.getItem('atlas.narration') === '0'), 'the player’s button turns narration off, and it is remembered');
  await page.evaluate(() => { delete window.atlas.state.tourPace; });
  await page.click('#p-close');
  await soon(() => document.body.dataset.player === '1');
  await page.click('#p-close');
  await soon(() => document.body.dataset.player === '0');
  await page.fill('#q', 'world war 2');
  check(await soon(() => / for “world war 2”$/.test(document.querySelector('.b-head h2')?.textContent || '') && document.querySelectorAll('#d-body .rows button[data-id]').length > 0), 'searching "world war 2" returns a result');
  await page.press('#q', 'Enter');
  await page.waitForTimeout(600);
  check(await page.evaluate(() => document.querySelector('#panel').dataset.card === 'record' && !document.querySelector('#panel').hidden && window.atlas.state.selected === '1939-world-war-ii'), 'Enter opens the best match, World War II, and it stays open');
  await page.click('#d-back');
  check(await soon(() => document.querySelector('#panel').dataset.card === 'browse' && document.querySelectorAll('#d-body .rows button').length > 0 && document.querySelector('#q').value === 'world war 2'), 'back from a search result returns to the results, still typed in the field');
  await page.click('#search-clear');
  check(await soon(() => document.querySelector('#q').value === '' && / in view$/.test(document.querySelector('.b-head h2')?.textContent || '')), 'clearing the search brings back the list of what is in view');
  // following the causes: from the First World War back to a cause, on by another branch, and home again
  await at(1914);
  await page.evaluate(() => window.atlas.goTo('1914-world-war-i'));
  await page.waitForSelector('.p-chain[data-dir="-1"]', { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.click('.p-chain[data-dir="-1"]');
  const chained = () => page.evaluate(() => ({ ...window.atlas.state.chain, open: window.atlas.state.openRec?.id, step: document.querySelector('#step-n').textContent }));
  check(await soon(() => { const c = window.atlas.state.chain, id = window.atlas.state.openRec?.id; return c && c.ids[c.ids.indexOf('1914-world-war-i') - 1] === id && /^1914|Led to World War I/.test(document.querySelector('.step[aria-current="true"] .s-tag')?.textContent || '') && location.hash.includes('chain='); }), `"Why did it happen?" opens a cause and says how it led there (${(await chained()).step})`);
  const cause = await chained();
  await page.click('#p-extra nav button');
  check(await soon(c => window.atlas.state.chain.ids.includes('1914-world-war-i') && window.atlas.state.openRec?.id !== c, cause.open), 'another cause takes the chain that way');
  await page.click('#p-next');
  await page.click('#p-next');
  check(await soon(() => { const c = window.atlas.state.chain; return window.atlas.state.openRec?.id === c.ids[c.ids.indexOf('1914-world-war-i') + 1]; }), '› goes through the war to what it led to');
  const link = page.url();
  await page.evaluate(() => { window.__said.length = 0; });
  await page.click('#p-voice');
  check(await saying('After World War I:') && await page.isVisible('#p-prev'), 'narration reads a step of the chain, and ‹ stays at hand');
  await page.click('#p-voice');
  await page.click('#p-close');
  check(await soon(() => document.body.dataset.player === '0' && !window.atlas.state.chain && window.atlas.state.openRec?.id === '1914-world-war-i' && !location.hash.includes('chain=')), 'closing the causes returns to the entry they were opened from');
  {
    const other = await ctx.newPage();
    await other.goto(link);
    check(await other.waitForFunction(() => { const c = window.atlas?.state.chain; return c && c.from === '1914-world-war-i' && window.atlas.state.openRec?.id === c.ids[c.ids.indexOf(c.from) + 1]; }, null, { timeout: 60000 }).then(() => true, () => false), 'a link to a step of a chain opens at that step');
    await other.close();
  }
  await page.click('#d-back');
  // a story: its steps are cards in the strip's place; closing it, by ✕ or by Back, returns to the date, the view and
  // the place in the entry where it was started
  await at(-499);
  await page.evaluate(() => window.atlas.goTo('-0507-classical-athens'));
  await page.waitForSelector('#play-seq', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(1500);
  const was = await page.evaluate(() => { document.querySelector('#d-body').scrollTop = 400; const v = window.atlas.globe.pointOfView(); document.querySelector('#play-seq').click(); return v; });
  await soon(() => window.Sequence.playing);
  const told = await player();
  check(told.cards >= 5 && told.step === `Step 1 of ${told.cards}` && told.button === 'Pause', `a story opens as cards (${told.step})`);
  await page.click('#p-next');
  await page.click('#p-next');
  const third = await player();
  check(/^Step [34] /.test(third.step) && third.button === 'Play', `› moves on a step and waits there (${third.step})`);
  await page.waitForTimeout(1200);
  const row = await page.locator('#steps').boundingBox(), on = { x: row.x + row.width / 2, y: row.y + 50 };
  if (phone) await (await ctx.newCDPSession(page)).send('Input.synthesizeScrollGesture', { ...on, xDistance: -240, yDistance: 0, speed: 900 });
  else { await page.mouse.move(on.x, on.y); await page.mouse.wheel(470, 0); }
  const n = +third.step.match(/\d+/)[0] + 1;
  check(await soon(n => document.querySelector('#step-n').textContent.startsWith(`Step ${n} `) && window.Sequence.beat === n - 1, n), `swiping the cards goes to the next step (${(await player()).step})`);
  const home = async how => { check(await soon(v => { const g = window.atlas.globe.pointOfView(); return document.body.dataset.player === '0' && !window.Sequence.playing && window.atlas.state.t === -499 && document.querySelector('#panel').dataset.card === 'record' && document.querySelector('#d-body').scrollTop === 400 && Math.abs(g.lat - v.lat) < 1 && Math.abs(g.altitude - v.altitude) < 0.05; }, was), `${how} a story returns to where it was started`); };
  await page.click('#p-close');
  await home('closing');
  await page.evaluate(() => document.querySelector('#play-seq').click());
  await soon(() => window.Sequence.playing);
  await page.goBack();
  await home('Back from');
  // opening something else while a story plays puts the player away
  await page.evaluate(() => document.querySelector('#play-seq').click());
  await soon(() => window.Sequence.playing);
  await page.evaluate(() => window.atlas.goTo('place-rome'));
  check(await soon(() => !window.Sequence.playing && document.body.dataset.player === '0' && window.atlas.state.selected === 'place-rome'), 'opening another entry ends the story');
  await page.click('#d-back');
  // close up the sharper imagery arrives a strip at a time; the resting globe is drawn, at full sharpness, however slow the machine
  await at(1500);
  const sharper = await soon(() => {
    const g = window.atlas.globe, v = g.pointOfView(); let on = false;
    if (Math.abs(v.altitude - 0.6) + Math.abs(v.lat - 28) + Math.abs(v.lng - 25) > 0.1) { g.pointOfView({ lat: 28, lng: 25, altitude: 0.6 }, 0); return false; }   // going back may still be flying to the view before
    window.atlas.globe.scene().traverse(o => { const u = o.material?.uniforms; if (u?.detailBounds?.value.z > 0 && u.detailMix.value > 0.5) on = true; });
    return on;
  });
  const rested = await soon(() => !window.Space.pace.moving);
  await page.waitForTimeout(600);
  const light = await page.evaluate(async shot => {   // how bright the middle of the picture is: the Sahara
    const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob()), c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d');
    g.drawImage(im, 0, 0);
    const p = window.atlas.globe.getScreenCoords(28, 25, 0), k = im.width / innerWidth, d = g.getImageData(p.x * k - 10, p.y * k - 10, 20, 20).data;
    return d.reduce((sum, v, i) => sum + (i % 4 < 3 ? v : 0), 0) / 1200;
  }, (await page.screenshot()).toString('base64'));
  check(sharper && rested && light > 60, `close up the globe is drawn with its sharper imagery (brightness ${Math.round(light)})`);
  // in deep time a story's names ride the plates with their places, instead of staying at today's position behind the globe
  await page.evaluate(() => window.atlas.goTo('species-lystrosaurus'));
  await page.waitForSelector('#play-seq', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('#play-seq').click());
  check(await soon(() => {   // names are the sprites that sit just above their point (sequence.js, tag)
    const g = window.atlas.globe; let seen = false;
    g.scene().traverseVisible(o => { if (o.isSprite && o.renderOrder === 9 && o.center.y === -0.35) seen ||= g.toGeoCoords(o.getWorldPosition(o.position.clone())).lat < -45; });
    return window.Sequence.playing && window.atlas.state.t < -2e8 && seen;
  }), 'a story 250 million years back names its place where the plates had carried it');
  await page.click('#p-close');
  await soon(() => document.body.dataset.player === '0');
  await page.click('#d-back');
  // a story from before the Earth formed plays among gas and stars, and the globe is back when the story closes
  const globeShown = shown => soon(shown => { let on = null; window.atlas.globe.scene().traverse(o => { if (o.material?.uniforms?.iceSouth && o.material.uniforms.there) on = o.visible && o.material.uniforms.there.value === 1; }); return on === shown; }, shown);
  await page.evaluate(() => window.atlas.goTo('-13800my-big-bang-and-origin-of-the-universe'));
  await page.waitForSelector('#play-seq', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(1500);
  const earthFirst = await globeShown(true);
  await page.evaluate(() => document.querySelector('#play-seq').click());
  check(earthFirst && await soon(() => window.Sequence.playing && window.atlas.state.t < -1.3e10) && await globeShown(false), 'the Big Bang plays with no Earth in view');
  await page.click('#p-close');
  check(await soon(() => document.body.dataset.player === '0') && await globeShown(true), 'closing it brings the Earth back');
  await page.click('#d-back');
  // a Snowball Earth's ice is gone on the date the glaciation ended
  const ice = [];
  for (const ma of [663, 662, 636, 635]) {
    await at(-ma * 1e6);
    await page.waitForTimeout(300);
    ice.push(await page.evaluate(() => { let lat; window.atlas.globe.scene().traverse(o => { lat = o.material?.uniforms?.iceLat?.value ?? lat; }); return lat; }));
  }
  check(ice[0] < 10 && ice[1] === 90 && ice[2] < 10 && ice[3] === 90, `the ice goes when each Snowball Earth ends (drawn poleward of ${ice.join(', ')} degrees)`);

  // the address bar follows the date 0.4 s later: goto would take that write for its own navigation, and the reload would
  // then open the old address
  await soon(() => location.hash.startsWith('#t=-635000000'));
  await page.goto(`${BASE}#t=1945&l=modern&r=${id}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready().catch(() => {});
  check(await soon(id => { const s = window.atlas.state; return s.t === 1945 && s.selected === id && !document.querySelector('#panel').hidden; }, id),
    'a #t=1945&l=modern&r=… link, as older links are, restores date and record');

  // a new visit with no link returns to where the visitor left
  await at(1066);
  await page.waitForTimeout(800);
  const again = await ctx.newPage();
  again.on('pageerror', e => pageErrors.push(String(e.stack || e).slice(0, 400)));
  await again.goto(BASE, { waitUntil: 'domcontentloaded' });
  await again.waitForFunction(() => document.querySelector('#loading')?.classList.contains('gone') && window.atlas?.state.pins.length, null, { timeout: 90000 }).catch(() => {});
  const back = await again.waitForFunction(() => { const s = window.atlas.state; return Math.abs(s.t - 1066) < 1; }, null, { timeout: 15000 }).then(() => true, () => false);
  check(back, `a new visit with no link returns to the last date (${await again.evaluate(() => window.atlas.state.t)})`);
  await again.close();

  const errs = [...pageErrors, ...await page.evaluate(() => window.__errs || [])];
  check(errs.length === 0, `no page errors${errs.length ? ':\n      ' + errs.join('\n      ') : ''}`);
  await ctx.close();
}

try {
  const only = process.argv[3]; // "desktop" or "phone" runs just that one, so the two can run side by side
  if (only !== 'phone') await run('desktop 1440×900', { viewport: { width: 1440, height: 900 } });
  if (only !== 'desktop') await run('phone (iPhone 13)', { ...devices['iPhone 13'] }, BUDGET.firstLoadPhone);
} finally { await browser.close(); server.close(); }
if (fails.length) { console.error(`\n${fails.length} smoke check(s) failed`); process.exit(1); }
console.log('\nsmoke test passed');
