import { Box, tolkaPush, fInt, fBytes, tillZigzag, SIGNALER } from './protokoll.js';
import { KNAPPAR, REGLER, nagotOppet } from './funktioner.js';

const $ = id => document.getElementById(id);
let bil = {}, box = null, demo = null, visaKnappar = false, vakenLas = null;
const logg = [];
const skrivLogg = s => { logg.push(new Date().toTimeString().slice(0, 8) + ' ' + s); if (logg.length > 300) logg.shift(); };
const status = s => { $('status').textContent = s; skrivLogg(s); };

function telefonId() {
  const nytt = () => '{' + crypto.randomUUID() + '}';
  try { let id = localStorage.getItem('telefonId'); if (!id) localStorage.setItem('telefonId', id = nytt()); return id; }
  catch { return nytt(); }
}

// ---------- visning ----------
const tal = (v, d = 0) => v === undefined ? '–' : v.toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const farStyra = () => bil.vaxel === 1 && !bil.fart && (!!demo || !!box?.klar);

function rita() {
  $('fart').textContent = tal(bil.fart);
  document.querySelectorAll('#vaxel span').forEach((e, i) => e.classList.toggle('pa', bil.vaxel === i + 1));
  $('blinkV').classList.toggle('pa', bil.blinkV === 2); // 2 = lampan lyser, 1 = mörk fas i blinket
  $('blinkH').classList.toggle('pa', bil.blinkH === 2);
  $('dodV').classList.toggle('pa', bil.dodVinkelV === 1 || bil.dodVinkelV === 2);
  $('dodH').classList.toggle('pa', bil.dodVinkelH === 1 || bil.dodVinkelH === 2);
  $('soc').textContent = tal(bil.soc);
  $('socfyll').style.width = (bil.soc ?? 0) + '%';
  $('socfyll').classList.toggle('lag', bil.soc <= 15);
  $('rackvidd').textContent = tal(bil.rackviddKm);
  const kw = bil.spanning === undefined || bil.strom === undefined ? undefined : -bil.spanning * bil.strom / 1000;
  $('effekt').textContent = tal(kw, kw !== undefined && Math.abs(kw) < 10 ? 1 : 0);
  $('effektnamn').textContent = kw < 0 ? 'Till batteriet' : 'Från batteriet';
  const andel = kw === undefined ? 0 : Math.min(1, Math.abs(kw) / (kw < 0 ? 80 : 200));
  $('uttag').style.width = kw > 0 ? andel * 100 + '%' : 0;
  $('regen').style.width = kw < 0 ? andel * 100 + '%' : 0;
  $('ute').textContent = tal(bil.uteTemp);
  $('cell').textContent = tal(bil.cellTempMax);
  $('kwh').textContent = tal(bil.kvarKwh === undefined || bil.buffertKwh === undefined ? undefined : bil.kvarKwh - bil.buffertKwh, 1);
  const regel = REGLER.find(r => r.nar(bil));
  const oppet = nagotOppet(bil);
  $('meddelande').textContent = regel ? regel.text(bil) : oppet.length ? 'Öppet: ' + oppet.join(', ')
    : bil.last === 1 ? 'Låst, allt stängt' : bil.vaxel ? 'Allt stängt' : '';
  $('meddelande').classList.toggle('varning', !!regel);
  const far = farStyra();
  $('knappar').hidden = !visaKnappar;
  document.querySelectorAll('#knappar button').forEach(b => b.disabled = !far);
  $('sparr').textContent = far ? 'Bilen står i P. Knapparna är aktiva.' : 'Knapparna är spärrade tills bilen är ansluten och står i P.';
}
const taEmot = v => { Object.assign(bil, v); rita(); };

// ---------- knappar ----------
for (const k of KNAPPAR) {
  const b = document.createElement('button');
  b.textContent = k.namn; let timer = null;
  const ater = () => { clearTimeout(timer); timer = null; b.textContent = k.namn; b.classList.remove('fraga'); };
  b.onclick = async () => {
    if (!farStyra()) return;
    if (k.fraga && !timer) { b.textContent = 'Tryck igen'; b.classList.add('fraga'); timer = setTimeout(ater, 3000); return; }
    ater();
    if (demo) { status(`Demo: ${k.namn}`); demo.kommando(k); return; }
    try { await box.kommando(k.atgard, k.varden); status(`${k.namn}: skickat`); }
    catch (e) { status(e.message); }
  };
  $('knapplista').append(b);
}

// ---------- anslutning ----------
async function hallVaken() { try { vakenLas = await navigator.wakeLock?.request('screen'); } catch { /* inget krav */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && (box?.klar || demo)) hallVaken(); });
function slut(textrad) {
  clearInterval(demo?.timer); demo = null; box = null; bil = {};
  $('anslut').textContent = 'Anslut'; $('anslut').disabled = false; $('demo').hidden = false;
  vakenLas?.release?.().catch(() => {}); rita(); status(textrad);
}
$('anslut').onclick = async () => {
  if (demo) return slut('Inte ansluten');
  if (box) return box.koppla_fran();
  const hinder = Box.stod();
  if (hinder) return status(hinder);
  bil = {}; $('anslut').disabled = true; $('demo').hidden = true;
  const min = box = new Box({ paVarden: v => box === min && taEmot(v), paStatus: status, paLogg: skrivLogg,
    paFrankoppling: () => box === min && slut('Anslutningen bröts') });
  try {
    await min.anslut(telefonId());
    $('anslut').textContent = 'Koppla från'; $('anslut').disabled = false; hallVaken(); rita();
  } catch (e) {
    box = null; min.koppla_fran();
    slut(e.name === 'NotFoundError' ? 'Ingen box vald. Stäng S3XY-appen helt om boxen inte syns.' : e.message);
  }
};

// Demon bygger riktiga protokollmeddelanden, så att samma tolk används som i bilen.
const NR = Object.fromEntries(Object.entries(SIGNALER).map(([f, s]) => [s[0], [Number(f), ...s.slice(1)]]));
export const byggPush = o => new Uint8Array([...fInt(1, 16), ...fBytes(25, Object.entries(o).flatMap(([n, v]) => {
  const [f, typ, skala] = NR[n]; const r = Math.round(v / skala); return fInt(f, typ === 'z' ? tillZigzag(r) : r); }))]);
$('demo').onclick = () => {
  let t = 0; const send = o => taEmot(tolkaPush(byggPush(o)));
  send({ vaxel: 1, fart: 0, soc: 78, rackviddKm: 359, spanning: 389.4, strom: -1.6, uteTemp: 6, cellTempMax: 21, packKwh: 74.26,
    kvarKwh: 58, buffertKwh: 3.34, blinkV: 0, blinkH: 0, dorrVF: 2, dorrHF: 2, dorrVB: 2, dorrHB: 2, frunk: 2, baklucka: 2, last: 0 });
  demo = { kommando: k => { const n = { 2: 'frunk', 3: 'baklucka' }[k.atgard]; if (n) send({ [n]: bil[n] === 1 ? 2 : 1 }); } };
  demo.timer = setInterval(() => {
    t += .2; const s = t % 60;                                  // 20 s i P, sedan en kort tur
    if (s < 20) return send({ vaxel: 1, fart: 0, strom: -1.6, blinkV: 0, blinkH: 0 });
    const f = s < 30 ? (s - 20) * 7 : s < 48 ? 70 + Math.sin(s) * 3 : Math.max(0, 70 - (s - 48) * 7);
    const kw = s < 30 ? 30 + f * 1.4 : s < 48 ? 13 + Math.sin(s * 2) * 6 : f > 0 ? -45 * f / 70 : 1;
    const blink = Math.floor(t / .4) % 2 ? 2 : 1;
    send({ vaxel: 4, fart: f, strom: -kw * 1000 / 389.4, blinkV: s > 33 && s < 38 ? blink : 0, blinkH: s > 44 && s < 52 ? blink : 0, frunk: 2, baklucka: 2 });
  }, 200);
  $('demo').hidden = true; $('anslut').textContent = 'Avsluta demo'; status('Demo, inte din bil'); hallVaken();
};
$('visa').onclick = () => { visaKnappar = !visaKnappar; $('visa').setAttribute('aria-expanded', visaKnappar); rita(); };
$('kopiera').onclick = async () => {
  const t = ['Bilpanel, logg', navigator.userAgent, ...logg, 'Senaste värden: ' + JSON.stringify(bil)].join('\n');
  try { await navigator.clipboard.writeText(t); status('Loggen är kopierad'); } catch { status('Kunde inte kopiera loggen'); }
};
rita();
status(Box.stod() ?? 'Inte ansluten');
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
