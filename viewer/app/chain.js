// Follow the causes: from an entry, back through why it happened and on to what it led to, in the player (player.js).
// The cards stand in order of time with the opened entry among them: ‹ goes to a cause, › to a result. Each card says
// how one led to the other, the globe turns to it, and its arcs join the chain. Where an entry has several causes or
// results, the others stand above the cards, and choosing one takes the chain that way.
// The links come from api/causes.json, loaded the first time a chain is opened.
import { branches, causeGraph, chainThrough, holds, turn } from '../shared/causes.mjs';
import { state } from './state.js';
import { dataReady, goTo, jumpTo, loadTeasers, render } from './main.js';
import { buttons, extra, mark, openPlayer, player, readCard, recard } from './player.js';
import { hush } from './voice.js';
import { drawerOpen, top } from './drawer.js';
import { causalArcs, fetchRecord, hasStory } from './panel.js';
import { playStory } from './story.js';
import { placed } from './pins.js';
import { flash } from './url.js';

let loading = null;
function loadGraph() {
  loading ||= Promise.all([fetch('api/causes.json').then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status)))), dataReady]).then(([links]) => causeGraph(links, state.pins));
  loading.catch(() => (loading = null)); // asked for again next time
  return loading;
}
const pinOf = id => state.pins.find(p => p.id === id);
const short = id => pinOf(id).title.replace(/\s*\([^)]*\)$/, '');

// a chain from a shared link, or null when its entries or their links have changed since
export async function chainFromLink(ids, from) {
  const g = await loadGraph().catch(() => null);
  if (!g || !pinOf(from)) return null;
  if (holds(g, ids) && ids.includes(from)) return { ids, from };
  const again = chainThrough(g, from);
  return again.length > 1 ? { ids: again, from } : null;
}
// dir: -1 starts at the entry's first cause, 1 at its first result. at: { ids, i } from a link
export async function openChain(from, dir, at) {
  const g = await loadGraph().catch(() => null);
  if (!g) return flash('The causes did not load. Check the connection and try again.');
  let ids = at?.ids || chainThrough(g, from);
  if (ids.length < 2) return;
  if (!pinOf(from).summary) await loadTeasers();
  const how = (i, o) => (i < o ? `Led to ${short(ids[i + 1])}:` : i > o ? `After ${short(ids[i - 1])}:` : '');
  const cards = () => {
    const o = ids.indexOf(from);
    return ids.map((id, i) => ({
      year: pinOf(id).start,
      title: `${short(id)}.`,
      tag: how(i, o),
      spoken: how(i, o),
      text: (i < o ? g.because(id, ids[i + 1]) : i > o ? g.because(ids[i - 1], id) : pinOf(id).summary) || '',
      more: pinOf(id).steps ? `▶ Its story, ${pinOf(id).steps} steps` : '',
    }));
  };
  let timer = 0;
  const later = () => {
      if (me.playing) timer = setTimeout(next, (3500 + me.cards[me.i].text.length * 55) * (state.tourPace ?? 1));
    },
    // as in a tour (tours.js): a card stays for as long as it takes to read, or to hear
    wait = (aloud = me.playing) => {
      clearTimeout(timer);
      hush();
      if (!aloud || !readCard(me, heard => (heard ? next() : later()))) later();
    },
    next = () => {
      if (!me.playing || player() !== me) return;
      if (me.i < ids.length - 1) {
        mark(me.i + 1);
        go();
      } else {
        me.playing = false;
        me.ended = true;
        buttons();
      }
    },
    go = () => {
      jumpTo(ids[me.i]);
      goTo(ids[me.i], { replace: drawerOpen(), entry: false });
      me.extra();
      wait(true);
    },
    home = top(),
    under = state.chain, // a chain opened from an entry of another returns to that one
    me = {
      name: `Causes and results of ${short(from)}, ${ids.length} steps`,
      word: 'Step',
      prev: 'Back to a cause',
      next: 'On to what it led to',
      close: 'Close the causes',
      i: at ? Math.max(0, at.i) : Math.max(0, Math.min(ids.indexOf(from) + dir, ids.length - 1)),
      playing: false,
      cards: cards(),
      step: go,
      play: wait,
      read: () => wait(true),
      extra: () => {
        const o = ids.indexOf(from),
          ways = branches(g, ids, from, me.i);
        extra(ways.length ? { choices: { label: me.i < o ? `Other causes of ${short(ways[0].of)}` : `${short(ways[0].of)} also led to`, items: ways.map(w => ({ id: w.id, title: short(w.id) })), pick } } : {});
      },
      more: async i => {
        if (me.i !== i) mark(i), go();
        me.playing = false;
        wait(false);
        buttons();
        const r = await fetchRecord(ids[i]);
        if (r && hasStory(r) && player() === me) playStory(r);
      },
      owns: c => c.type === 'record' && ids.includes(c.id),
      end: () => {
        clearTimeout(timer);
        state.chain = under;
        if (home?.type === 'record') home.scroll = me.from.read; // the entry opens again where it was being read
        if (state.openRec) state.arcs = causalArcs(state.openRec);
      },
    },
    pick = id => {
      ids = turn(g, ids, from, me.i, id);
      state.chain = { ids, from };
      me.playing = false;
      recard(cards(), ids.indexOf(id));
      go();
    };
  state.chain = { ids, from };
  openPlayer(me);
  go();
}
// the chain drawn on the globe: an arc from each entry to the one it led to, for those with a place of their own
export function chainArcs() {
  const at = id => {
    const p = pinOf(id);
    return p?.lat == null || p.global ? null : { p, ...placed(p) };
  };
  return state.chain.ids.slice(1).flatMap((id, i) => {
    const a = at(state.chain.ids[i]),
      b = at(id);
    return a && b ? [{ id, title: b.p.title, label: 'Led to', color: ['#d9b36a', '#f0d9a4'], a: a.lat, b: a.lon, c: b.lat, d: b.lon }] : [];
  });
}
