// Search: titles, aliases and other names (spec 11.6), then places and summaries, and dates ("1945", "500 BCE").
// The index of other names and summaries (api/search.json) loads the first time someone searches.
import { fmtYear } from './time.js';
import { find, fold, parseDate, readIndex } from './find.js';
import { $, esc } from './dom.js';
import { state } from './state.js';
import { goTo, levelFor, setLevel } from './main.js';
import { badgeURL } from './badges.js';
import { back, closeDrawer, onClose, openCard, registerCard, stack, top } from './drawer.js';
import { queueURL } from './url.js';

// ---------- search: titles, aliases and other names (spec 11.6), then places and summaries, and dates ("1945", "500 BCE")
let searchIndex = null,
  searchLoading = null;
export function loadSearch() {
  // other names and summaries are a separate file, fetched the first time someone searches
  searchLoading =
    searchLoading ||
    fetch('api/search.json')
      .then(r => r.json())
      .then(rows => {
        searchIndex = readIndex(rows);
        if (searching()) fillResults(top().q);
      })
      .catch(() => {
        searchLoading = null;
      });
  return searchLoading;
}
// The results are a card in the drawer. Typing changes that card rather than stacking a new one each letter; choosing
// a result opens it on top, so Back returns to the results.
const box = () => $('#d-body .results');
registerCard('search', {
  keepFocus: true, // the typing stays in the field
  label: c => `Search “${c.q}”`,
  hash: c => [['v', 'search'], ['q', c.q]],
  fromHash: h => (h.get('v') === 'search' && h.get('q') ? { type: 'search', q: h.get('q') } : null),
  render: (c, body) => {
    if ($('#q').value !== c.q) $('#q').value = c.q;
    if (innerWidth <= 760) setSearching(true, false);
    body.innerHTML = `<div class="d-list"><h2 class="d-title">Search</h2><ul class="results rows" id="results"></ul></div>`;
    loadSearch();
    fillResults(c.q);
  },
});
const searching = () => top()?.type === 'search';
export function renderSearch() {
  const raw = $('#q').value.trim();
  if (fold(raw).length < 2) {
    if (searching()) back();
    return;
  }
  if (searching()) {
    top().q = raw;
    fillResults(raw);
    queueURL();
  } else openCard({ type: 'search', q: raw });
}
function fillResults(raw) {
  const year = parseDate(fold(raw).trim().replace(/\s+/g, ' ')),
    list = box();
  if (!list) return;
  const hits = find(state.pins, raw, searchIndex);
  const dateRow =
    year != null ? `<li><button class="goto" data-year="${year}"><span class="t">Go to ${esc(fmtYear(year))} →</span></button></li>` : '';
  list.innerHTML =
    dateRow +
    (hits.length
      ? hits
          .slice(0, 30)
          .map(
            p =>
              `<li><button data-id="${esc(p.id)}"><img class="dot" alt="" src="${badgeURL(p.domains?.[0], !p.outline)}"><span class="t">${esc(p.title)}</span><span class="d">${esc(p.display)}<span class="imp" title="Importance ${p.importance} of 5">${'●'.repeat(p.importance)}</span></span></button></li>`,
          )
          .join('')
      : dateRow
        ? ''
        : '<li class="none">No record matches. <a href="browse.html">Browse all records</a></li>');
  list.querySelectorAll('button[data-id]').forEach(b => {
    b.onclick = () => goTo(b.dataset.id);
  });
  list.querySelector('button[data-year]')?.addEventListener('click', e => {
    state.t = +e.currentTarget.dataset.year;
    setLevel(levelFor(state.t), true);
    closeDrawer();
    $('#q').value = '';
    setSearching(false, false);
  });
  list.onkeydown = e => {
    // up and down through the results; Escape goes back to the box
    const all = [...list.querySelectorAll('button')],
      i = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      all[Math.min(all.length - 1, i + 1)]?.focus();
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      (i > 0 ? all[i - 1] : $('#q')).focus();
    }
  };
}
$('#q').oninput = () => {
  loadSearch();
  renderSearch();
};
$('#q').onfocus = loadSearch;
$('#q').onkeydown = e => {
  if (e.key === 'Escape') {
    e.preventDefault(); // Escape here clears the search; it does not also step the drawer back
    if (!e.target.value) closeSearch();
    e.target.value = '';
    if (searching()) back();
  }
  if (e.key === 'Enter') {
    e.preventDefault(); // opening a record moves focus to the drawer's ✕, which would take this same key press as a click
    box()?.querySelector('button')?.click();
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    box()?.querySelector('button')?.focus();
  }
};
// the field empties once the results are left behind (the drawer closed, or Back past them)
const leftBehind = closed => {
  if (stack.some(c => c.type === 'search') || (document.activeElement === $('#q') && !closed)) return;
  $('#q').value = '';
  if ($('#masthead').classList.contains('searching')) setSearching(false, false);
};
document.addEventListener('drawer', () => leftBehind(false));
// closing the drawer hands focus back to the field: that is not typing, so the field still empties and the phone's
// header comes back; a query cut down to one letter closes the results too, and there the typing goes on
onClose.push(() => {
  const typingOn = $('#q').value.length > 0 && fold($('#q').value.trim()).length < 2;
  setTimeout(() => leftBehind(!typingOn));
});
// On a phone the search box is a button in the one-row header until it is opened; it then takes the row, and closes
// again once a result is chosen, or when it is left empty
export function setSearching(on, focus = true) {
  $('#masthead').classList.toggle('searching', on);
  $('#search-open').setAttribute('aria-expanded', on);
  if (on && focus) $('#q').focus();
}
function closeSearch() {
  if (!$('#masthead').classList.contains('searching')) return;
  $('#q').value = '';
  setSearching(false);
  if (searching()) back();
  $('#search-open').focus({ preventScroll: true });
}
$('#search-open').onclick = () => setSearching(true);
$('#search-close').onclick = closeSearch;
$('.search').addEventListener('focusout', e => {
  if (!e.currentTarget.contains(e.relatedTarget) && !$('#q').value) setSearching(false);
});
