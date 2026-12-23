// The record panel: opens at once from the pin, fills in from the full record, with its Wikipedia box, Meanwhile list,
// connections, sources, sharing and the report link. All record text is escaped: records are data written by agents.
import { REGION_LABELS, REPO, RELATION_LABELS } from '../shared/labels.mjs';
import { state } from './state.js';
import { $, esc, show } from './dom.js';
import { DOMAINS } from './badges.js';
import { NOW, fmtSpan, fmtYear } from './time.js';
import { placed } from './pins.js';
import { LIVE, deepTime, globe, goTo, openHere, openMoment, playSequence, render, stopSequence } from './main.js';
import { flash, writeURL } from './url.js';
import { back, closeDrawer, isTop, onClose, openCard, openOffset, registerCard, top } from './drawer.js';
import { playTour, stopPlaying, tourNav, tourPlaying, tourStep } from './tours.js';
import { inMine, mineFull, toggleMine } from './mytour.js';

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
// keep the pin in the open part of the screen, beside the drawer on a computer, above it on a phone; the sheet's
// height can change while the record is open, so the framing follows it
let framed = null;
export function frameRecord(lat, lon, unc) {
  framed = lat == null ? null : [lat, lon, unc];
  if (lat == null || (unc ?? 0) >= 5000) return;
  const o = openOffset(),
    altitude = Math.min(state.alt, 1.5),
    k = Math.min(1, altitude);
  // the camera's 50° view spans about 53° of globe from top to bottom at altitude 1, in proportion as it comes in
  // (and the screen's shape times that across)
  const tall = 53 * k,
    wide = tall * (innerWidth / document.documentElement.clientHeight);
  if (o) globe.pointOfView({ lat: Math.max(-80, Math.min(80, lat + o.dy * tall)), lng: lon - o.dx * wide, altitude }, 1100);
}
document.addEventListener('sheet', () => {
  if (framed && top()?.type === 'record') frameRecord(...framed);
});
export const CLOSE_ICON =
  '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.6"/></svg>';
function introFromPin(p) {
  return `<div class="p-intro"><div class="p-kicker">${esc((DOMAINS[p.domains?.[0]] || [p.kind])[0])} · ${esc(p.kind)}</div><h2>${esc(p.title)}</h2><div class="p-when">${esc(p.display)}</div></div>
    <div class="p-body"><div class="prose">${p.summary ? `<p>${esc(p.summary)}</p>` : ''}</div></div>`;
}
// ---------- the record as a card in the drawer
registerCard('record', {
  label: c => c.rec?.title || state.pins.find(p => p.id === c.id)?.title || 'Record',
  hash: c => [['r', c.id]],
  fromHash: h => (h.get('r') ? { type: 'record', id: h.get('r') } : null),
  render: renderRecord,
  // covered by another card, or closed: the pin stops standing out and its arcs go
  leave: () => {
    openToken++;
    framed = null;
    state.selected = null;
    state.openRec = null;
    state.arcs = [];
    render();
  },
});
// closing the drawer ends a tour (covering its stop with a list does not)
onClose.push(() => {
  stopPlaying();
  state.tour = null;
});
// Open a record in the drawer. A tour moving between its own stops swaps the card rather than stacking them.
export function openRecord(id, opts = {}) {
  // another record opened while a sequence plays (a pin, search, a link): the sequence stops rather than keep moving the
  // date under the new record, and a tour waiting on it stops too (a tour moves on only once its sequence has ended)
  if (window.Sequence?.playing && !state.film && window.Sequence.recordId !== id) {
    stopPlaying();
    stopSequence();
  }
  const t = top();
  if (t?.type === 'record' && t.id === id && !opts.reset) return t; // already open
  const replace = opts.replace ?? !!(state.tour && t?.type === 'record' && state.tour.stops.includes(t.id) && state.tour.stops.includes(id));
  // opened from a list, the card remembers the list, for "Next in this list"
  const card = { type: 'record', id, ...(opts.list ? { list: opts.list, jump: !!opts.jump } : {}) };
  return openCard(card, { ...opts, replace });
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
  const first = !card.rec;
  card.rec = r;
  state.selected = id;
  state.openRec = r;
  state.arcs = causalArcs(r);
  render();
  document.title = `${r.title} · Living Atlas`;
  if (state.tour) {
    const i = state.tour.stops.indexOf(id);
    if (i >= 0) state.tour.i = i;
  }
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
  const panel = body;
  panel.innerHTML = `
    <div class="p-intro">
      ${tourNav()}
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
      <p class="p-status">${esc(CONF_LABEL[r.confidence] || r.confidence)}${r.provisional ? ' (provisional)' : ''} · importance ${esc(r.importance?.score)} of 5 · ${(r.sources || []).length} source${(r.sources || []).length === 1 ? '' : 's'}</p>
      ${r.audience_note ? `<div class="warn">${esc(r.audience_note)}</div>` : ''}
      ${r.card ? `<p class="lede">${esc(r.card)}</p>` : ''}
      ${r.status === 'outline' ? `<section><h3>Summary</h3><div class="prose">${paras(r.summary)}</div></section>` : ''}
      ${r.what ? `<section><h3>What happened</h3><div class="prose">${paras(r.what)}</div></section>` : ''}
      ${r.why_it_matters ? `<section><h3>Why it matters</h3><div class="prose">${paras(r.why_it_matters)}</div></section>` : ''}
      ${r.how ? `<section><details><summary><h3>How it happened</h3></summary><div class="prose">${paras(r.how)}</div></details></section>` : ''}
      ${(r.perspectives || []).length ? `<section><h3>Perspectives</h3>${r.perspectives.map(p => `<div class="persp"><b>${esc(p.holder)}</b><span>${esc(p.account)}</span></div>`).join('')}</section>` : ''}
      ${(r.numbers || []).length ? `<section><h3>Numbers</h3><table class="nums">${r.numbers.map(n => `<tr><td>${esc(n.label || n.field)}</td><td>${esc(num(n))} ${esc(n.unit)}</td></tr>`).join('')}</table></section>` : ''}
      ${(r.related || []).length ? `<section><h3>Connections</h3><div class="rel">${r.related.map(x => `<button data-id="${esc(x.id)}" ${known.has(x.id) ? '' : 'disabled title="Not written yet"'}><i>${esc(relLabel[x.type] || x.type)}</i>${esc(x.title || state.pins.find(p => p.id === x.id)?.title || x.id)}${x.because ? `<span class="because">${esc(x.because)}</span>` : ''}</button>`).join('')}</div></section>` : ''}
      ${meanwhile(r)}
      ${r.where?.paleo?.lat != null ? `<section><h3>Position then</h3><div class="prose"><p>${esc(r.where.paleo.lat)}°, ${esc(r.where.paleo.lon)}° at ${esc(r.where.paleo.age_ma)} million years ago (${esc(r.where.paleo.plate_model)}).</p></div></section>` : ''}
      <section><details><summary><h3>Sources (${(r.sources || []).length})</h3></summary><ol class="srcs">${(r.sources || []).map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a> <span class="cls">${esc(s.class)}</span>${s.original_url ? ' <span class="cls">archived copy</span>' : ''}<br><span style="color:var(--muted)">${esc(s.publisher)}</span></li>`).join('')}</ol></details></section>
      ${r.wiki ? `<section class="wiki"><h3>On Wikipedia${r.wiki.quality ? ` <span class="wq">${r.wiki.quality === 'FA' ? 'Featured article' : 'Good article'}</span>` : ''}</h3><div class="wiki-body">Loading the article summary…</div></section>` : ''}
      ${r.visitor_note ? `<section><h3>Least certain</h3><div class="prose"><p style="font-size:13px;color:var(--soft)">${esc(r.visitor_note)}</p></div></section>` : ''}
      ${nextInList(card)}
      <div class="meta-line">Drafted and reviewed by AI models, then checked against its sources by automated tools. <a href="about.html" target="_blank" rel="noopener">How this is made</a><br>${esc(r.id)} · version ${esc(r.record_version)} · updated ${esc(r.updated)}</div>
    </div>`;
  if (first) body.scrollTop = 0;
  else body.scrollTop = card.scroll || 0;
  show($('#notice'), false);
  // a picture that fails to load leaves no empty box: it and its credit step out
  const hero = panel.querySelector('.p-hero:not(.wiki-hero)');
  if (hero) {
    const gone = () => show(panel.querySelector('.p-fig'), false);
    hero.onerror = gone;
    if (hero.complete && !hero.naturalWidth) gone();
  }
  wireActions(panel, r, card);
  panel.querySelector('#tour-prev')?.addEventListener('click', () => tourStep(-1));
  panel.querySelector('#tour-next')?.addEventListener('click', () => tourStep(1));
  panel.querySelector('#tour-play')?.addEventListener('click', () => (tourPlaying() ? stopPlaying() : playTour()));
  panel.querySelector('#tour-end')?.addEventListener('click', () => {
    stopPlaying();
    state.tour = null;
    panel.querySelector('.tour-nav').remove();
    panel.querySelector('.tour-line')?.remove();
    writeURL(false);
  });
  panel.querySelectorAll('.rel button:not([disabled])').forEach(b => {
    b.onclick = () => goTo(b.dataset.id);
  });
  if (r.wiki) wikiSummary(id, r.wiki);
  if (!pin && first) frameRecord(r.where?.lat, r.where?.lon, r.where?.uncertainty_km);
  if (!first && pin) frameRecord(pin.lat, pin.lon, pin.unc);
}
// ---------- the record's four actions: Play (when it has a sequence), This place, This moment and Save, with a ⋯ menu
// for Copy link, Wikipedia and Report a problem
const ICON = {
  play: '<path d="M4 2.5l9 5.5-9 5.5z" fill="currentColor"/>',
  place: '<path d="M8 14.5s-4.5-4.6-4.5-8a4.5 4.5 0 0 1 9 0c0 3.4-4.5 8-4.5 8z" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="6.5" r="1.6" fill="currentColor"/>',
  moment: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.5V8l2.5 1.8" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  save: '<path d="M4 2h8v12l-4-3-4 3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  saved: '<path d="M4 2h8v12l-4-3-4 3z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  more: '<circle cx="3" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="13" cy="8" r="1.4" fill="currentColor"/>',
};
const icon = k => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${ICON[k]}</svg>`;
const hasSequence = r => (r.animation?.beats || []).length || (r.where?.geometry?.waypoints || []).length >= 2 || deepTime?.scenes[r.id];
const pinnedAt = r => r.where?.lat != null && (r.where.uncertainty_km ?? 0) < 5000;
// a short name for the place: the first part of its modern name ("Yorktown, Virginia, USA" is "Yorktown")
const placeName = r =>
  (r.where?.modern_name || r.where?.historical_name || '')
    .replace(/\s*\(.*$/, '')
    .split(/,|;| via /)[0]
    .trim()
    .slice(0, 48);
function actions(r) {
  const seq = hasSequence(r),
    saved = inMine(r.id),
    wiki = r.wiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(r.wiki.title.replace(/ /g, '_'))}` : '';
  return `<div class="p-acts">
    ${seq ? `<button id="play-seq" class="p-act" title="${(r.animation?.beats || []).length ? `Play the sequence, ${r.animation.beats.length} steps` : deepTime?.scenes[r.id] ? 'Play the animation' : 'Play the route'}">${icon('play')}<span>Play</span></button>` : ''}
    ${pinnedAt(r) ? `<button id="p-here" class="p-act" title="Every record near ${esc(placeName(r) || 'here')}, in any era">${icon('place')}<span>This place</span></button>` : ''}
    <button id="p-moment" class="p-act" title="What else was happening around the world in ${esc(fmtYear(r.when?.start?.year))}">${icon('moment')}<span>This moment</span></button>
    <button id="p-mine" class="p-act" aria-pressed="${saved}" title="Save it to your own list, to play or share">${icon(saved ? 'saved' : 'save')}<span>${saved ? 'Saved' : 'Save'}</span></button>
    <div class="p-more-wrap"><button id="p-more" class="p-act p-more" aria-label="More: copy link, Wikipedia, report a problem" aria-expanded="false" aria-controls="p-menu">${icon('more')}</button>
      <div id="p-menu" class="p-menu glass" hidden>
        <button id="p-share">Copy link</button>
        ${wiki ? `<a href="${esc(wiki)}" target="_blank" rel="noopener noreferrer">Wikipedia ↗<small>Further reading, not a source</small></a>` : ''}
        <a href="${esc(reportLink(r))}" target="_blank" rel="noopener noreferrer">Report a problem ↗</a>
      </div></div>
  </div>`;
}
function wireActions(panel, r, card) {
  panel.querySelector('#play-seq')?.addEventListener('click', () => playSequence(r));
  panel.querySelector('#p-here')?.addEventListener('click', () => {
    const q = placed({ lat: r.where.lat, lon: r.where.lon });
    openHere(q.lat, q.lon, Math.min(600, Math.max(150, (r.where.uncertainty_km || 0) * 2)), placeName(r));
  });
  panel.querySelector('#p-moment').onclick = () => {
    const y = r.when?.start?.year;
    if (y != null) state.t = Math.min(NOW, Math.max(-4.54e9, y));
    render();
    openMoment();
  };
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
  const nxt = panel.querySelector('#p-next');
  if (nxt) nxt.onclick = () => (card.jump ? goTo : openRecord)(nxt.dataset.id, { list: card.list, jump: card.jump, replace: true });
}
// opened from a list, the record ends with the next one in it
function nextInList(card) {
  const i = card.list?.indexOf(card.id) ?? -1,
    id = i >= 0 ? card.list[i + 1] : null,
    p = id && state.pins.find(x => x.id === id);
  return p ? `<button id="p-next" class="p-next" data-id="${esc(id)}"><small>Next in this list</small><span>${esc(p.title)} ›</span></button>` : '';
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
export async function shareRecord(e) {
  // the plain page carries a preview for chat apps and search engines, and links on to the globe
  const r = state.openRec,
    url = LIVE ? location.href : new URL(`r/${r.id}.html`, location.href.split('#')[0]).href,
    b = e.currentTarget;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: r.title, url });
    } catch {}
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    b.textContent = 'Link copied';
  } catch {
    prompt('Copy this link', url);
  }
  setTimeout(() => {
    if (b.isConnected) b.textContent = 'Copy link';
  }, 1600);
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
// What else was happening: other records of about the same date, near this one and across the other regions of the world
// what was under way around year y, pinned somewhere (not planet-wide), most important first and people last, since
// a long life overlaps nearly everything. The window widens with distance from today: ±5 years near now, ±2% of the
// time before it further back. Used by Meanwhile and by Around the world.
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
// Around the world: for year y, the top two records in each region, regions in a fixed order
export function aroundTheWorld(y, per = 2) {
  const by = new Map();
  for (const p of underWay(y)) {
    if (!p.region) continue;
    const list = by.get(p.region) || by.set(p.region, []).get(p.region);
    if (list.length < per) list.push(p);
  }
  return Object.keys(REGION_LABELS)
    .filter(k => by.has(k))
    .map(k => ({ region: k, label: REGION_LABELS[k], pins: by.get(k) }));
}
export function meanwhile(r) {
  const y = r.when?.start?.year;
  if (y == null) return '';
  const listed = new Set((r.related || []).map(x => x.id));
  const others = underWay(y, p => p.id === r.id || listed.has(p.id));
  const pinned = r.where?.lat != null && (r.where.uncertainty_km ?? 0) < 5000;
  const near = pinned ? others.filter(p => kmBetween(r.where.lat, r.where.lon, p.lat, p.lon) < 1000).slice(0, 4) : [];
  const regions = new Set([r.regions?.[0]]),
    far = [];
  for (const p of others) {
    if (far.length >= 5) break;
    if (!near.includes(p) && p.region && !regions.has(p.region)) {
      regions.add(p.region);
      far.push(p);
    }
  }
  if (!near.length && !far.length) return '';
  const row = p => `<button data-id="${esc(p.id)}"><i>${esc(fmtYear(p.start, true))}</i>${esc(p.title)}</button>`;
  return `<section><h3>Meanwhile</h3>${near.length ? `<div class="mw-h">Nearby</div><div class="rel">${near.map(row).join('')}</div>` : ''}${far.length ? `<div class="mw-h">Elsewhere in the world</div><div class="rel">${far.map(row).join('')}</div>` : ''}</section>`;
}
