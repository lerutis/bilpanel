// Pratar med S3XY Commander över Web Bluetooth.
// Porterad från niklaswa/S3XYCommander (MIT), se LICENSE.
// Lager: Bluetooth -> krypterad session (X25519 + AES-CTR) -> protobuf -> signaler.

export const SERVICE = '5857a678-87c6-11eb-8dcd-0242ac130003';
const NYCKELFRAS = 's3xy_enh'; // samma i alla boxar, publikt känd
const STATUS = ['Success', 'InvalidSecScheme', 'InvalidProto', 'TooManySessions', 'InvalidArgument',
  'InternalError', 'CryptoError', 'InvalidSession', 'NotSupported'];

// ---------- protobuf ----------
const varint = v => { let x = BigInt.asUintN(64, BigInt(v)); const o = [];
  while (x >= 128n) { o.push(Number(x & 127n) | 128); x >>= 7n; } o.push(Number(x)); return o; };
export const fInt = (f, v) => [...varint(f << 3), ...varint(v)];
export const fBytes = (f, b) => [...varint((f << 3) | 2), ...varint(b.length), ...b];
const text = s => new TextEncoder().encode(s);

export function tolka(bytes) { // -> [{f, w, v}], v är BigInt eller Uint8Array
  const ut = []; let i = 0;
  const las = () => { let r = 0n, s = 0n;
    for (;;) { if (i >= bytes.length || s > 63n) throw new Error('avkortat meddelande');
      const b = bytes[i++]; r |= BigInt(b & 127) << s; if (!(b & 128)) return r; s += 7n; } };
  while (i < bytes.length) {
    const t = Number(las()), f = t >> 3, w = t & 7;
    if (w === 0) ut.push({ f, w, v: las() });
    else {
      const n = w === 2 ? Number(las()) : w === 1 ? 8 : w === 5 ? 4 : -1;
      if (n < 0 || i + n > bytes.length) throw new Error('avkortat meddelande');
      ut.push({ f, w, v: bytes.slice(i, i + n) }); i += n;
    }
  }
  return ut;
}
const hitta = (falt, nr) => falt.find(x => x.f === nr)?.v;
const zigzag = v => Number((v >> 1n) ^ -(v & 1n));
export const tillZigzag = n => n >= 0 ? n * 2 : -n * 2 - 1;

// ---------- signaler: fältnummer -> [namn, typ, skala] (z = signerat värde) ----------
export const SIGNALER = {
  27: ['uteTemp', 'z', 1], 28: ['spanning', 'u', .01], 29: ['strom', 'z', .1], 30: ['laddstatus', 'u', 1],
  32: ['maxRegenKw', 'u', .01], 33: ['maxUttagKw', 'u', .01],
  35: ['packKwh', 'u', .02], 36: ['kvarKwh', 'u', .02], 37: ['buffertKwh', 'u', .01],
  41: ['cellTempMax', 'z', 1], 42: ['cellTempMin', 'z', 1],
  61: ['fart', 'u', 1], 63: ['blinkV', 'u', 1], 64: ['blinkH', 'u', 1], 65: ['broms', 'u', 1], 66: ['vaxel', 'u', 1],
  81: ['halvljus', 'u', 1], 82: ['helljus', 'u', 1],
  106: ['dodVinkelV', 'u', 1], 107: ['dodVinkelH', 'u', 1],
  111: ['soc', 'u', 1], 112: ['rackviddKm', 'u', 1.609344],
  113: ['dorrVF', 'u', 1], 114: ['dorrHF', 'u', 1], 115: ['dorrVB', 'u', 1], 116: ['dorrHB', 'u', 1],
  117: ['frunk', 'u', 1], 118: ['baklucka', 'u', 1], 119: ['last', 'u', 1],
};

export function tolkaPush(bytes) { // -> {namn: värde} med bara det som ändrats
  const yttre = tolka(bytes), ut = {};
  if (Number(hitta(yttre, 1) ?? 0) !== 16) return ut;
  const data = hitta(yttre, 25);
  if (!data) return ut;
  for (const { f, w, v } of tolka(data)) {
    const s = SIGNALER[f];
    if (s && w === 0) ut[s[0]] = Math.round((s[1] === 'z' ? zigzag(v) : Number(v)) * s[2] * 1000) / 1000;
  }
  return ut;
}

export const byggKommando = (atgard, varden = [1]) => new Uint8Array([...fInt(1, 28),
  ...fBytes(39, fBytes(1, [...fInt(1, atgard), ...fInt(2, 0), ...fBytes(3, varden.flatMap(varint))]))]);

// ---------- AES-CTR med räknare som löper över hela sessionen ----------
class Strom {
  constructor(nyckel, iv) { this.nyckel = nyckel; this.iv = iv; this.pos = 0; }
  async kor(data) {
    const hopp = this.pos % 16;
    let n = BigInt('0x' + [...this.iv].map(b => b.toString(16).padStart(2, '0')).join('')) + BigInt((this.pos - hopp) / 16);
    this.pos += data.length;
    const counter = new Uint8Array(16);
    for (let i = 15; i >= 0; i--) { counter[i] = Number(n & 255n); n >>= 8n; }
    const inn = new Uint8Array(hopp + data.length); inn.set(data, hopp);
    const ut = await crypto.subtle.encrypt({ name: 'AES-CTR', counter, length: 128 }, this.nyckel, inn);
    return new Uint8Array(ut).slice(hopp);
  }
}

const sov = ms => new Promise(r => setTimeout(r, ms));
const bytesAv = dv => new Uint8Array(dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength));

export class Box {
  constructor({ paVarden, paStatus, paLogg, paFrankoppling }) {
    Object.assign(this, { paVarden, paStatus, paLogg, paFrankoppling });
    this.ko = Promise.resolve(); this.klar = false;
  }

  static stod() {
    if (!window.isSecureContext) return 'Sidan måste öppnas via https för att få använda Bluetooth.';
    if (!navigator.bluetooth) return 'Den här webbläsaren saknar Bluetooth-stöd. Använd Chrome på Android, Windows eller Mac. Safari och iPad fungerar inte.';
    return null;
  }

  async anslut(telefonId) {
    this.paStatus('Välj din Commander i listan');
    const enhet = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
    this.enhet = enhet;
    enhet.addEventListener('gattserverdisconnected', () => { this.klar = false; this.paFrankoppling(); }, { once: true });
    this.paStatus('Ansluter');
    const gatt = await enhet.gatt.connect();
    const tjanst = await gatt.getPrimaryService(SERVICE);
    const kanaler = {};
    for (const k of await tjanst.getCharacteristics()) {
      try {
        const d = await k.getDescriptor(0x2901);
        kanaler[new TextDecoder().decode(await d.readValue()).replace(/\0/g, '').trim()] = k;
      } catch { /* kanal utan namn används inte */ }
    }
    this.paLogg('Kanaler: ' + Object.keys(kanaler).join(', '));
    const { 'prov-session': session, enhapi, 'push-enhapi': push } = kanaler;
    if (!session || !enhapi || !push) throw new Error('Boxen svarade, men saknar väntade kanaler. Firmwaren kan ha ändrats.');
    this.enhapi = enhapi;

    push.addEventListener('characteristicvaluechanged', e => {
      const b = bytesAv(e.target.value);
      try { this.paVarden(tolkaPush(b)); } catch (fel) { this.paLogg(`Kunde inte tolka push (${b.length} byte): ${fel.message}`); }
    });
    await push.startNotifications();

    this.paStatus('Säker handskakning');
    await this.#handskaka(session);
    await this.#registrera(telefonId);
    const falt = Object.keys(SIGNALER).map(Number);
    await this.#begar(new Uint8Array([...fInt(1, 124), ...fBytes(135, fBytes(13, falt.flatMap(varint)))]), 'Prenumeration');
    this.klar = true;
    this.paStatus('Ansluten');
  }

  async #skrivLas(kanal, data) { await kanal.writeValueWithResponse(data); return bytesAv(await kanal.readValue()); }

  async #handskaka(kanal) {
    let par;
    try { par = await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits']); }
    catch { throw new Error('Webbläsaren är för gammal (saknar X25519). Uppdatera Chrome.'); }
    const min = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
    const paket = inre => new Uint8Array([...fInt(2, 1), ...fBytes(11, inre)]);
    const svar = (b, nr) => { const s = hitta(tolka(b), 11); if (!s) throw new Error('Oväntat svar i handskakningen');
      const r = hitta(tolka(s), nr); if (!r) throw new Error('Oväntat svar i handskakningen');
      const f = tolka(r), st = Number(hitta(f, 1) ?? 0); if (st) throw new Error('Handskakningen nekades: ' + (STATUS[st] ?? st)); return f; };

    const s0 = svar(await this.#skrivLas(kanal, paket([...fInt(1, 0), ...fBytes(20, [...fBytes(1, min), ...fInt(2, 1)])])), 21);
    const deras = hitta(s0, 2), iv = hitta(s0, 3);
    if (deras?.length !== 32 || iv?.length !== 16) throw new Error('Oväntad nyckellängd från boxen');
    const pub = await crypto.subtle.importKey('raw', deras, { name: 'X25519' }, false, []);
    const delad = new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: pub }, par.privateKey, 256));
    const fras = new Uint8Array(await crypto.subtle.digest('SHA-256', text(NYCKELFRAS)));
    const nyckel = await crypto.subtle.importKey('raw', delad.map((b, i) => b ^ fras[i]), 'AES-CTR', false, ['encrypt']);
    this.strom = new Strom(nyckel, iv);

    const bevis = await this.strom.kor(deras);
    const s1 = svar(await this.#skrivLas(kanal, paket([...fInt(1, 2), ...fBytes(22, [...fBytes(2, bevis), ...fInt(3, 1)])])), 23);
    const kontroll = await this.strom.kor(hitta(s1, 3) ?? new Uint8Array());
    if (kontroll.length !== 32 || kontroll.some((b, i) => b !== min[i])) throw new Error('Krypteringen stämmer inte överens med boxen');
    this.paLogg('Handskakning klar');
  }

  // Räknaren kräver strikt ordning, därför går allt genom en kö.
  #fraga(klartext) {
    const jobb = this.ko.then(async () => {
      const svar = await this.strom.kor(await this.#skrivLas(this.enhapi, await this.strom.kor(klartext)));
      const inre = tolka(svar).find(x => x.w === 2)?.v ?? new Uint8Array();
      return Number(hitta(tolka(inre), 1) ?? 0);
    });
    this.ko = jobb.catch(() => {});
    return jobb;
  }
  async #begar(klartext, vad) {
    const st = await this.#fraga(klartext);
    this.paLogg(`${vad}: ${STATUS[st] ?? st}`);
    if (st) throw new Error(`${vad} nekades: ${STATUS[st] ?? st}`);
  }

  async #registrera(telefonId) {
    const begaran = new Uint8Array([...fInt(1, 32), ...fBytes(43, fBytes(1, text(telefonId)))]);
    for (let i = 0; i < 30; i++) {
      const st = await this.#fraga(begaran);
      if (!st) return this.paLogg('Enheten är godkänd');
      if (!i) this.paLogg('Ny enhet, väntar på godkännande: ' + (STATUS[st] ?? st));
      this.paStatus('Dubbeltryck på höger rattknapp');
      await sov(2000);
    }
    throw new Error('Boxen godkände inte enheten. Försök igen och dubbeltryck på höger rattknapp.');
  }

  kommando(atgard, varden) { return this.#begar(byggKommando(atgard, varden), `Kommando ${atgard} [${varden ?? 1}]`); }
  koppla_fran() { this.enhet?.gatt.disconnect(); }
}
