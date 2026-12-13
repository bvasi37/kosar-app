export const CATEGORIES: Record<string, string> = {
  'Zöldség és gyümölcs': '🥦', 'Pékáru': '🥖', 'Tejtermék és tojás': '🥛', 'Hús és hal': '🍗',
  'Fagyasztott': '🧊', 'Tartós élelmiszer': '🥫', 'Italok': '🧃', 'Egyéb': '🛍️',
};
export const UNITS = ['db', 'kg', 'dkg', 'g', 'l', 'dl', 'ml', 'csomag', 'doboz', 'üveg'];

// Szó eleji egyezés; a sorrend számít (pl. "fagyasztott borsó" előbb fagyasztott, mint zöldség).
const RULES: [string, string][] = [
  ['Fagyasztott', 'fagyasztott|mirelit|jégkrém|fagyi'],
  ['Tartós élelmiszer', 'paradicsompüré|paradicsomszósz|tésztaszósz|konzerv|rizs|tészta|spagetti|liszt|cukor|só$|olaj|olívaolaj|zab|müzli|méz|lencse|bab$|fűszer|bors$|ketchup|mustár|majonéz|lekvár|kakaó'],
  ['Italok', 'víz|ásványvíz|narancslé|almalé|üdítő|sör$|bor$|vörösbor|fehérbor|kávé|tea$|szörp|kóla'],
  ['Pékáru', 'kenyér|zsemle|kifli|bagett|kalács|croissant|muffin|pirítós|tortilla'],
  ['Tejtermék és tojás', 'tej|vaj$|sajt|túró|joghurt|kefir|tojás|mozzarella|parmezán|skyr|trappista|ricotta|mascarpone'],
  ['Hús és hal', 'csirke|pulyka|sertés|marha|darált|sonka|kolbász|szalámi|virsli|bacon|hal$|lazac|tonhal|hús'],
  ['Zöldség és gyümölcs', 'alma|banán|körte|narancs|citrom|eper|áfonya|szőlő|dinnye|avokádó|paradicsom|paprika|uborka|hagyma|fokhagyma|répa|sárgarépa|burgonya|krumpli|saláta|spenót|brokkoli|karfiol|cukkini|gomba|káposzta|borsó'],
];

export function guessCategory(name: string): string {
  const words = name.toLowerCase().split(/[\s,()-]+/).filter(Boolean);
  for (const [cat, pattern] of RULES) {
    const re = new RegExp(`^(?:${pattern})`);
    if (words.some(w => re.test(w))) return cat;
  }
  return 'Egyéb';
}

// "2 kg alma", "alma 2kg", "tojás 10", "tej"
export function parseItem(input: string): { name: string; qty: number; unit: string } | null {
  let s = input.trim().replace(/\s+/g, ' ');
  let qty = 1, unit = 'db';
  const num = '(\\d+(?:[.,]\\d+)?)';
  const u = `(?:\\s?(${UNITS.join('|')}))?`;
  const lead = s.match(new RegExp(`^${num}${u}\\s+(.+)$`, 'i'));
  const tail = s.match(new RegExp(`^(.+?)\\s+${num}${u}$`, 'i'));
  if (lead) { qty = +lead[1].replace(',', '.'); unit = (lead[2] || 'db').toLowerCase(); s = lead[3]; }
  else if (tail) { s = tail[1]; qty = +tail[2].replace(',', '.'); unit = (tail[3] || 'db').toLowerCase(); }
  if (!s || !(qty > 0)) return null;
  return { name: s.charAt(0).toUpperCase() + s.slice(1), qty, unit };
}

// Az azonosítót a telefon adja, így a tétel azonnal megjelenhet, és rögtön szerkeszthető is.
// (getRandomValues, mert a randomUUID sima http-n nem elérhető.)
export function newId(): string {
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));
}
