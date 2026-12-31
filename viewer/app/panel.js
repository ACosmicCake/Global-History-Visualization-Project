// The record panel: opens at once from the pin, fills in from the full record, with its Wikipedia box, Meanwhile list,
// connections, sources, sharing and the report link. All record text is escaped: records are data written by agents.
import { REPO, RELATION_LABELS } from '../shared/labels.mjs';
import { state } from './state.js';
import { $, esc, show } from './dom.js';
import { DOMAINS } from './badges.js';
import { NOW, fmtSpan, fmtYear } from './time.js';
import { placed } from './pins.js';
import { LIVE, deepTime, globe, goTo, render } from './main.js';
import { playStory } from './story.js';
import { flash } from './url.js';
import { back, closeDrawer, isTop, openCard, registerCard, top } from './drawer.js';
import { inMine, mineFull, toggleMine } from './mytour.js';
import { near, openPlace, rows } from './list.js';
import { chainArcs, openChain } from './chain.js';

// ---------- record panel (all record text is escaped: records are data written by agents)
export const CONF_LABEL = { established: 'Established', probable: 'Probable', contested: 'Contested', legendary: 'Legendary' };
// A record opens at once from what its pin already knows, then fills in when the full record arrives. Hovering a pin fetches its record ahead of the click.
export const recordCache = new Map();
let openToken = 0,
  hoverFetch = null;
export function fetchRecord(id) {
  let got = recordCache.get(id);
  if (!got) {
    got = fetch(`api/record/${encodeURIComponent(id)}.json`).then(res => (res.ok ? res.json() : null));
    recordCache.set(id, got);
    got.then(
      r => {
        if (!r) recordCache.delete(id);
      },
      () => recordCache.delete(id),
    );
  }
  return got;
}
export function fetchSoon(id) {
  clearTimeout(hoverFetch);
  if (id) hoverFetch = setTimeout(() => fetchRecord(id).catch(() => {}), 100);
}
// turn the globe to the entry's place; main.js keeps what the globe looks at in the open part of the screen
export function frameRecord(lat, lon, unc) {
  if (lat == null || (unc ?? 0) >= 5000) return;
  globe.pointOfView({ lat: Math.max(-80, Math.min(80, lat)), lng: lon, altitude: Math.min(state.alt, 1.5) }, 1100);
}
function introFromPin(p) {
  return `<div class="p-intro"><div class="p-kicker">${esc((DOMAINS[p.domains?.[0]] || [p.kind])[0])} · ${esc(p.kind)}</div><h2>${esc(p.title)}</h2><div class="p-when">${esc(p.display)}</div></div>
    <div class="p-body"><div class="prose">${p.summary ? `<p>${esc(p.summary)}</p>` : ''}</div></div>`;
}
// ---------- the record as a card in the drawer
registerCard('record', {
  label: c => (c.rec?.title || state.pins.find(p => p.id === c.id)?.title || 'the entry').replace(/\s*\([^)]*\)$/, ''),
  hash: c => [['r', c.id]],
  fromHash: h => (h.get('r') ? { type: 'record', id: h.get('r') } : null),
  render: renderRecord,
  // covered by another card, or closed: the pin stops standing out and its arcs go
  leave: () => {
    openToken++;
    state.selected = null;
    state.openRec = null;
    state.arcs = [];
    render();
  },
});
// open a record in the drawer
export function openRecord(id, opts = {}) {
  const t = top();
  if (t?.type === 'record' && t.id === id && !opts.reset) return t; // already open
  return openCard({ type: 'record', id }, opts);
}
export const closePanel = closeDrawer;
async function renderRecord(card, body) {
  const id = card.id,
    token = ++openToken,
    pin = state.pins.find(p => p.id === id);
  state.selected = id;
  if (!card.rec) {
    body.innerHTML = pin ? introFromPin(pin) : '';
    state.openRec = null;
    state.arcs = [];
    render();
    document.title = `${pin?.title || id} · Living Atlas`;
    if (pin) frameRecord(pin.lat, pin.lon, pin.unc);
  }
  const r = card.rec || (await fetchRecord(id).catch(() => null));
  if (token !== openToken || !isTop(card)) return; // covered, closed, or another record opened, while this one was on its way
  if (!r) {
    back();
    flash(`“${id}” is not published yet.`);
    return;
  }
  if (r.id !== id) {
    // an old link to an entry folded into another: go on as if that other entry had been opened
    card.id = r.id;
    recordCache.set(r.id, Promise.resolve(r));
    return renderRecord(card, body);
  }
  const first = !card.rec;
  card.rec = r;
  state.selected = id;
  state.openRec = r;
  state.arcs = state.chain ? chainArcs() : causalArcs(r);
  render();
  document.title = `${r.title} · Living Atlas`;
  const img = (r.media || []).find(m => m.type === 'image' || m.type === 'map');
  const paras = s =>
    esc(s)
      .split(/\n+/)
      .filter(Boolean)
      .map(x => `<p>${x}</p>`)
      .join('');
  const known = new Set(state.pins.map(p => p.id));
  const relLabel = RELATION_LABELS;
  const num = n =>
    n.low === n.high ? Number(n.low).toLocaleString() : `${Number(n.low).toLocaleString()}–${Number(n.high).toLocaleString()}`;
  const panel = body,
    others = (r.related || []).filter(x => !isCausal(x) || !known.has(x.id));
  panel.innerHTML = `
    <div class="p-intro">
      <div class="p-kicker">${esc((DOMAINS[r.domains?.[0]] || [r.kind])[0])} · ${esc(r.kind)}</div>
      <h2>${esc(r.title)}</h2>
      <div class="p-when">${esc(r.when?.display)}</div>
      <div class="p-where">${esc(r.where?.historical_name)}${uncertaintyLine(r)}</div>
    </div>
    ${
      img || r.wiki
        ? `<div class="p-fig">${img ? `<img class="p-hero" src="${esc(img.file_url)}" alt="${esc(img.title)}">` : '<img class="p-hero wiki-hero" alt="" hidden>'}
      ${img ? `<div class="p-credit">${esc(img.title)} · ${esc(img.credit)} · ${esc(img.license)}</div>` : '<div class="p-credit wiki-credit" hidden></div>'}</div>`
        : ''
    }
    <div class="p-body">
      ${r.status === 'outline' ? '<div class="outline-note">A short record: a summary drawn from the sources below.</div>' : ''}
      ${actions(r)}
      <p class="p-status">${esc(CONF_LABEL[r.confidence] || r.confidence)}${r.provisional ? ' (provisional)' : ''} · importance ${esc(r.importance?.score)} of 6 · ${(r.sources || []).length} source${(r.sources || []).length === 1 ? '' : 's'}</p>
      ${r.audience_note ? `<div class="warn">${esc(r.audience_note)}</div>` : ''}
      ${r.card ? `<p class="lede">${esc(r.card)}</p>` : ''}
      ${r.status === 'outline' ? `<section><h3>Summary</h3><div class="prose">${paras(r.summary)}</div></section>` : ''}
      ${r.what ? `<section><h3>What happened</h3><div class="prose">${paras(r.what)}</div></section>` : ''}
      ${r.why_it_matters ? `<section><h3>Why it matters</h3><div class="prose">${paras(r.why_it_matters)}</div></section>` : ''}
      ${r.how ? `<section><details><summary><h3>How it happened</h3></summary><div class="prose">${paras(r.how)}</div></details></section>` : ''}
      ${(r.perspectives || []).length ? `<section><h3>Perspectives</h3>${r.perspectives.map(p => `<div class="persp"><b>${esc(p.holder)}</b><span>${esc(p.account)}</span></div>`).join('')}</section>` : ''}
      ${(r.numbers || []).length ? `<section><h3>Numbers</h3><table class="nums">${r.numbers.map(n => `<tr><td>${esc(n.label || n.field)}</td><td>${esc(num(n))} ${esc(n.unit)}</td></tr>`).join('')}</table></section>` : ''}
      ${causesAndEffects(r)}
      ${others.length ? `<section><h3>Connections</h3><div class="rel">${others.map(x => `<button data-id="${esc(x.id)}" ${known.has(x.id) ? '' : 'disabled title="Not written yet"'}><i>${esc(relLabel[x.type] || x.type)}</i>${esc(x.title || state.pins.find(p => p.id === x.id)?.title || x.id)}${x.because ? `<span class="because">${esc(x.because)}</span>` : ''}</button>`).join('')}</div></section>` : ''}
      ${meanwhile(r)}
      ${samePlace(r)}
      ${r.where?.paleo?.lat != null ? `<section><h3>Position then</h3><div class="prose"><p>${esc(r.where.paleo.lat)}°, ${esc(r.where.paleo.lon)}° at ${esc(r.where.paleo.age_ma)} million years ago (${esc(r.where.paleo.plate_model)}).</p></div></section>` : ''}
      <section><details><summary><h3>Sources (${(r.sources || []).length})</h3></summary><ol class="srcs">${(r.sources || []).map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a> <span class="cls">${esc(s.class)}</span>${s.original_url ? ' <span class="cls">archived copy</span>' : ''}<br><span style="color:var(--muted)">${esc(s.publisher)}</span></li>`).join('')}</ol></details></section>
      ${r.wiki ? `<section class="wiki"><h3>On Wikipedia${r.wiki.quality ? ` <span class="wq">${r.wiki.quality === 'FA' ? 'Featured article' : 'Good article'}</span>` : ''}</h3><div class="wiki-body">Loading the article summary…</div></section>` : ''}
      ${r.visitor_note ? `<section><h3>Least certain</h3><div class="prose"><p style="font-size:13px;color:var(--soft)">${esc(r.visitor_note)}</p></div></section>` : ''}
      <div class="meta-line">Drafted and reviewed by AI models, then checked against its sources by automated tools. <a href="about.html" target="_blank" rel="noopener">How this is made</a><br>${esc(r.id)} · version ${esc(r.record_version)} · updated ${esc(r.updated)}</div>
    </div>`;
  if (first) body.scrollTop = 0;
  else body.scrollTop = card.scroll || 0;
  show($('#notice'), false);
  // a picture that fails to load leaves no empty box: it and its credit step out
  const hero = panel.querySelector('.p-hero:not(.wiki-hero)');
  if (hero) {
    const fig = panel.querySelector('.p-fig'),
      gone = () => show(fig, false); // it can fail after the record has closed
    hero.onerror = gone;
    if (hero.complete && !hero.naturalWidth) gone();
  }
  wireActions(panel, r);
  panel.querySelectorAll('.rel button:not([disabled]), .why button, .rows button').forEach(b => {
    b.onclick = () => goTo(b.dataset.id);
  });
  if (r.wiki) wikiSummary(id, r.wiki);
  offerParent(panel, r, card);
  if (!pin && first) frameRecord(r.where?.lat, r.where?.lon, r.where?.uncertainty_km);
  if (!first && pin) frameRecord(pin.lat, pin.lon, pin.unc);
}
// ---------- the entry's actions: Play the story, in full width when it has one, then Save and a ⋯ menu for Copy link,
// Wikipedia and Report a problem
const ICON = {
  play: '<path d="M4 2.5l9 5.5-9 5.5z" fill="currentColor"/>',
  save: '<path d="M4 2h8v12l-4-3-4 3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  saved: '<path d="M4 2h8v12l-4-3-4 3z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  more: '<circle cx="3" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="13" cy="8" r="1.4" fill="currentColor"/>',
};
const icon = k => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${ICON[k]}</svg>`;
export const hasStory = r => (r.animation?.beats || []).length || (r.where?.geometry?.waypoints || []).length >= 2 || deepTime?.scenes[r.id];
const pinnedAt = r => r.where?.lat != null && (r.where.uncertainty_km ?? 0) < 5000;
// a short name for the place: the first part of its modern name ("Yorktown, Virginia, USA" is "Yorktown")
const placeName = r =>
  (r.where?.modern_name || r.where?.historical_name || '')
    .replace(/\s*\(.*$/, '')
    .split(/,|;| via /)[0]
    .trim()
    .slice(0, 48);
// ---------- cause and effect: each entry this one came from or led to, with the reason, and two ways into the chain
// (chain.js) that steps through them on the globe
const isCausal = x => x.type === 'caused' || x.type === 'caused_by';
const HAPPENS = new Set(['event', 'process', 'period', 'movement']);
const startOf = r => r.when?.start?.year;
// a cause that began after what it led to, such as a war and someone already alive: last in the entry's list, and not in
// a chain, which runs forward in time only
const late = (r, type, x) => (type === 'caused' ? x.pin.start < startOf(r) : x.pin.start > startOf(r));
const linked = (r, type) => (r.related || [])
    .filter(x => x.type === type)
    .map(x => ({ ...x, pin: state.pins.find(p => p.id === x.id) }))
    .filter(x => x.pin)
    .sort((a, b) => late(r, type, a) - late(r, type, b) || a.pin.start - b.pin.start);
const hasCauses = r => linked(r, 'caused_by').some(x => !late(r, 'caused_by', x));
const hasEffects = r => linked(r, 'caused').some(x => !late(r, 'caused', x));
function causesAndEffects(r) {
  const row = x => `<li><button data-id="${esc(x.id)}"><small>${esc(fmtYear(x.pin.start))}</small>${esc(x.pin.title)}</button>${x.because ? `<p>${esc(x.because)}${x.source ? ` <a href="${esc(x.source)}" target="_blank" rel="noopener noreferrer">Source ↗</a>` : ''}</p>` : ''}</li>`,
    list = (title, all) =>
      all.length ? `<section class="why"><h3>${title}</h3><ul>${all.slice(0, 6).map(row).join('')}</ul>${all.length > 6 ? `<details><summary>${all.length - 6} more</summary><ul>${all.slice(6).map(row).join('')}</ul></details>` : ''}</section>` : '';
  return list(HAPPENS.has(r.kind) ? 'Why it happened' : 'What led to it', linked(r, 'caused_by')) + list('What it led to', linked(r, 'caused'));
}
const chainButton = (dir, text, id) => `<button class="p-act p-chain" data-dir="${dir}" data-id="${esc(id)}">${dir < 0 ? '<i aria-hidden="true">‹</i>' : ''}<span>${esc(text)}</span>${dir > 0 ? '<i aria-hidden="true">›</i>' : ''}</button>`;
const wireChain = b => (b.onclick = () => openChain(b.dataset.id, +b.dataset.dir));
// an entry with no causes of its own that is part of something larger offers the causes of that
async function offerParent(panel, r, card) {
  if (hasCauses(r)) return;
  for (const x of linked(r, 'part_of')) {
    const up = await fetchRecord(x.id).catch(() => null);
    if (!isTop(card) || !panel.querySelector('#p-mine')) return;
    if (!up || !hasCauses(up)) continue;
    panel.querySelector('#p-mine').insertAdjacentHTML('beforebegin', chainButton(-1, `Causes of ${up.title.replace(/\s*\([^)]*\)$/, '')}`, up.id));
    return wireChain(panel.querySelector('.p-chain[data-dir="-1"]'));
  }
}
function actions(r) {
  const seq = hasStory(r),
    steps = (r.animation?.beats || []).length,
    saved = inMine(r.id),
    wiki = r.wiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(r.wiki.title.replace(/ /g, '_'))}` : '';
  return `<div class="p-acts">
    ${seq ? `<button id="play-seq">${icon('play')}<b>${steps ? 'Play the story' : deepTime?.scenes[r.id] ? 'Play the animation' : 'Play the route'}</b>${steps ? `<span>${steps} steps</span>` : ''}</button>` : ''}
    ${hasCauses(r) ? chainButton(-1, HAPPENS.has(r.kind) ? 'Why did it happen?' : 'What led to it?', r.id) : ''}${hasEffects(r) ? chainButton(1, 'What did it lead to?', r.id) : ''}
    <button id="p-mine" class="p-act" aria-pressed="${saved}" title="Save it to your own list, to play or share">${icon(saved ? 'saved' : 'save')}<span>${saved ? 'Saved' : 'Save'}</span></button>
    <div class="p-more-wrap"><button id="p-more" class="p-act p-more" aria-label="More: copy link or citation, Wikipedia, report a problem" aria-expanded="false" aria-controls="p-menu">${icon('more')}</button>
      <div id="p-menu" class="p-menu glass" hidden>
        <button id="p-share">Copy link</button>
        <button id="p-cite">Copy citation</button>
        ${wiki ? `<a href="${esc(wiki)}" target="_blank" rel="noopener noreferrer">Wikipedia ↗<small>Further reading, not a source</small></a>` : ''}
        <a href="${esc(reportLink(r))}" target="_blank" rel="noopener noreferrer">Report a problem ↗</a>
      </div></div>
  </div>`;
}
function wireActions(panel, r) {
  panel.querySelectorAll('.p-chain').forEach(wireChain);
  panel.querySelector('#play-seq')?.addEventListener('click', () => playStory(r));
  panel.querySelector('#p-here')?.addEventListener('click', () => {
    const q = placed({ lat: r.where.lat, lon: r.where.lon });
    openPlace(q.lat, q.lon, placeKm(r), placeName(r));
  });
  panel.querySelector('#p-mine').onclick = e => {
    const b = e.currentTarget,
      was = inMine(r.id);
    if (!was && mineFull()) return flash('Saved holds 20 records: take one out first.');
    const now = toggleMine(r.id);
    b.setAttribute('aria-pressed', now);
    b.innerHTML = `${icon(now ? 'saved' : 'save')}<span>${now ? 'Saved' : 'Save'}</span>`;
  };
  const more = panel.querySelector('#p-more'),
    menu = panel.querySelector('#p-menu'),
    setMenu = open => {
      show(menu, open);
      menu.classList.remove('left');
      if (open) menu.classList.toggle('left', menu.getBoundingClientRect().right > panel.getBoundingClientRect().right - 8); // no room on the right: it opens the other way
      more.setAttribute('aria-expanded', open);
      if (open) menu.querySelector('button, a').focus({ preventScroll: true });
    };
  more.onclick = () => setMenu(menu.hidden);
  menu.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); // one Escape closes the menu, not the record
    setMenu(false);
    more.focus({ preventScroll: true });
  });
  panel.addEventListener('pointerdown', e => {
    if (!menu.hidden && !e.target.closest('.p-more-wrap')) setMenu(false);
  });
  panel.querySelector('#p-share').onclick = shareRecord;
  panel.querySelector('#p-cite').onclick = e => copyFrom(e.currentTarget, citation(r));
}
// the biggest entries at the same place from any time, and a way to all of them
const placeKm = r => Math.min(600, Math.max(150, (r.where.uncertainty_km || 0) * 2));
function samePlace(r) {
  if (!pinnedAt(r)) return '';
  const q = placed({ lat: r.where.lat, lon: r.where.lon }),
    all = near(q.lat, q.lon, placeKm(r)).filter(p => p.id !== r.id),
    best = all.sort((a, b) => b.importance - a.importance || !!a.outline - !!b.outline).slice(0, 5).sort((a, b) => a.start - b.start);
  if (!best.length) return '';
  return `<section><h3>At this place, any time</h3>${rows(best)}<button id="p-here" class="b-more">Show all ${all.length + 1} near ${esc(placeName(r) || "here")}</button></section>`;
}
// The linked Wikipedia article's lead, fetched live (always current, nothing stored); shown as further reading
export const wikiCache = new Map();
export async function wikiSummary(id, w) {
  const box = $('#panel .wiki-body');
  try {
    if (!wikiCache.has(w.title)) {
      const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(w.title.replace(/ /g, '_'))}`);
      if (!res.ok) throw new Error(res.status);
      wikiCache.set(w.title, await res.json());
    }
    if (state.selected !== id || !box?.isConnected) return; // the reader has moved on
    const s = wikiCache.get(w.title),
      url = s.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(w.title)}`;
    box.innerHTML = `<p class="wiki-text">${esc(s.extract || '')}</p>
      <a class="wiki-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Read “${esc(s.title || w.title)}” on Wikipedia →</a>
      <div class="wiki-note">Text from Wikipedia, CC BY-SA 4.0. Further reading, not one of this record’s sources.</div>`;
    wikiImage(id, s);
  } catch {
    if (box?.isConnected)
      box.innerHTML = `<a class="wiki-link" href="https://en.wikipedia.org/wiki/${encodeURIComponent(w.title.replace(/ /g, '_'))}" target="_blank" rel="noopener noreferrer">Read “${esc(w.title)}” on Wikipedia →</a>`;
  }
}
// The article's lead image as the panel picture, for records without media of their own. Only freely licensed
// Wikimedia Commons files are used (an English-Wikipedia-only upload may be a non-free "fair use" image), each
// credited with its author and licence from the file's Commons metadata; with no licence on record, no image.
export const imageCredit = new Map();
export async function wikiImage(id, s) {
  const hero = $('#panel .wiki-hero'),
    credit = $('#panel .wiki-credit');
  const src = s.thumbnail?.source || s.originalimage?.source;
  if (!hero || !src || !/(upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//.test(src)) return;
  const file = decodeURIComponent((src.match(/\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/) || [])[1] || '');
  if (!file) return;
  try {
    if (!imageCredit.has(file)) {
      const j = await (
        await fetch(
          `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=extmetadata|url&titles=${encodeURIComponent('File:' + file)}`,
        )
      ).json();
      const info = Object.values(j.query?.pages || {})[0]?.imageinfo?.[0],
        m = info?.extmetadata || {};
      // plain text from Commons' HTML; a name its markup repeats ("Unknown authorUnknown author") is said once
      const text = h =>
        new DOMParser()
          .parseFromString(String(h || ''), 'text/html')
          .body.textContent.replace(/\s+/g, ' ')
          .trim()
          .replace(/^(.+?)\s*\1$/, '$1')
          .replace(/\.$/, '');
      imageCredit.set(
        file,
        info && m.LicenseShortName
          ? { author: text(m.Artist?.value).slice(0, 80), license: text(m.LicenseShortName.value), page: info.descriptionurl }
          : null,
      );
    }
    const c = imageCredit.get(file);
    if (!c || state.selected !== id || !hero.isConnected) return;
    hero.src = src.replace(/\/(\d+)px-/, (x, n) => (+n < 960 ? '/960px-' : x)); // a sharper thumbnail; Commons serves standard widths (500, 960…), not 640
    // a file smaller than 960px has no 960px thumbnail: fall back to the article's own one, then give up quietly
    hero.alt = s.title || '';
    hero.onerror = () => {
      if (hero.src !== src) hero.src = src;
      else {
        show(hero, false);
        show(credit, false);
      }
    };
    credit.innerHTML = `${c.author ? esc(c.author) + ' · ' : ''}${esc(c.license)} · <a href="${esc(c.page)}" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a>`;
    show(hero, true);
    show(credit, true);
  } catch {}
}
// ---------- helpers for the record panel
export function reportLink(r) {
  const body = `Record: ${r.id}\nPage: ${location.origin}${location.pathname.replace(/[^/]*$/, '')}r/${r.id}.html\n\nWhat looks wrong:\n\nA source that shows this (a link, if you have one):\n`;
  return `https://github.com/${REPO}/issues/new?labels=correction&title=${encodeURIComponent(`Correction: ${r.title}`)}&body=${encodeURIComponent(body)}`;
}
export function uncertaintyLine(r) {
  // how exact the pin and the date are, in the record's own stated margins
  const km = r.where?.uncertainty_km,
    u = r.when?.uncertainty || {},
    yrs = Math.max(u.start_minus_years || 0, u.start_plus_years || 0, u.end_minus_years || 0, u.end_plus_years || 0),
    bits = [];
  if (km >= 5 && km < 5000) bits.push(`Place within about ${Math.round(km).toLocaleString()} km`);
  if (yrs >= 1) bits.push(`dates within about ${fmtSpan(yrs)}`);
  return bits.length ? `<small>${esc(bits.join(' · '))}</small>` : '';
}
// the plain page carries a preview for chat apps and search engines, and links on to the globe
const pageOf = r => (LIVE ? location.href : new URL(`r/${r.id}.html`, location.href.split('#')[0]).href);
// a reference to the entry for a paper or a handout. It names no author, because the entries are written by AI models
export const citation = (r, url = pageOf(r), on = new Date()) =>
  `“${r.title}.” Living Atlas, version ${r.record_version}, updated ${String(r.updated).slice(0, 10)}. ${url}. Accessed ${on.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`;
// copy a text, and say so on the button pressed
async function copyFrom(b, text) {
  const was = (b.dataset.name ||= b.textContent);
  try {
    await navigator.clipboard.writeText(text);
    b.textContent = 'Copied';
  } catch {
    prompt('Copy this', text);
  }
  setTimeout(() => {
    if (b.isConnected) b.textContent = was;
  }, 1600);
}
export async function shareRecord(e) {
  const r = state.openRec,
    url = pageOf(r),
    b = e.currentTarget;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: r.title, url });
    } catch {}
    return;
  }
  copyFrom(b, url);
}
// Cause and effect drawn on the globe (spec 11.8): an arc from each cause to its effect, for the open record's causal links
export function causalArcs(r) {
  if (r.where?.lat == null || (r.where.uncertainty_km ?? 0) >= 5000) return [];
  const here = placed({ lat: r.where.lat, lon: r.where.lon });
  return (r.related || [])
    .filter(x => x.type === 'caused' || x.type === 'caused_by')
    .flatMap(x => {
      const p = state.pins.find(q => q.id === x.id);
      if (!p || p.lat == null || p.global) return [];
      const there = placed(p),
        out = x.type === 'caused';
      return [
        {
          id: p.id,
          title: p.title,
          because: x.because,
          label: out ? 'Led to' : 'Caused by',
          color: out ? ['#d9b36a', '#f0d9a4'] : ['#8fb0e8', '#d9b36a'],
          a: out ? here.lat : there.lat,
          b: out ? here.lon : there.lon,
          c: out ? there.lat : here.lat,
          d: out ? there.lon : here.lon,
        },
      ];
    });
}
export function kmBetween(a, b, c, d) {
  const R = Math.PI / 180,
    h = Math.sin(((c - a) * R) / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin(((d - b) * R) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
// Around the same time: other records of about the same date, near this one and across the other regions of the world
// what was under way around year y, pinned somewhere (not planet-wide), most important first and people last, since
// a long life overlaps nearly everything. The window widens with distance from today: ±5 years near now, ±2% of the
// time before it further back. Used by “Around the same time”.
export function underWay(y, skip = () => false) {
  const w = Math.max(5, (NOW - y) * 0.02),
    longest = Math.max(150, w * 10);
  return state.pins
    .filter(p => p.lat != null && !p.global && !skip(p) && p.start <= y + w && p.until >= y - w && p.until - p.start <= longest)
    .sort(
      (a, b) =>
        (a.kind === 'person') - (b.kind === 'person') || b.importance - a.importance || Math.abs(a.start - y) - Math.abs(b.start - y),
    );
}
export function meanwhile(r) {
  const y = r.when?.start?.year;
  if (y == null) return '';
  const listed = new Set((r.related || []).map(x => x.id));
  const others = underWay(y, p => p.id === r.id || listed.has(p.id));
  const pinned = r.where?.lat != null && (r.where.uncertainty_km ?? 0) < 5000;
  const close = pinned ? others.filter(p => kmBetween(r.where.lat, r.where.lon, p.lat, p.lon) < 1000).slice(0, 4) : [];
  const regions = new Set([r.regions?.[0]]),
    far = [];
  for (const p of others) {
    if (far.length >= 5) break;
    if (!close.includes(p) && p.region && !regions.has(p.region)) {
      regions.add(p.region);
      far.push(p);
    }
  }
  if (!close.length && !far.length) return '';
  return `<section><h3>Around the same time</h3>${close.length ? `<div class="mw-h">Nearby</div>${rows(close)}` : ''}${far.length ? `<div class="mw-h">Elsewhere in the world</div>${rows(far)}` : ''}</section>`;
}
