// The viewer's shared state: the date, scale, filters, layers, loaded pins and the open record. One object, imported
// by every module that reads or changes it.
// The opening date: 500 BCE, which is astronomical year -499 (there is no year 0)
export const DEFAULT_T = -499;
export const state = {
  t: DEFAULT_T,
  moved: false, // the visitor moved the date by hand since an entry last set it, so Back leaves it alone
  fossils: true,
  plateEdges: false,
  vitals: true, // set from the visitor's last choice in vitals.js
  vitalCurve: 'temp',
  borders: true,
  people: true, // where people lived, and the cities, at the date (people.js)
  cities: true,
  paths: false,
  coastlines: false,
  clouds: false,
  realSun: false,
  pins: [],
  selected: null,
  alt: 1.9,
  topics: new Set(), // topics chosen over the globe; none chosen shows every topic
  any: false, // show every date at once (the list's “Any date”)
  impOff: new Set(),
  regions: new Set(), // regions chosen in the legend; none chosen shows every region
  kinds: new Set(), // kinds chosen (person, place, event…); none chosen shows every kind
  seqPaused: false, // the film stands still
};
