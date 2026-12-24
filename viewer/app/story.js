// An entry's story (spec 6.2): its steps as cards in the player (player.js), drawn on the globe by sequence.js. The
// date and the camera follow each step, and a step lasts until the narrator (voice.js) has read it.
import { $ } from './dom.js';
import { NOW } from './time.js';
import { state } from './state.js';
import { baseColor } from './badges.js';
import { placed } from './pins.js';
import { deepTime, globe, render } from './main.js';
import { buttons, extra, figure, mark, openPlayer, player, readCard } from './player.js';
import { hush, telling } from './voice.js';

// a small copy of a Wikimedia Commons file, whatever its format; any other picture as it is
const thumbOf = (url, px) => {
  const name = url.match(/\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/)?.[1];
  return name ? `https://commons.wikimedia.org/wiki/Special:FilePath/${name}?width=${px}` : url;
};
export function playStory(r) {
  const pin = state.pins.find(p => p.id === r.id),
    S = window.Sequence;
  let me = null,
    chart = null; // the figures shown with this step: { chart, unit }, and its picture
  const own = () => player() === me;
  S.play(r, {
    globe,
    color: pin ? baseColor(pin) : '#d9b36a',
    scene: deepTime?.scenes[r.id],
    getTime: () => state.t,
    ride: ({ lat, lng }) => {
      const q = placed({ lat, lon: lng });
      return { lat: q.lat, lng: q.lon };
    },
    // deep time: resolves once the plate model is in, so places ride their plates from the first frame
    ready: () => (state.t < -2e6 ? window.Space?.loadPaleo?.() : null),
    setTime: y => {
      state.t = Math.min(y, NOW);
      render();
    },
    onStart: beats => {
      me = openPlayer({
        name: `${r.title}, ${beats.length} steps`,
        word: 'Step',
        playing: true,
        cards: beats.map(b => ({ year: S.spanYear(b.span), text: b.caption || '' })),
        step: i => {
          hush();
          me.playing ? S.setPaused(false) : S.hold();
          S.goTo(i);
        },
        // a paused step is read again from its start when the story goes on
        play: on => {
          on ? readCard(me) : hush();
          S.setPaused(!on);
        },
        read: () => readCard(me),
        owns: c => c.type === 'record' && c.id === r.id,
        end: () => S.stop(),
      });
    },
    caption: (i, text, consequence, num) => {
      if (!own()) return;
      if (me.i !== i) mark(i);
      if (num === undefined) readCard(me); // the step begins; a number counting up calls again with its figure
      figure(i, num || '');
    },
    telling,
    chart: (rows, unit) => {
      chart = rows && { chart: rows, unit };
      if (own()) extra(chart || {});
    },
    // a picture from the record's own media, shown with a step
    image: m => {
      if (own()) extra({ ...chart, image: m?.file_url && { src: thumbOf(m.file_url, 330), alt: m.title || '', credit: [m.title, m.credit, m.license].filter(Boolean).join(' · ') } });
    },
    onFinish: () => {
      if (!own()) return;
      me.playing = false;
      me.ended = true;
      buttons();
    },
  });
}
