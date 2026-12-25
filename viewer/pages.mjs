// Plain HTML versions of the atlas, shared by the static build and the local server: one page per record (so a record
// can be found by a search engine, previewed when shared, and read without WebGL), a browsable index of every record,
// and the sitemap. All record text is escaped: records are data written by agents.
export const SITE_URL = (process.env.SITE_URL || 'https://acosmiccake.github.io/Global-History-Visualization-Project/').replace(/\/?$/, '/');
import { REPO, RELATION_LABELS, REGION_LABELS, SCALE_START, PHANEROZOIC_START } from './shared/labels.mjs';
export { REPO };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…'; };
const paras = s => String(s || '').split(/\n+/).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
const REL = Object.fromEntries(Object.entries(RELATION_LABELS).map(([k, v]) => [k, v[0].toUpperCase() + v.slice(1)]));

// structured data for search engines (schema.org JSON-LD); "<" is escaped so record text cannot close the script
const jsonLD = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
export function recordLD(pub, image) {
  const url = `${SITE_URL}r/${pub.id}.html`, day = s => (s ? String(s).slice(0, 10) : undefined);
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: clip(pub.title, 110),
    description: clip(pub.summary, 300),
    url,
    mainEntityOfPage: url,
    datePublished: day(pub.published_at) || day(pub.updated),
    dateModified: day(pub.updated),
    ...(image ? { image: [image] } : {}),
    author: { '@type': 'Organization', name: 'Living Atlas', url: SITE_URL },
    publisher: { '@type': 'Organization', name: 'Living Atlas', url: SITE_URL },
    isAccessibleForFree: true,
    inLanguage: 'en',
    citation: (pub.sources || []).filter(s => s.url).map(s => ({ '@type': 'CreativeWork', name: s.title, url: s.url, ...(s.publisher ? { publisher: { '@type': 'Organization', name: s.publisher } } : {}) })),
  };
}
function shell({ title, desc, path, root, body, image, type = 'website', ld = null }) {
  const url = SITE_URL + path, img = image || `${SITE_URL}assets/og.jpg`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="Living Atlas">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${root}site/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${root}site/pages.css">
<link rel="alternate" type="application/atom+xml" title="Living Atlas: recently added" href="${root}feed.xml">${ld ? `\n${jsonLD(ld)}` : ''}
</head>
<body>
<header class="top"><a class="home" href="${root}index.html">Living Atlas</a><nav><a href="${root}browse.html">All records</a><a href="${root}about.html">How this is made</a></nav></header>
<main>
${body}
</main>
</body>
</html>
`;
}

export function reportURL(id, title) {
  const body = `Record: ${id}\nPage: ${SITE_URL}r/${id}.html\n\nWhat looks wrong:\n\nA source that shows this (a link, if you have one):\n`;
  return `https://github.com/${REPO}/issues/new?labels=correction&title=${encodeURIComponent(`Correction: ${title}`)}&body=${encodeURIComponent(body)}`;
}

// pub: a record as recordPayload returns it; titles: Map of record id -> title
export function recordPage(pub, titles) {
  const img = (pub.media || []).find(m => m.type === 'image' && m.file_url);
  const rel = (pub.related || []).filter(x => titles.has(x.id));
  const wiki = pub.wiki?.title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(pub.wiki.title.replace(/ /g, '_'))}` : null;
  const body = `<article>
<p class="kicker">${esc(pub.kind)} · ${esc(pub.confidence)} · importance ${esc(pub.importance?.score)}/5</p>
<h1>${esc(pub.title)}</h1>
<p class="when">${esc(pub.when?.display)}</p>
<p class="where">${esc(pub.where?.historical_name)}</p>
<p><a class="cta" href="../index.html#r=${esc(pub.id)}">Open on the globe</a></p>
${pub.status === 'outline' ? '<p class="note">A short record: a summary drawn from the sources below.</p>' : ''}
${pub.audience_note ? `<p class="warn">${esc(pub.audience_note)}</p>` : ''}
${img ? `<figure><img src="${esc(img.file_url)}" alt="${esc(img.title)}" loading="lazy"><figcaption>${esc(img.title)} · ${esc(img.credit)} · ${esc(img.license)}</figcaption></figure>` : ''}
${pub.card ? `<p class="lede">${esc(pub.card)}</p>` : `<div class="lede">${paras(pub.summary)}</div>`}
${pub.what ? `<h2>What happened</h2>${paras(pub.what)}` : ''}
${pub.why_it_matters ? `<h2>Why it matters</h2>${paras(pub.why_it_matters)}` : ''}
${pub.how ? `<h2>How it happened</h2>${paras(pub.how)}` : ''}
${(pub.perspectives || []).length ? `<h2>Perspectives</h2>${pub.perspectives.map(p => `<p><b>${esc(p.holder)}:</b> ${esc(p.account)}</p>`).join('')}` : ''}
${pub.visitor_note ? `<h2>Least certain</h2><p>${esc(pub.visitor_note)}</p>` : ''}
${rel.length ? `<h2>Connections</h2><ul class="rel">${rel.map(x => `<li><span>${esc(REL[x.type] || x.type)}</span> <a href="${esc(x.id)}.html">${esc(titles.get(x.id))}</a>${x.because ? ` <small>${esc(x.because)}</small>` : ''}${x.source ? ` <small><a href="${esc(x.source)}" rel="noopener noreferrer">Source</a></small>` : ''}</li>`).join('')}</ul>` : ''}
<h2>Sources</h2>
<ol class="srcs">${(pub.sources || []).map(s => `<li><a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.title)}</a> <small>${esc(s.publisher)} · ${esc(s.class)}${s.original_url ? ' · archived copy' : ''}</small></li>`).join('')}</ol>
${wiki ? `<p><a href="${esc(wiki)}" rel="noopener noreferrer">Read more on Wikipedia</a> <small>Further reading, not one of this record’s sources.</small></p>` : ''}
<p class="meta">Drafted and reviewed by AI models, then checked against its sources by automated tools. <a href="../about.html">How this is made</a> · <a href="${esc(reportURL(pub.id, pub.title))}" rel="noopener noreferrer">Report a problem</a> · version ${esc(pub.record_version)}, updated ${esc(pub.updated)}</p>
</article>`;
  return shell({ title: `${pub.title} · Living Atlas`, desc: clip(pub.summary, 160), path: `r/${pub.id}.html`, root: '../', body, image: img?.file_url, type: 'article', ld: recordLD(pub, img?.file_url) });
}

const ERAS = [
  ['Earth before life on land', -Infinity, PHANEROZOIC_START], ['Life and the changing planet', PHANEROZOIC_START, SCALE_START.human_origins], ['Human origins', SCALE_START.human_origins, SCALE_START.civilization],
  ['First farmers and cities', SCALE_START.civilization, -500], ['500 BCE to 500 CE', -500, 500], ['500 to 1000', 500, 1000], ['1000 to 1500', 1000, SCALE_START.modern],
  ['1500 to 1800', SCALE_START.modern, 1800], ['1800 to 1900', 1800, 1900], ['1900 to 1950', 1900, 1950], ['1950 to today', 1950, Infinity],
];
export function browsePage(recs, recent = recentPayload(recs)) {
  const sorted = [...recs].sort((a, b) => a.when.start.year - b.when.start.year || a.title.localeCompare(b.title));
  const body = `<h1>All records</h1>
<p>Every record in the atlas in time order, ${recs.length.toLocaleString('en')} in all. This page needs no 3D graphics, so it also works on older devices and with screen readers.</p>
${recent.length ? `<section class="recent"><h2>Recently added <small><a href="feed.xml">Feed</a></small></h2><ul class="list">${recent.slice(0, 10).map(r => `<li><a href="r/${esc(r.id)}.html">${esc(r.title)}</a> <small>${esc(r.display)} · added ${esc(r.added.slice(0, 10))}</small></li>`).join('')}</ul></section>` : ''}
<nav class="eras" aria-label="Eras">${ERAS.map(([name, from, to], i) => (sorted.some(r => r.when.start.year >= from && r.when.start.year < to) ? `<a href="#era-${i}">${esc(name)}</a>` : '')).join(' ')}</nav>
<label class="filter">Filter this page <input id="f" type="search" autocomplete="off"></label>
<p id="n" class="found" role="status"></p>
${ERAS.map(([name, from, to], i) => {
    const rows = sorted.filter(r => r.when.start.year >= from && r.when.start.year < to);
    return rows.length ? `<section id="era-${i}"><h2>${esc(name)} <small>${rows.length}</small></h2><ul class="list">${rows.map(r => `<li><a href="r/${esc(r.id)}.html">${esc(r.title)}</a> <small>${esc(r.when.display)}</small></li>`).join('')}</ul></section>` : '';
  }).join('\n')}
<script>
// accents don't matter ("Cordoba" finds Córdoba), and every word must be there, in any order
const fold = t => t.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
document.getElementById('f').addEventListener('input', e => {
  const words = fold(e.target.value).split(/\\s+/).filter(Boolean);
  document.querySelectorAll('.list li').forEach(li => { const t = (li.dataset.t ||= fold(li.textContent)); li.hidden = !words.every(w => t.includes(w)); });
  const n = document.querySelectorAll('main section:not(.recent) .list li:not([hidden])').length;
  document.getElementById('n').textContent = !words.length ? '' : n ? n.toLocaleString('en') + (n === 1 ? ' record' : ' records') : 'No record matches. Try fewer or other words.';
  document.querySelectorAll('main section').forEach(s => { s.hidden = !s.querySelector('li:not([hidden])'); });
});
</script>`;
  return shell({ title: 'All records · Living Atlas', desc: 'Every record in the Living Atlas in time order, from the formation of Earth to today, each with its sources.', path: 'browse.html', root: '', body });
}

export const sitemap = recs => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', 'about.html', 'browse.html', 'coverage.html'].map(p => `<url><loc>${esc(SITE_URL + p)}</loc></url>`).join('\n')}
${recs.map(r => `<url><loc>${esc(`${SITE_URL}r/${r.id}.html`)}</loc>${r.updated ? `<lastmod>${esc(String(r.updated).slice(0, 10))}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
export const robots = () => `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}sitemap.xml\n`;

// The newest records, by when each was first published (its own published_at; its last update if that is missing).
// Written to api/recent.json for the welcome card, listed on the browse page, and published as an Atom feed.
export function recentPayload(recs, n = 20) {
  const when = r => String(r.published_at || r.updated || '');
  return [...recs]
    .filter(r => when(r))
    .sort((a, b) => when(b).localeCompare(when(a)) || a.id.localeCompare(b.id))
    .slice(0, n)
    .map(r => ({ id: r.id, title: r.title, display: r.when?.display || '', added: when(r), summary: clip(r.summary, 300) }));
}
// Atom 1.0 (RFC 4287): one entry per recent record, linking to its plain page
export function feed(recent) {
  const stamp = s => (/T/.test(s) ? new Date(s) : new Date(`${s}T00:00:00Z`)).toISOString();
  const updated = recent.length ? stamp(recent[0].added) : new Date(0).toISOString();
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<title>Living Atlas: recently added</title>
<subtitle>New records in the Living Atlas, a globe of Earth and human history with sources.</subtitle>
<id>${esc(SITE_URL)}feed.xml</id>
<link rel="self" type="application/atom+xml" href="${esc(SITE_URL)}feed.xml"/>
<link rel="alternate" type="text/html" href="${esc(SITE_URL)}browse.html"/>
<updated>${updated}</updated>
<author><name>Living Atlas</name></author>
${recent.map(r => `<entry>
<title>${esc(r.title)}</title>
<id>${esc(`${SITE_URL}r/${r.id}.html`)}</id>
<link rel="alternate" type="text/html" href="${esc(`${SITE_URL}r/${r.id}.html`)}"/>
<updated>${stamp(r.added)}</updated>
<summary>${esc(`${r.display}. ${r.summary}`)}</summary>
</entry>`).join('\n')}
</feed>
`;
}

// Where the atlas is thin: every live record (full and short) counted by region and era, as a plain table shaded by
// count, with the emptiest cells of human history named. Counted from the records at build time, so it is never stale.
// A record in several regions counts once in each; records for the whole planet are counted apart.
export function coveragePage(recs) {
  const regions = Object.keys(REGION_LABELS).filter(k => k !== 'global'),
    count = new Map(),
    key = (reg, i) => `${reg}|${i}`;
  let planet = 0;
  for (const r of recs) {
    const y = r.when?.start?.year, i = ERAS.findIndex(([, from, to]) => y >= from && y < to);
    if (i < 0) continue;
    const regs = (r.regions || []).filter(x => regions.includes(x));
    if (!regs.length) planet++;
    for (const reg of new Set(regs)) count.set(key(reg, i), (count.get(key(reg, i)) || 0) + 1);
  }
  const max = Math.max(1, ...count.values()),
    shade = n => (n ? (0.12 + 0.88 * Math.log(1 + n) / Math.log(1 + max)).toFixed(2) : 0);
  const human = ERAS.map((e, i) => i).filter(i => ERAS[i][1] >= SCALE_START.civilization),
    people = regions.filter(r => !['antarctica', 'oceans'].includes(r));
  const thin = people.flatMap(reg => human.map(i => ({ reg, i, n: count.get(key(reg, i)) || 0 })))
    .sort((a, b) => a.n - b.n || a.i - b.i)
    .slice(0, 12);
  const body = `<h1>Where the atlas is thin</h1>
<p>Every record in the atlas, ${recs.length.toLocaleString('en')} in all, counted by the region it is placed in and the era it begins in. Darker cells hold more records. A record placed in several regions counts in each; ${planet.toLocaleString('en')} records about the whole planet are left out of the table.</p>
<p>The atlas grows from a queue that favours its emptiest cells, so the gaps below are where new records are most needed.</p>
<h2>The emptiest cells of human history</h2>
<ul class="list thin">${thin.map(c => `<li>${esc(REGION_LABELS[c.reg])}, ${esc(ERAS[c.i][0].replace(/^./, m => m.toLowerCase()))} <small>${c.n ? `${c.n} record${c.n === 1 ? '' : 's'}` : 'no records'}</small></li>`).join('')}</ul>
<h2>Regions and eras</h2>
<div class="cov-wrap" tabindex="0" role="region" aria-label="Regions and eras"><table class="cov">
<thead><tr><th scope="col">Region</th>${ERAS.map(([name]) => `<th scope="col">${esc(name)}</th>`).join('')}</tr></thead>
<tbody>
${regions.map(reg => `<tr><th scope="row">${esc(REGION_LABELS[reg].replace(/^the /, '').replace(/^./, m => m.toUpperCase()))}</th>${ERAS.map((e, i) => {
    const n = count.get(key(reg, i)) || 0;
    return `<td style="--a:${shade(n)}"${n ? '' : ' class="none"'}>${n || '·'}</td>`;
  }).join('')}</tr>`).join('\n')}
</tbody></table></div>
<p><small>Regions follow the United Nations geoscheme, with the oceans and Antarctica added. Counts include short records (outlines) as well as full ones.</small></p>`;
  return shell({ title: 'Where the atlas is thin · Living Atlas', desc: 'How many records the Living Atlas holds for each region and era, and where it is thinnest.', path: 'coverage.html', root: '', body });
}
