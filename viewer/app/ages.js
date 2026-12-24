// The strip of time: all of history as 14 named ages laid end to end. Inside an age the strip has one even scale; an
// age is as wide as its records need, so the busy centuries have room and 4.5 billion years still fit in a few swipes.
// Everything that turns a date into a place on the strip, or back, is here. No DOM.
import { EARTH_FORMED } from '../shared/labels.mjs';

export const NOW = new Date().getUTCFullYear();
export const EARTH = EARTH_FORMED;
// today as a year with its fraction: the end of the strip
export const presentT = (d = new Date()) => {
  const y = d.getUTCFullYear(),
    y0 = Date.UTC(y, 0, 1);
  return y + (d - y0) / (Date.UTC(y + 1, 0, 1) - y0);
};
// Where each age starts, as an astronomical year (-3299 is 3300 BCE). The boundaries follow common reference dates;
// where historians differ by region, the strip follows the Near East and Europe, the oldest written chronologies.
export const AGES = [
  { name: 'Early Earth', from: EARTH },
  { name: 'First animals', from: -5.388e8 }, // ICS chart: the Cambrian begins
  { name: 'Dinosaurs', from: -2.519e8 }, // ICS chart: the Triassic begins
  { name: 'Mammals', from: -6.6e7 }, // ICS chart: the Paleogene begins, after the Chicxulub impact
  { name: 'First humans', from: -3.3e6 }, // the oldest known stone tools (Lomekwi, Harmand and others 2015)
  { name: 'Ice Age', from: -126000 }, // the Late Pleistocene: the last ice age and the peopling of the world
  { name: 'First farmers', from: -9700 }, // the Holocene begins, 11,700 years ago
  { name: 'First cities', from: -3299 }, // Britannica: the Bronze Age and writing, in the Near East
  { name: 'Classical world', from: -799 },
  { name: 'Middle Ages', from: 500 },
  { name: 'Early modern', from: 1500 },
  { name: 'Industrial age', from: 1800 },
  { name: 'World wars', from: 1914 },
  { name: 'Since 1945', from: 1945 },
];
AGES.forEach((a, i) => {
  a.i = i;
  a.to = AGES[i + 1]?.from ?? NOW + 1;
});
export let stripWidth = 0;
// Give every age its width from the records that begin in it: a base, and a little more for each
export function layAges(pins = []) {
  stripWidth = 0;
  for (const a of AGES) {
    a.count = pins.reduce((n, p) => n + (p.start >= a.from && p.start < a.to), 0);
    a.width = Math.round(380 + 1.5 * a.count);
    a.x = stripWidth;
    stripWidth += a.width;
  }
}
layAges();
export const clampT = t => Math.min(presentT(), Math.max(EARTH, t));
export const ageAt = t => AGES.find(a => t < a.to) || AGES[AGES.length - 1];
// a date's place on the strip, in pixels from its start, and the date at a place
export function xOf(t) {
  const a = ageAt(t);
  return a.x + ((Math.max(EARTH, Math.min(t, a.to)) - a.from) / (a.to - a.from)) * a.width;
}
export function tOf(x) {
  const a = AGES.find(a => x < a.x + a.width) || AGES[AGES.length - 1];
  return clampT(a.from + Math.min(1, Math.max(0, (x - a.x) / a.width)) * (a.to - a.from));
}
// How far from the needle a record may lie and still show, in pixels: the lit band. Ages with few records get a wider one.
export const bandHalf = t => (ageAt(t).count < 100 ? 70 : 32);
export function windowAt(t) {
  const x = xOf(t),
    h = bandHalf(t);
  return { from: tOf(x - h), to: tOf(x + h) };
}
