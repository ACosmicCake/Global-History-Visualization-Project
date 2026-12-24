// Written text as it should be read aloud: what a voice stumbles on (circa, dashes between years, units, symbols) is
// written out. Used by voice.js.
const UNITS = { 'km²': 'square kilometres', km: 'kilometres', cm: 'centimetres', mm: 'millimetres', m: 'metres', kg: 'kilograms', '°C': 'degrees Celsius', Ma: 'million years ago', ka: 'thousand years ago' };
export const spoken = text =>
  String(text ?? '')
    .replace(/\b(?:c|ca)\.\s?(?=\d)/g, 'around ')
    .replace(/\br\.\s?(?=\d)/g, 'ruled ')
    .replace(/(\d)\s?[–-]\s?(?=\d)/g, '$1 to ')
    .replace(/(\d)\s?(km²|km|cm|mm|m|kg|°C|Ma|ka)(?![\p{L}\d²])/gu, (_, n, u) => `${n} ${UNITS[u]}`)
    .replace(/CO₂/g, 'carbon dioxide')
    .replace(/\s*→\s*/g, ' to ')
    .replace(/\s&\s/g, ' and ')
    .replace(/~\s?(?=\d)/g, 'about ')
    .replace(/…/g, '.')
    .replace(/[“”"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
// one utterance a sentence: some browsers cut a voice off after about 15 seconds. An initial or a short abbreviation
// (J. C. Warren, St. Paul) does not end a sentence.
export const sentences = text => spoken(text).split(/(?<=[\p{L}\p{N}%)]{2}[.!?]['’)]?)(?<!\b(?:St|Dr|Mr|Mrs|vs|no)\.)\s+(?=[\p{Lu}\d'‘(])/u).filter(Boolean);
