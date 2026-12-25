// Tours: a fixed order of existing entries, one card a stop in the player (player.js). Each stop turns the globe to its
// place and opens its entry in the drawer; a card says what to look at, with at most one editorial line (25 words or
// fewer, written for the tour), and offers the entry's own story. A playing tour moves on once a card has been read, by the
// voice if narration is on (voice.js).
import { state } from './state.js';
import { dataReady, globe, goTo, jumpTo, loadTeasers } from './main.js';
import { buttons, mark, openPlayer, player, readCard } from './player.js';
import { hush } from './voice.js';
import { drawerOpen } from './drawer.js';
import { fetchRecord, hasStory } from './panel.js';
import { playStory } from './story.js';

export let tours = null;
export const loadTours = async () => {
  if (!tours) {
    await dataReady;
    const known = new Set(state.pins.map(p => p.id));
    tours = (await (await fetch('tours.json')).json())
      .map(t => ({ ...t, stops: t.stops.filter(id => known.has(id)), lines: t.lines || {} }))
      .filter(t => t.stops.length >= 2);
  }
  return tours;
};
export async function startTour(id, i = 0, play = false) {
  const t = (await loadTours()).find(x => x.id === id);
  if (t) openTour(t, i, play);
}
// t: { id, title, stops, lines, custom }. custom is a visitor's own list (mytour.js), whose link carries its stops
export async function openTour(t, i = 0, play = false) {
  const byId = new Map(state.pins.map(p => [p.id, p])),
    stops = t.stops.map(id => byId.get(id)).filter(Boolean),
    line = p => t.lines?.[p.id] || p.summary || '';
  if (!stops.length) return;
  if (stops.some(p => !line(p))) await loadTeasers();
  i = Math.max(0, Math.min(i, stops.length - 1));
  let timer = 0;
  const later = () => {
      if (me.playing) timer = setTimeout(next, (3000 + line(stops[me.i]).length * 55) * (state.tourPace ?? 1));
    },
    // stay on a card for as long as it takes to read, or to hear: a stop reached by hand is read aloud too
    wait = (aloud = me.playing) => {
      clearTimeout(timer);
      hush();
      if (!aloud || !readCard(me, heard => (heard ? next() : later()))) later();
    },
    next = () => {
      if (!me.playing || player() !== me) return;
      if (me.i < stops.length - 1) {
        mark(me.i + 1);
        go();
      } else {
        me.playing = false;
        me.ended = true;
        buttons();
      }
    },
    // to the stop the player is on
    go = () => {
      state.tour.i = me.i;
      jumpTo(stops[me.i].id);
      goTo(stops[me.i].id, { replace: drawerOpen(), entry: false });
      wait(true);
    },
    me = {
      name: `${t.title}, ${stops.length} stops`,
      word: 'Stop',
      i,
      playing: play,
      cards: stops.map(p => ({ year: p.start, title: `${p.title.replace(/\s*\([^)]*\)$/, '')}.`, text: line(p), tag: t.lines?.[p.id] && 'Tour note', tagTitle: "Written for this tour from the entry's own text; it adds nothing the entry does not say", more: p.steps ? `▶ Its story, ${p.steps} steps` : '' })),
      step: go,
      play: wait,
      read: () => wait(true),
      more: async i => {
        if (me.i !== i) mark(i), go();
        me.playing = false;
        wait(false);
        buttons();
        const r = await fetchRecord(stops[i].id);
        if (r && hasStory(r) && player() === me) playStory(r);
      },
      owns: c => c.type === 'record' && t.stops.includes(c.id),
      end: () => {
        clearTimeout(timer);
        state.tour = null;
      },
    };
  state.tour = { id: t.id, title: t.title, stops: stops.map(p => p.id), custom: t.custom, i };
  openPlayer(me);
  go();
}
// taking hold of the globe pauses a playing tour, or a chain of causes (chain.js)
export function initTours() {
  globe.controls().addEventListener('start', () => {
    const p = player();
    if (!(p?.word === 'Stop' || state.chain) || !p?.playing || window.Sequence?.playing) return;
    p.playing = false;
    p.play(false);
    buttons();
  });
}
