// Earth at the date: its vital signs, the geological period, how the map was made and the fossil finds, as a card over
// the list. The list's first row, "Earth then", says the main signs and opens it. It follows the strip as it moves.
import { esc } from './dom.js';
import { state } from './state.js';
import { fmtYear } from './time.js';
import { curveRange, rowShown, setCurve, vitalAt, vitalText, vitals } from './vitals.js';
import { flyTo } from './main.js';
import { registerCard, repaint, top } from './drawer.js';
import { citiesNow, openCity } from './people.js';
import { fmtPeople } from './people-data.js';

// the row in the list
export function earthRow() {
  if (!vitals) return '';
  const ma = (1950 - state.t) / 1e6,
    say = k => vitalText(k, vitalAt(vitals.series[k], ma), ma),
    bits = (vitals.series.people && rowShown('people') ? [[say('people'), '', ' people'], [say('temp'), '']] : [[say('temp'), ''], [say('co2'), 'CO₂ '], [say('sea'), 'sea ']]).filter(([v]) => v !== '—').map(([v, l, r = '']) => l + v + r);
  return `<button class="earth-row"><b>Earth then</b><span>${esc(bits.join(' · ') || 'What the planet was like')}</span></button>`;
}
registerCard('earth', {
  keepFocus: true,
  label: () => 'Earth then',
  hash: () => [['v', 'earth']],
  fromHash: h => (h.get('v') === 'earth' ? { type: 'earth' } : null),
  render: (c, body) => {
    key = keyNow();
    const period = state.t < -11700 && periodAt(-state.t / 1e6),
      note = mapNote();
    body.innerHTML = `<div class="d-list"><h2 class="d-title">Earth, ${esc(fmtYear(state.t))}</h2><p class="d-sub">Tap a sign to draw it along the strip of time.</p>${vitalRows()}${curveRange() ? `<p class="m-curve">${esc(curveRange())}</p>` : ''}${period ? periodNote(period) : ''}${cityRows()}<div class="e-fossils"></div>${note ? `<h3>About this map</h3><p class="d-sub">${esc(note)}</p>` : ''}</div>`;
    body.querySelectorAll('.m-vitals button').forEach(b => {
      b.onclick = () => {
        setCurve(b.dataset.k);
        repaint(c);
      };
    });
    body.querySelectorAll('.e-city').forEach(b => {
      b.onclick = () => {
        const c = citiesNow().find(c => c.i === +b.dataset.i);
        if (!c) return;
        flyTo(c.lat, c.lon, Math.min(state.alt, 0.9));
        openCity(c);
      };
    });
    fossilKey(body.querySelector('.e-fossils'));
  },
});
// called by render: redrawn a few times a second at most, and only when the date has changed
let key = '',
  timer = 0;
const keyNow = () => `${fmtYear(state.t)}|${state.vitals}|${state.vitalCurve}|${state.fossils}|${state.paleoMa != null}|${!!vitals}|${citiesNow().length}`;
export function earthSoon() {
  if (top()?.type !== 'earth') return;
  timer ||= setTimeout(() => {
    timer = 0;
    if (top()?.type === 'earth' && keyNow() !== key) repaint(top());
  }, 250);
}

// Earth's vital signs at the date; a row picks the sign the curve along the strip draws
function vitalRows() {
  if (!vitals) return '';
  const ma = (1950 - state.t) / 1e6,
    rows = Object.entries(vitals.series).filter(([k]) => rowShown(k));
  return `<div class="m-vitals" role="group" aria-label="Earth at this date. Choose the sign drawn along the strip">${rows
    .map(([k, s]) => `<button class="v-row" data-k="${k}" aria-pressed="${state.vitals && state.vitalCurve === k}" title="${esc(s.source)}"><span>${esc(s.label)}</span><b>${esc(vitalText(k, vitalAt(s, ma), ma))}</b></button>`)
    .join('')}</div>`;
}

// the largest cities with an estimate at the date
function cityRows() {
  const list = citiesNow().slice(0, 8);
  if (!list.length) return '';
  return `<h3>Largest cities with an estimate</h3><div class="m-vitals">${list
    .map(c => `<button class="v-row e-city" data-i="${c.i}"><span>${esc(c.name)}</span><b>≈ ${esc(fmtPeople(c.n))}</b></button>`)
    .join('')}</div><p class="d-sub">Rough historians’ estimates (Chandler, Modelski), thin for Africa, the Americas and South Asia. A city missing here may only be uncounted.</p>`;
}

// The geological period in view with a one-line general picture of it, plainly marked as background (not a sourced
// atlas record).
// Period boundaries in millions of years, from the International Chronostratigraphic Chart (ICS, v2024/12).
const PERIODS = [
  [
    4567,
    4031,
    'Hadean',
    'The young Earth forms and is hit by a Mars-sized body, making the Moon. A molten surface cools to a first crust; the oldest surviving mineral grains date from late in this eon.',
  ],
  [
    4031,
    3600,
    'Eoarchean',
    'The oldest rocks that survive form. Oceans already cover most of the planet, and the first life may already be in them.',
  ],
  [
    3600,
    3200,
    'Paleoarchean',
    'Microbial mats build stromatolites in shallow seas, among the oldest widely accepted signs of life. The air holds almost no oxygen.',
  ],
  [
    3200,
    2800,
    'Mesoarchean',
    'Small continents grow from volcanic island arcs. Some microbes may already be making oxygen by photosynthesis.',
  ],
  [
    2800,
    2500,
    'Neoarchean',
    'Continental crust grows quickly and the first large stable cores of continents form. Oxygen is made, but used up as fast as it appears.',
  ],
  [2500, 2300, 'Siderian', 'Banded iron formations are laid down as oxygen from microbes rusts the iron dissolved in the oceans.'],
  [
    2300,
    2050,
    'Rhyacian',
    'The Great Oxidation Event: oxygen builds up in the air for the first time, and long glaciations follow as greenhouse methane falls.',
  ],
  [
    2050,
    1800,
    'Orosirian',
    'Mountain building assembles an early supercontinent, often called Columbia or Nuna. Two of Earth’s largest known impact craters, Vredefort and Sudbury, form.',
  ],
  [1800, 1600, 'Statherian', 'Continents stabilise. Cells with a nucleus (eukaryotes) are known from fossils of about this age.'],
  [1600, 1400, 'Calymmian', 'Platform sediments spread over stable continents; the long, quiet "boring billion" is under way.'],
  [
    1400,
    1200,
    'Ectasian',
    'Sea life is still mostly single-celled; the first red algae, early multicellular life, appear around this time.',
  ],
  [1200, 1000, 'Stenian', 'Grenville mountain building welds continents into the supercontinent Rodinia.'],
  [
    1000,
    720,
    'Tonian',
    'Rodinia is complete and begins to break apart. Oxygen begins to rise again, and simple animals may have appeared.',
  ],
  [
    720,
    635,
    'Cryogenian',
    '"Snowball Earth": ice spreads from the poles to the tropics, at least twice, and the oceans are largely frozen over.',
  ],
  [635, 538.8, 'Ediacaran', 'After the ice, the first large complex organisms, the soft-bodied Ediacaran biota, live on the sea floor.'],
  [
    538.8,
    486.85,
    'Cambrian',
    'The Cambrian explosion: most major animal groups appear in the seas, many with shells and eyes. The land is still bare.',
  ],
  [
    486.85,
    443.1,
    'Ordovician',
    'Sea life diversifies greatly, the first plants reach land, and the period ends in an ice age and a mass extinction.',
  ],
  [
    443.1,
    419.62,
    'Silurian',
    'Reefs recover and jawed fish spread. Small vascular plants and the first land animals, arthropods, colonise the shores.',
  ],
  [419.62, 358.86, 'Devonian', 'The Age of Fishes. The first forests grow, and the first four-limbed vertebrates crawl from the water.'],
  [
    358.86,
    298.9,
    'Carboniferous',
    'Vast swamp forests lay down today’s coal. Oxygen is high, insects grow huge, and the first reptiles appear.',
  ],
  [
    298.9,
    251.9,
    'Permian',
    'The supercontinent Pangaea is assembled, with a dry interior. The period ends in the largest mass extinction in Earth’s history.',
  ],
  [
    251.9,
    201.4,
    'Triassic',
    'Life recovers on Pangaea; the first dinosaurs and mammals appear, and another mass extinction ends the period.',
  ],
  [201.4, 143.1, 'Jurassic', 'Pangaea splits and the Atlantic begins to open. Dinosaurs dominate the land; the first birds appear.'],
  [
    143.1,
    66,
    'Cretaceous',
    'Flowering plants spread, and the continents near their modern shapes. An asteroid impact ends the reign of the non-avian dinosaurs.',
  ],
  [
    66,
    23.04,
    'Paleogene',
    'Mammals and birds diversify into the empty niches. A hot climate gives way to cooling, and Antarctica freezes over.',
  ],
  [23.04, 2.58, 'Neogene', 'Grasslands spread, the climate keeps cooling, and the first hominins appear in Africa.'],
  [
    2.58,
    0.0117,
    'Pleistocene',
    'Ice ages come and go. Several kinds of humans live side by side, and modern humans spread from Africa across the world.',
  ],
];
const periodAt = ma => PERIODS.find(([a, b]) => ma <= a && ma > b) || null;
// the period at the date, as a line of background
function periodNote([a, b, name, text]) {
  const span =
    a >= 1000
      ? `${(a / 1000).toFixed(2)}–${(b / 1000).toFixed(2)} billion years ago`
      : b < 1
        ? `${a} million – ${Math.round(b * 1000)} thousand years ago`
        : `${a}–${b} million years ago`;
  return `<div class="m-period"><b>${esc(name)}</b><small>${esc(span)}</small><p>${esc(text)}</p><em>Background sketch, not a sourced record: the general scientific picture, simplified.</em></div>`;
}
// past the plate model's reach: what the Earth was like, as an artist's impression (no continents are reconstructed)
function eonNote(ma) {
  const ga = ma / 1000;
  const scene =
    ga > 4.0
      ? 'Hadean Earth: a young crust cracked over magma and scarred by impacts, under a thick hot sky.'
      : ga > 2.5
        ? 'Archean Earth: a water world with few small islands, under an orange, oxygen-poor haze; microbial life in the seas.'
        : ga > 2.1 && ga < 2.45
          ? 'Huronian glaciation: ice reaching far toward the equator as oxygen rose and greenhouse methane fell.'
          : 'Proterozoic Earth: growing continents and shallow seas, oxygen slowly building up; life still mostly single-celled.';
  // older than the plate model the cratons move along this site's best-guess path (paleo/cratons.json), so the note says it is a guess
  return `${scene} No plate model reaches back past ${window.Space.PALEO_MAX} million years. How the continents move here is this site’s best guess, worked out from the magnetism of dated rocks and published studies of ancient cratons (Nuna, Superia, Sclavia, Vaalbara), and joined to the plate model at ${window.Space.PALEO_MAX} million years. It is speculative and will change as research does. Only crust that had already formed is shown. The haze, ice and molten surface are an artist’s impression.`;
}
// what the map shows at the date and where it comes from
function mapNote() {
  return state.paleoMa != null && -state.t / 1e6 > window.Space.PALEO_MAX
      ? eonNote(-state.t / 1e6)
      : state.paleoMa >= 10
        ? `Earth ${Math.round(state.paleoMa)} million years ago. ${state.paleoMa <= 540 ? 'Land and sea floor: PALEOMAP PaleoDEMs (Scotese and Wright 2018). ' : 'No maps reach this far. Which rock is here comes from plate models; its coasts and heights are a stand-in, from the 540 million-year-old map. '}`
        : state.paleoMa != null
          ? 'Today’s imagery, carried back with the plates, fading into the PALEOMAP maps of land and sea floor.'
          : state.t < -1e6
            ? 'The map shows today’s continents, which have barely moved in the last few million years.'
            : state.seaDrop > 0
              ? `Sea level about ${Math.round(state.seaDrop / 5) * 5} m below today’s, so the coastlines are drawn further out (sea level: Spratt and Lisiecki 2016; depths: NOAA ETOPO1). ${state.t > -80000 ? 'Ice sheets: PaleoMIST 1.0 (Gowan et al. 2021).' : 'Ice sheets are drawn only for the last 80,000 years.'} Plant cover is schematic.`
              : state.t < -12000
                ? state.humid > 0
                  ? 'The Sahara is tinted green for the African Humid Period, about 11,000 to 5,000 years ago. Plant cover is schematic.'
                  : `The map shows today’s coastlines. ${state.t > -80000 ? 'Ice sheets: PaleoMIST 1.0 (Gowan et al. 2021).' : 'Sea level is drawn only for the last 800,000 years, and ice sheets for the last 80,000.'}`
                : '';
}
// the fossil groups, with how many finds of each are known from rocks of this age; a tap hides or shows a group
function fossilKey(box) {
  const groups = window.Fossils.groups,
    ma = -state.t / 1e6,
    on = !!(state.fossils && groups && state.paleoMa != null && ma <= 600);
  if (!on) return;
  box.innerHTML = '<h3>Fossil finds at this date</h3><div class="f-chips"></div><p class="d-sub">Dots on the globe show where people have dug and rocks survive, not everywhere life lived. Paleobiology Database.</p>';
  const chips = box.querySelector('.f-chips');
    chips.innerHTML = groups
      .map(
        (g, i) =>
          `<button class="f-chip" data-i="${i}" aria-pressed="${window.Fossils.isOn(i)}" style="color:${window.Fossils.COLORS[i]}" title="Show or hide ${esc(g)}"><i></i><span>${esc(g)}</span><b></b></button>`,
      )
      .join('');
    chips.querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        const i = +b.dataset.i,
          now = !window.Fossils.isOn(i);
        window.Fossils.setGroup(i, now);
        b.setAttribute('aria-pressed', now);
      };
    });
  window.Fossils.counts(ma).forEach((n, i) => {
    const b = chips.children[i];
    b.lastElementChild.textContent = n ? n.toLocaleString() : '—';
    b.classList.toggle('none', !n);
  });
}
