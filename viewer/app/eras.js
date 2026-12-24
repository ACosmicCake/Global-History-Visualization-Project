// Named eras of human history for the bands along the clock, when it is zoomed in past the geological periods. One
// unbroken sequence, so the bands never overlap; where historians draw a line differently by region, the band follows
// the convention for the Near East and Europe (the oldest written chronology) and says so. Years are astronomical
// (-3299 is 3300 BCE). This list is a draft for checking: each era cites the reference whose dates it uses.
export const HISTORY_ERAS = [
  // Encyclopaedia Britannica, "Paleolithic Period": the Upper Paleolithic from about 50,000 to 10,000 years ago
  { name: 'Upper Paleolithic', from: -48000, to: -9999, color: '#4a4436', note: 'the late Old Stone Age' },
  // Britannica, "Neolithic": farming begins in the Near East about 10,000 BCE
  { name: 'Neolithic', from: -9999, to: -3299, color: '#54502f', note: 'farming begins; Near East dates' },
  // Britannica, "Bronze Age": about 3300 to 1200 BCE in the Near East
  { name: 'Bronze Age', from: -3299, to: -1199, color: '#6a5030', note: 'Near East and Europe' },
  // Britannica, "Iron Age": from about 1200 BCE in the Near East, until classical antiquity
  { name: 'Iron Age', from: -1199, to: -499, color: '#4f4a48', note: 'Near East and Europe' },
  // Britannica, "classical antiquity": Greek and Roman civilization, here from about 500 BCE to 500 CE
  { name: 'Classical antiquity', from: -499, to: 500, color: '#3e5170', note: 'the Mediterranean world' },
  // Britannica, "Middle Ages": about 500 to 1500 CE in Europe
  { name: 'Middle Ages', from: 500, to: 1500, color: '#5a3f56', note: 'Europe' },
  // Britannica, "early modern period": about 1500 to 1800
  { name: 'Early modern', from: 1500, to: 1800, color: '#3f5a52', note: 'from the voyages of discovery' },
  // Britannica, "Industrial Revolution" (from about 1760 in Britain) to the outbreak of World War I
  { name: 'Industrial age', from: 1800, to: 1914, color: '#5a4a3a', note: 'to the First World War' },
  // Britannica, "World War I" (1914–18) and "World War II" (1939–45), with the years between
  { name: 'World wars', from: 1914, to: 1945, color: '#6a3a3a', note: '1914 to 1945' },
  // Britannica, "Cold War": 1945 to 1991
  { name: 'Cold War', from: 1945, to: 1991, color: '#36506a', note: '1945 to 1991' },
  { name: 'After the Cold War', from: 1991, to: 2027, color: '#3a5a6a', note: 'since 1991' },
];
