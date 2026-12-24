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
  // a first visit opens Home in the drawer, with no dialog in the way: the film, tours, the game, and what's new
  check(await soon(() => document.querySelector('#panel').dataset.card === 'home' && document.querySelectorAll('#d-body .home .w-choice').length >= 3), 'a first visit opens Home in the drawer');
  const recent = await page.evaluate(() => document.querySelectorAll('#d-body .w-recent button[data-id]').length);
  check(recent > 0, `Home names recently added records (${recent})`);
  check(await page.evaluate(() => !document.querySelector('dialog[open]')), 'no dialog stands in the way on a first visit');
  await page.click('#d-close');
  check(await soon(() => document.querySelector('#panel').hidden), 'closing Home leaves the globe');
  await page.click('#home-btn');
  check(await soon(() => document.querySelector('#panel').dataset.card === 'home'), 'the app’s name opens Home');
  await page.keyboard.press('Escape');
  check(await soon(() => document.querySelector('#panel').hidden), 'Escape closes Home');
  // a filter in force shows as a chip under the search, and its ✕ clears it
  await page.evaluate(() => { document.querySelector('#f-regions [data-k="europe"]').click(); });
  check(await soon(() => !document.querySelector('#filters').hidden && /Europe/.test(document.querySelector('#filters').textContent)), `a region filter shows as a chip (${await page.evaluate(() => document.querySelector('#filters').textContent)})`);
  await page.click('#filters .f-clear');
  check(await soon(() => document.querySelector('#filters').hidden && window.atlas.state.regions.size === 0), 'the chip’s ✕ clears the filter');
  await page.mouse.move(200, 300);
  check(await soon(() => window.atlas.state.pins.filter(p => p.summary).length > 2000), 'tooltip teasers arrive at the first pointer move');

  // a full record with sources: chosen from the data, so the test does not depend on one record's id
  const id = await page.evaluate(() => window.atlas.state.pins.find(p => !p.outline && p.importance === 5 && p.lat != null && !p.global)?.id);
  check(!!id, `a full importance-5 record exists (${id})`);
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
  // one Escape closes one thing: the speed menu over an open record closes, and the record stays (desktop: on a
  // phone the record sheet covers the time console)
  if (!(await page.isVisible('#search-open'))) {
    await page.click('#more-btn');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    check(await page.evaluate(() => document.querySelector('#time-menu').hidden && !document.querySelector('#panel').hidden), 'Escape closes the speed menu and leaves the record open');
  }
  await page.waitForFunction(id => location.hash.includes(`r=${id}`), id, { timeout: 5000 }).catch(() => {});
  await page.goBack();
  check(await soon(() => document.querySelector('#panel').hidden && !window.atlas.state.selected), 'Back closes the record');

  const phone = await page.isVisible('#search-open');
  if (phone) {   // the one-row phone header, with the legend as a sheet from the bottom
    const row = await page.evaluate(() => document.querySelector('.brand').getBoundingClientRect().height);
    check(row <= 48, `the phone header is one row (${row}px tall)`);
    await page.click('#layers-btn');
    check(await soon(() => { const d = document.querySelector('#panel'), t = document.querySelector('#time').getBoundingClientRect();
      return !d.hidden && d.dataset.card === 'layers' && d.querySelector('#f-regions') && d.getBoundingClientRect().bottom <= t.top + 6; }),
      'Layers opens in the drawer, which stands on the time console rather than covering it');
    await page.keyboard.press('Escape');
    check(await soon(() => document.querySelector('#panel').hidden), 'Escape closes the drawer');
    const under = await page.evaluate(async () => {
      const { labelBoxes } = await import('./app/pins.js'), h = document.querySelector('#masthead > div:first-child').getBoundingClientRect();
      return labelBoxes.filter(([a, b, c, d]) => a < h.right && c > h.left && b < h.bottom && d > h.top).length;
    });
    check(under === 0, `no pin name draws beneath the phone header (${under})`);
    const console_ = await page.evaluate(() => document.querySelector('#time').getBoundingClientRect().height);
    check(console_ <= 128, `the phone time console is no taller than 128 px (${console_}px)`);   // 120, plus the row of era names
    const small = await page.evaluate(() => [...document.querySelectorAll('button, [role=tab]')].filter(b => {
      const r = b.getBoundingClientRect();
      return r.width && r.height && r.bottom > 0 && r.top < innerHeight && getComputedStyle(b).visibility !== 'hidden' && !b.classList.contains('mark') && !b.classList.contains('lm') && (r.width < 40 || r.height < 40);
    }).map(b => `${b.id || b.className || b.textContent.trim().slice(0, 16)} ${Math.round(b.getBoundingClientRect().width)}×${Math.round(b.getBoundingClientRect().height)}`));
    check(small.length === 0, `no visible button on the phone is under 40 px${small.length ? ': ' + small.join(', ') : ''}`);
    const ruler = await page.evaluate(() => document.querySelector('#ruler').getBoundingClientRect().height);
    check(ruler >= 40, `the phone clock's ruler is at least 40 px tall (${ruler}px)`);
  }
  // the clock's own zoom: at 500 BCE the ruler runs to today, the date about a third of the way in, and every era
  // name it shows is whole
  const own = await page.evaluate(async () => {
    const { range } = await import('./app/time.js'), s = window.atlas.state, { from, to } = range();
    const cut = [...document.querySelectorAll('#eras [data-name]')].filter(e => e.textContent && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent);
    return { from, to, x: (s.t - from) / (to - from), cut, today: document.querySelector('#ticks span.r')?.textContent };
  });
  check(own.to >= new Date().getUTCFullYear() - 1 && own.x > 0.25 && own.x < 0.4 && own.today === 'today', `at 500 BCE the ruler runs to today with the date a third of the way in (${Math.round(own.from)} to ${Math.round(own.to)})`);
  check(own.cut.length === 0, `no era name on the clock is cut off (${own.cut.join(', ')})`);
  // the time window on the track matches the "within N years" text
  const win = await page.evaluate(async () => {
    const { band } = await import('./app/timebar.js'), { range } = await import('./app/time.js'), { from, to } = range();
    const text = document.querySelector('#now small').textContent, n = +(text.match(/within ([\d,]+) years/)?.[1] || '0').replace(/,/g, '');
    return { text, ok: !!band && n > 0 && Math.abs((band.z - band.a) - (2 * n / (to - from)) * band.w) <= Math.max(2, 0.03 * (band.z - band.a)) };
  });
  check(win.ok, `the band on the track matches the time window (${win.text})`);
  // at 1944, seen from the Pacific, a cue points to where most records are, and one click turns the globe there
  await page.evaluate(() => { window.atlas.state.t = 1944; window.atlas.setLevel(5); window.atlas.globe.pointOfView({ lat: -10, lng: -130, altitude: 2.4 }, 0); });
  const cued = await soon(() => !document.querySelector('#cue').hidden);
  check(cued, `a cue points to history out of view (${await page.evaluate(() => document.querySelector('#cue').textContent)})`);
  if (cued) {
    await page.click('#cue');
    await page.waitForTimeout(2500);
    const seen = await page.evaluate(async () => { const { pinsSeen } = await import('./app/pins.js'); return [pinsSeen.facing, pinsSeen.shown]; });
    check(seen[0] >= seen[1] / 4, `one click brings the pins into view (${seen[0]} of ${seen[1]} face the camera)`);
  }
  await page.evaluate(() => { window.atlas.state.t = -499; window.atlas.setLevel(4); });
  // region and kind filters: Oceania and person leave only matching pins
  const only = await page.evaluate(async () => {
    const s = window.atlas.state, { pinSprites } = await import('./app/pins.js'), { domainOn } = await import('./app/time.js');
    document.querySelector('#f-regions [data-k="oceania"]').click();
    document.querySelector('#f-kinds [data-k="person"]').click();
    const matching = s.pins.filter(domainOn), bad = matching.filter(p => p.region !== 'oceania' || p.kind !== 'person').length;
    const one = matching.find(p => p.lat != null && p.start > 1500);   // go to one of them, so the globe has some to show
    if (one) { s.t = one.start; window.atlas.setLevel(5); }
    await new Promise(r => setTimeout(r, 800));
    const recs = [...pinSprites.values()].flatMap(e => e.p.cluster || [e.p]), wrong = recs.filter(p => p.region !== 'oceania' || p.kind !== 'person').length;
    document.querySelector('#f-regions [data-k="oceania"]').click(); document.querySelector('#f-kinds [data-k="person"]').click();
    s.t = -499; window.atlas.setLevel(4);
    return { matching: matching.length, bad, shown: recs.length, wrong };
  });
  check(only.matching > 0 && only.bad === 0 && only.shown > 0 && only.wrong === 0, `choosing Oceania and person leaves only matching pins (${only.matching} records; ${only.shown} on the globe, ${only.wrong} not matching)`);
  // the clock: a drag moves the date by a share of its distance to today, and the ruler follows; a drag past today
  // bounces; the wheel zooms about the date; the arrow keys step it
  const rb = await page.evaluate(() => { window.atlas.state.t = -499; window.atlas.autoZoom(); const r = document.querySelector('#ruler').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
  await page.mouse.move(rb.x, rb.y); await page.mouse.down(); await page.mouse.move(rb.x - rb.w * 0.4, rb.y, { steps: 8 }); await page.mouse.up();
  const dragged = await page.evaluate(() => ({ t: window.atlas.state.t, span: window.atlas.state.span }));
  check(dragged.t > 500 && dragged.t < 1600 && dragged.span < 2500, `dragging the ruler left moves toward today, and the ruler narrows (to ${Math.round(dragged.t)}, ${Math.round(dragged.span)} years wide)`);
  await page.mouse.move(rb.x - rb.w * 0.4, rb.y); await page.mouse.down(); await page.mouse.move(rb.x + rb.w * 0.4, rb.y, { steps: 8 }); await page.mouse.up();
  const earlier = await page.evaluate(() => window.atlas.state.t);
  check(earlier < -3000, `the same drag to the right goes back further than it came (to ${Math.round(earlier)})`);
  await page.evaluate(() => { window.atlas.state.t = 1900; window.atlas.autoZoom();
    const box = document.querySelector('#time');
    window.__edge = false;
    new MutationObserver(() => { if (box.classList.contains('edge-now')) window.__edge = true; }).observe(box, { attributes: true, attributeFilter: ['class'] }); });
  await page.mouse.move(rb.x + rb.w * 0.4, rb.y); await page.mouse.down();
  await page.mouse.move(rb.x - rb.w * 0.45, rb.y, { steps: 10 });
  const edge = await page.evaluate(() => window.__edge);
  await page.mouse.move(rb.x - rb.w * 0.48, rb.y, { steps: 2 }); await page.mouse.up();
  check(edge && await page.evaluate(() => window.atlas.state.t === new Date().getUTCFullYear()), 'a drag past today stops at today with a bounce');
  await page.evaluate(() => { window.atlas.state.t = 1066; window.atlas.autoZoom(); });
  const before = await page.evaluate(() => window.atlas.state.span);
  await page.mouse.move(rb.x, rb.y); await page.mouse.wheel(0, -200); await page.waitForTimeout(100);
  const zoomed = await page.evaluate(() => ({ span: window.atlas.state.span, t: window.atlas.state.t }));
  check(zoomed.span < before * 0.85 && zoomed.t === 1066, `the wheel zooms the ruler in about the date (${Math.round(before)} to ${Math.round(zoomed.span)} years)`);
  await page.focus('#ruler');
  await page.keyboard.press('ArrowRight');
  check(await page.evaluate(z => Math.abs(window.atlas.state.t - 1066 - z.span / 100) < 1, zoomed), 'an arrow key steps the date by 1% of the ruler');
  // zoomed out to deep time, the eons and periods show along the ruler, and a click on one zooms to it
  await page.evaluate(() => { window.atlas.state.t = -1.5e8; window.atlas.setSpan(6e8); });
  const eras = await page.evaluate(() => [...document.querySelectorAll('#eras [data-name]')].map(b => b.dataset.name));
  check(eras.includes('Jurassic') && eras.includes('Cretaceous'), `the ruler shows the periods in deep time (${eras.join(', ')})`);
  if (!phone) {   // on a phone the bands are labels only
    await page.click('#eras button[data-name="Jurassic"]');
    check(await page.evaluate(() => { const s = window.atlas.state; return s.t > -2.02e8 && s.t < -1.45e8 && s.span < 1e8; }), 'a click on the Jurassic zooms the ruler to it');
  }
  // zoomed in to human history, the ruler names its eras
  await page.evaluate(() => { window.atlas.state.t = -499; window.atlas.setLevel(4); });
  const hist = await page.evaluate(() => [...document.querySelectorAll('#eras [data-name]')].map(b => b.dataset.name));
  check(hist.includes('Bronze Age') && hist.includes('Classical antiquity'), `the ruler names the eras of human history (${hist.join(', ')})`);
  // the date opens "go to": a typed year goes there, zooming out when the ruler doesn't reach it
  await page.click('#now');
  await page.fill('#jump-year', '1066');
  await page.keyboard.press('Enter');
  check(await page.evaluate(() => window.atlas.state.t === 1066 && document.querySelector('#jump').hidden), 'typing 1066 in "go to" goes to 1066');
  await page.click('#now');
  await page.click('#jump-eras button[data-i="9"]');
  check(await page.evaluate(() => window.atlas.state.t === new Date().getUTCFullYear() && window.atlas.state.level === 5 && window.atlas.state.zoomK === 1), 'the Today shortcut goes to today on the Modern zoom');
  await page.evaluate(() => { window.atlas.setLevel(4); window.atlas.state.t = -499; window.atlas.setLevel(4); });
  // speed is chosen from a menu (on a phone, the "more" menu)
  await page.click('#more-btn');
  await page.click('#speeds button[data-s="2"]');
  await page.click('#more-btn');
  check(await page.evaluate(() => document.querySelector('#speeds button[aria-pressed="true"]')?.dataset.s === '2'), 'a speed can be chosen from the menu');
  await page.click('#more-btn');
  // This moment: at 1500, Earth's vital signs (no known genera), then the top records of at least six regions; it
  // follows the clock
  await page.evaluate(() => { window.atlas.setLevel(5); window.atlas.state.t = 1500; window.atlas.setLevel(5); });
  await page.click('#more-btn'); await page.click('#m-moment');
  await soon(() => document.querySelector('#panel').dataset.card === 'list' && document.querySelectorAll('#d-body .m-vitals .v-row').length > 0);
  const world = await page.evaluate(() => ({ title: document.querySelector('#d-body .d-title')?.textContent, regions: [...document.querySelectorAll('#d-body .d-list > h3')].filter(h => h.textContent !== 'Planet-wide').length, vitals: [...document.querySelectorAll('#d-body .v-row span')].map(s => s.textContent) }));
  check(world.title === 'The world in 1500 CE' && world.regions >= 6 && world.vitals.length >= 3 && !world.vitals.some(t => /genera/i.test(t)), `This moment at 1500 shows Earth (${world.vitals.join(', ')}) and records from ${world.regions} regions`);
  await page.evaluate(() => { window.atlas.state.t = 1600; window.atlas.setLevel(5); });
  check(await soon(() => document.querySelector('#d-body .d-title')?.textContent === 'The world in 1600 CE'), 'This moment follows the clock');
  // a record opened from it stacks on it: the drawer's back button names it, the record ends with the next in the
  // list, and Back returns to it
  const ids = await page.evaluate(() => [...document.querySelectorAll('#d-body ul.rows')[0].querySelectorAll('button[data-id]')].map(b => b.dataset.id));
  await page.click('#d-body button[data-id]');
  const stacked = await soon(() => document.querySelector('#panel').dataset.card === 'record' && /This moment/.test(document.querySelector('#d-back-label').textContent) && !document.querySelector('#d-back').hidden);
  if (ids.length > 1) {
    await soon(() => document.querySelector('#p-next'));
    await page.evaluate(() => document.querySelector('#p-next').click());
    check(await soon(id => window.atlas.state.selected === id && /This moment/.test(document.querySelector('#d-back-label').textContent), ids[1]), 'Next in this list opens the next record, and its back button still names the list');
  }
  await page.goBack();
  check(stacked && await soon(() => document.querySelector('#panel').dataset.card === 'list' && /The world in/.test(document.querySelector('#d-body .d-title')?.textContent)),
    'a record opened from a list shows ‹ the list, and Back returns to the list');
  await page.click('#d-close');
  // a record's actions: This moment and This place open their cards on top of it, and ⋯ holds Copy link
  await page.evaluate(() => window.atlas.goTo('-0489-battle-of-marathon'));
  await page.waitForSelector('#p-here', { timeout: 30000 });
  await page.click('#p-more');
  check(await page.evaluate(() => !document.querySelector('#p-menu').hidden && !!document.querySelector('#p-menu #p-share')), 'the ⋯ menu on a record holds Copy link');
  await page.keyboard.press('Escape');
  check(await page.evaluate(() => document.querySelector('#p-menu').hidden && document.querySelector('#panel').dataset.card === 'record'), 'Escape closes the ⋯ menu and leaves the record open');
  await page.click('#p-moment');
  check(await soon(() => document.querySelector('#d-body .d-title')?.textContent === 'The world in 490 BCE'), 'a record’s This moment opens the world at its date');
  await page.click('#d-back');
  await page.waitForSelector('#p-here');
  await page.click('#p-here');
  const place = await soon(() => / through time$/.test(document.querySelector('#d-body .d-title')?.textContent || '') && document.querySelectorAll('#d-body button[data-id]').length > 1);
  check(place, `a record’s This place lists that place through time (${await page.evaluate(() => document.querySelector('#d-body .d-title')?.textContent)})`);
  await page.click('#d-close');
  // What happened here: right-click Rome (on a phone, a long-press does the same) lists records near it from more than
  // one era, draws the circle searched, and a choice jumps to that record
  if (!phone) {
    await page.evaluate(() => window.atlas.globe.pointOfView({ lat: 41.9, lng: 12.5, altitude: 1.2 }));
    await page.waitForTimeout(600);
    const vp = page.viewportSize();
    await page.mouse.click(vp.width / 2, vp.height / 2, { button: 'right' });
    const here = await soon(() => document.querySelector('#d-body .d-title')?.textContent === 'This place through time' && !document.querySelector('#panel').hidden);
    const info = await page.evaluate(() => ({ eras: document.querySelectorAll('#d-body h3').length, rows: document.querySelectorAll('#d-body button[data-id]').length, ring: window.atlas.globe.pathsData().some(x => x.ring) }));
    check(here && info.eras >= 2 && info.rows >= 5 && info.ring, `right-click lists what happened at a spot through time (${info.rows} records in ${info.eras} eras)`);
    const id = await page.getAttribute('#d-body button[data-id]', 'data-id');
    await page.click('#d-body button[data-id]');
    check(await soon(id => window.atlas.state.selected === id && document.querySelector('#panel').dataset.card === 'record' && !window.atlas.globe.pathsData().some(x => x.ring && x.color.startsWith('rgba(217')), id), 'choosing one opens that record and clears the circle');
    await page.evaluate(() => document.querySelector('.p-close')?.click());
    // Where and when?: a round hides the pins, takes a click on the globe as the place and the time bar as the date, then
    // shows the answer's pin and a score
    await page.evaluate(() => window.atlas.startGame());
    const hidden = await soon(() => !document.querySelector('#game').hidden && window.atlas.globe.customLayerData().length === 0);
    await page.mouse.click(vp.width / 2, vp.height * 0.4);
    await soon(() => !document.querySelector('#game .g-guess').disabled);
    await page.click('#game .g-guess');
    const scored = await soon(() => document.querySelector('#game .g-score b') && window.atlas.globe.customLayerData().length === 1);
    check(hidden && scored, `a game round hides the pins, takes a guess and scores it (${await page.evaluate(() => document.querySelector('#game .g-score b')?.textContent)})`);
    check(await page.evaluate(() => document.querySelector('#panel').dataset.card === 'game' && document.querySelector('#d-body #game') !== null), 'the game is a card in the drawer');
    await page.click('#d-close');
    check(await soon(() => !window.atlas.state.game && document.querySelector('#panel').hidden), 'closing the drawer leaves the game');
    // Saved: two records saved from their cards play as a tour, and its link carries the stops
    for (const r of ['-0507-classical-athens', '-0489-battle-of-marathon']) {
      await page.evaluate(r => window.atlas.goTo(r), r);
      await page.waitForSelector('#p-mine', { state: 'attached', timeout: 30000 });
      await page.evaluate(() => document.querySelector('#p-mine').click());
    }
    await page.evaluate(() => document.querySelector('.p-close')?.click());
    await page.click('#mine .pw-pill');
    await page.click('#mytour .mt-play');
    check(await soon(() => window.atlas.state.tour?.custom && window.atlas.state.tour.stops.length === 2 && location.hash.includes('tour=mine&stops=')), 'two saved records play as a tour, and the address carries them');
    await page.evaluate(() => { document.querySelector('.p-close')?.click(); localStorage.removeItem('atlas.mytour'); });
  }
  // a tour plays itself: each stop opens with its tour note, its sequence plays, then the next stop, with no click
  // (here the holds are shortened and each sequence is skipped to its last beat)
  await page.evaluate(() => { window.atlas.state.tourPace = 0.05; window.atlas.startTour('space', 0, true); });
  check(await soon(() => /^Tour note/.test(document.querySelector('#panel .tour-line')?.textContent || '')), 'a tour stop shows its editorial line, marked as a tour note');
  const toured = await page.waitForFunction(() => {
    const s = window.atlas.state;
    if (window.Sequence.playing && window.__skipped !== window.Sequence.recordId) { window.__skipped = window.Sequence.recordId; window.Sequence.goTo(999); }   // once per sequence
    return s.tour && s.tour.i === s.tour.stops.length - 1 && !window.atlas.tourPlaying() && s.openRec?.id === s.tour.stops.at(-1);
  }, null, { timeout: 180000, polling: 500 }).then(() => true, () => false);
  check(toured, `a played tour reaches its last stop on its own (${await page.evaluate(() => `${window.atlas.state.tour?.i + 1} of ${window.atlas.state.tour?.stops.length}`)})`);
  await page.evaluate(() => { delete window.atlas.state.tourPace; });
  // the story player shows the tour and where it is; ✕ leaves the tour and keeps the record it stopped on
  const bar = await page.evaluate(() => ({ shown: !document.querySelector('#seqbar').hidden, title: document.querySelector('#seq-title').textContent, n: window.atlas.state.tour?.stops.length }));
  check(bar.shown && bar.title.endsWith(`${bar.n} of ${bar.n}`), `the story player shows the tour and its stop (${bar.title})`);
  await page.click('#seq-stop');
  check(await soon(() => !window.atlas.state.tour && document.querySelector('#seqbar').hidden && document.querySelector('#panel').dataset.card === 'record' && !location.hash.includes('tour=')), '✕ on the player leaves the tour and keeps its last record open');
  if (await page.isVisible('#panel .p-close')) await page.click('#panel .p-close');
  if (phone) await page.click('#search-open');
  await page.fill('#q', 'world war 2');
  check(await soon(() => document.querySelector('#panel').dataset.card === 'search' && document.querySelectorAll('#d-body .results button[data-id]').length > 0), 'searching "world war 2" returns a result');
  await page.click('#d-body .results button[data-id]');
  await soon(() => document.querySelector('#panel').dataset.card === 'record');
  await page.click('#d-back');
  check(await soon(() => document.querySelector('#panel').dataset.card === 'search' && document.querySelector('#q').value === 'world war 2'), 'back from a search result returns to the results, still typed in the field');
  await page.click('#d-close');

  await page.goto(`${BASE}#t=1945&l=modern&r=${id}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ready().catch(() => {});
  check(await soon(id => { const s = window.atlas.state; return s.t === 1945 && s.level === 5 && s.selected === id && !document.querySelector('#panel').hidden; }, id),
    'a #t=1945&l=modern&r=… link restores date, scale and record');

  // a new visit with no link returns to where the visitor left
  await page.evaluate(() => { window.atlas.setLevel(4); window.atlas.state.t = 1066; window.atlas.setLevel(4); });
  await page.waitForTimeout(800);
  const again = await ctx.newPage();
  again.on('pageerror', e => pageErrors.push(String(e.stack || e).slice(0, 400)));
  await again.goto(BASE, { waitUntil: 'domcontentloaded' });
  await again.waitForFunction(() => document.querySelector('#loading')?.classList.contains('gone') && window.atlas?.state.pins.length, null, { timeout: 90000 }).catch(() => {});
  const back = await again.waitForFunction(() => { const s = window.atlas.state; return Math.abs(s.t - 1066) < 1 && s.level === 4; }, null, { timeout: 15000 }).then(() => true, () => false);
  check(back, `a new visit with no link returns to the last date and scale (${await again.evaluate(() => `${window.atlas.state.t}, scale ${window.atlas.state.level}`)})`);
  await again.close();

  const errs = [...pageErrors, ...await page.evaluate(() => window.__errs || [])];
  check(errs.length === 0, `no page errors${errs.length ? ':\n      ' + errs.join('\n      ') : ''}`);
  await ctx.close();
}

try {
  await run('desktop 1440×900', { viewport: { width: 1440, height: 900 } });
  await run('phone (iPhone 13)', { ...devices['iPhone 13'] }, BUDGET.firstLoadPhone);
} finally { await browser.close(); server.close(); }
if (fails.length) { console.error(`\n${fails.length} smoke check(s) failed`); process.exit(1); }
console.log('\nsmoke test passed');
