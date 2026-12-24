// The narrator: reads the player's cards aloud with a voice the visitor's own browser or device has, so it costs
// nothing and needs no account. Off until the visitor turns it on, then remembered in this browser. Where there is no
// English voice its buttons stay hidden. The player waits for the voice, so a card is never left mid-sentence.
import { sentences } from './spoken.js';

const KEY = 'atlas.narration',
  synth = window.speechSynthesis,
  watchers = [];
let on = false,
  voice = null,
  turn = 0, // each reading has its own number, so an ended or cancelled one cannot answer for the next
  busy = false,
  queue = []; // held here, or some browsers drop an utterance before it has ended
try {
  on = localStorage.getItem(KEY) === '1';
} catch {}

// the most natural English voice at hand, in the visitor's own English where there is a choice
const NOVELTY = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|eloquence|espeak/i;
const rank = v =>
  (/natural|neural|premium|enhanced|siri/i.test(v.name) ? 8 : 0) + (/google/i.test(v.name) ? 4 : 0) + (v.default ? 3 : 0) + (v.lang.replace('_', '-') === navigator.language ? 2 : 0) + (/^en[-_](GB|US)/i.test(v.lang) ? 1 : 0) - (NOVELTY.test(`${v.name} ${v.voiceURI}`) ? 20 : 0);
function findVoice() {
  voice = synth.getVoices().filter(v => /^en\b/i.test(v.lang.replace('_', '-'))).sort((a, b) => rank(b) - rank(a))[0] || null;
  tellAll();
}
const tellAll = () => watchers.forEach(f => f());
export const onVoice = f => watchers.push(f); // run when a voice arrives, or narration is switched
export const voiceReady = () => !!voice;
export const voiceOn = () => on && !!voice;
export const telling = () => busy;

// a phone lets a page speak only once something was said at a tap
const prime = () => {
  if (!on || !voice) return;
  removeEventListener('click', prime, true);
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
};
export function setVoice(to) {
  on = to;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {}
  if (on) prime();
  else hush();
  tellAll();
}
export function hush() {
  turn++;
  busy = false;
  if (queue.length) synth.cancel();
  queue = [];
}
// Read a text aloud, then call done(true) after a breath; done(false) if the browser would not speak. Returns whether
// it is reading.
export function say(text, done) {
  hush();
  if (!voiceOn()) return false;
  const parts = sentences(text),
    mine = turn;
  if (!parts.length) return false;
  busy = true;
  let over = false,
    guard = 0;
  const end = ok => {
    if (over || mine !== turn) return;
    over = true;
    clearTimeout(guard);
    setTimeout(
      () => {
        if (mine !== turn) return;
        hush();
        done?.(ok);
      },
      ok ? 600 : 0,
    );
  };
  queue = parts.map((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    u.voice = voice;
    u.lang = voice.lang;
    if (i === parts.length - 1) u.onend = () => end(true);
    u.onerror = () => end(false);
    return u;
  });
  setTimeout(() => mine === turn && queue.forEach(u => synth.speak(u)), 60); // some browsers lose a voice started in the same breath as a cancel
  guard = setTimeout(() => end(true), 5000 + text.length * 140); // a voice that never says it has ended
  return true;
}
if (synth) {
  findVoice();
  synth.addEventListener?.('voiceschanged', findVoice);
  addEventListener('click', prime, true);
  addEventListener('pagehide', () => synth.cancel());
}
