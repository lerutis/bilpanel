// HÄR BYGGER DU EGNA FUNKTIONER.
// "b" är bilens senaste värden, till exempel b.fart, b.soc, b.uteTemp. Alla namn finns i SIGNALER i protokoll.js.

const oppen = v => v !== undefined && [1, 3, 4, 5].includes(v);
export const nagotOppet = b => [['dorrVF', 'vänster fram'], ['dorrHF', 'höger fram'], ['dorrVB', 'vänster bak'],
  ['dorrHB', 'höger bak'], ['frunk', 'frunken'], ['baklucka', 'bakluckan']].filter(([k]) => oppen(b[k])).map(([, n]) => n);

// Knappar. atgard = nummer i Commanderns lista, varden = argument.
// fraga: true kräver två tryck. Alla knappar är spärrade om bilen inte står i P.
export const KNAPPAR = [
  { namn: 'Frunk', atgard: 2, fraga: true },
  { namn: 'Baklucka', atgard: 3, fraga: true },
  { namn: 'Handskfack', atgard: 1 },
  { namn: 'Speglar', atgard: 7 },
  { namn: 'Laddlucka', atgard: 8 },
  { namn: 'Varningsblinkers', atgard: 10 },
  { namn: 'Kupé 21°', atgard: 62, varden: [21] },
  { namn: 'Stolsvärme', atgard: 25, varden: [3] },
];

// Regler. Första regeln vars "nar" är sann visas som meddelande på panelen.
export const REGLER = [
  { nar: b => b.vaxel > 1 && nagotOppet(b).length > 0, text: b => 'Öppet: ' + nagotOppet(b).join(', ') },
  { nar: b => b.soc !== undefined && b.soc <= 15, text: b => `Låg laddning, ${b.soc} %` },
  { nar: b => b.uteTemp !== undefined && b.uteTemp <= 3, text: b => `Risk för halka, ${b.uteTemp}° ute` },
];
