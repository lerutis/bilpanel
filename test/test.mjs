// Simulerad Commander. Kryptot körs i Node, alltså inte med appens egen kod.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert';
import * as C from 'node:crypto'; import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const rot = path.resolve(import.meta.dirname, '..');
const typ = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(rot, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': typ[path.extname(f)] ?? 'text/plain' }); r.end(fs.readFileSync(f)); });
await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`;

const las = b => { const o = {}; let i = 0; const v = () => { let r = 0, m = 1; for (;;) { const x = b[i++]; r += (x & 127) * m; if (x < 128) return r; m *= 128; } };
  while (i < b.length) { const t = v(), f = Math.floor(t / 8); if (t % 8 === 2) { const n = v(); o[f] = b.subarray(i, i += n); } else o[f] = v(); } return o; };
const vi = n => { const o = []; while (n > 127) { o.push(n % 128 | 128); n = Math.floor(n / 128); } return Buffer.from([...o, n]); };
const I = (f, n) => Buffer.concat([vi(f * 8), vi(n)]), B = (f, b) => Buffer.concat([vi(f * 8 + 2), vi(b.length), b]);
let steg, nyckel, ci, appPub, minPub, nekaKvar, kommandon = [], prenumeration;
const box = (kanal, hex) => {
  let d = Buffer.from(hex, 'hex');
  if (kanal === 'prov-session') {
    const s = las(las(d)[11]);
    if (s[1] === 0) {
      assert.equal(las(s[20])[2], 1); appPub = Buffer.from(las(s[20])[1]);
      const p = C.generateKeyPairSync('x25519'); minPub = p.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
      const deras = C.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b656e032100', 'hex'), appPub]), format: 'der', type: 'spki' });
      const delad = C.diffieHellman({ privateKey: p.privateKey, publicKey: deras }), h = C.createHash('sha256').update('s3xy_enh').digest();
      const iv = Buffer.alloc(16, 0xff); // tvingar fram överslag i räknaren
      ci = C.createCipheriv('aes-256-ctr', delad.map((x, i) => x ^ h[i]), iv);
      return B(11, Buffer.concat([I(1, 1), B(21, Buffer.concat([B(2, minPub), B(3, iv)]))])).toString('hex');
    }
    assert.deepEqual(ci.update(las(s[22])[2]), minPub);
    return B(11, Buffer.concat([I(1, 3), B(23, B(3, ci.update(appPub)))])).toString('hex');
  }
  d = ci.update(d); const m = las(d); let st = 0;
  if (m[1] === 32) { assert.match(las(m[43])[1].toString(), /^\{[0-9a-f-]{36}\}$/); st = nekaKvar-- > 0 ? 4 : 0; }
  else if (m[1] === 124) prenumeration = [...las(m[135])[13]];
  else if (m[1] === 28) { const k = las(las(m[39])[1]); kommandon.push([k[1], ...k[3]]); }
  else assert.fail('okänt meddelande ' + m[1]);
  return ci.update(Buffer.concat([I(1, m[1] + 1), B(m[1] + 12, st ? I(1, st) : Buffer.alloc(0))])).toString('hex');
};
const b = await chromium.launch({ executablePath: process.env.CHROME }); const c = await b.newContext({ viewport: { width: 1180, height: 740 } });
const p = await c.newPage(); const fel = []; p.on('pageerror', e => fel.push(e.message)); p.on('console', m => m.type() === 'error' && fel.push(m.text()));
await p.exposeFunction('boxSvar', box);
await p.addInitScript(() => {
  const hex = u => [...u].map(x => x.toString(16).padStart(2, '0')).join(''), av = h => new Uint8Array(h.match(/../g)?.map(x => parseInt(x, 16)) ?? []);
  const kanal = namn => Object.assign(new EventTarget(), { svar: '', async getDescriptor() { return { readValue: async () => new DataView(new TextEncoder().encode(namn).buffer) }; },
    async writeValueWithResponse(d) { this.svar = await boxSvar(namn, hex(new Uint8Array(d))); }, async readValue() { return new DataView(av(this.svar).buffer); }, async startNotifications() {} });
  const kk = ['prov-session', 'proto-ver', 'enhapi', 'push-enhapi'].map(kanal);
  window.push = h => { kk[3].value = new DataView(av(h).buffer); kk[3].dispatchEvent(new Event('characteristicvaluechanged')); };
  const enhet = Object.assign(new EventTarget(), { gatt: { connect: async () => ({ getPrimaryService: async () => ({ getCharacteristics: async () => kk }) }), disconnect: () => enhet.dispatchEvent(new Event('gattserverdisconnected')) } });
  window.bryt = () => enhet.gatt.disconnect();
  Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => enhet } });
});
await p.goto(url); const T = id => p.textContent('#' + id); const vanta = s => p.waitForFunction(s => document.getElementById('status').textContent === s, s);
nekaKvar = 1; await p.click('#anslut'); await vanta('Dubbeltryck på höger rattknapp'); await vanta('Ansluten');
assert(prenumeration.includes(66) && prenumeration.includes(111));
// Riktiga meddelanden, inspelade i en Model 3 av källprojektet
await p.click('#visa'); assert(await p.isDisabled('#knapplista button'), 'spärrat innan växel är känd');
await p.evaluate(() => { push('0810ca0128d801208002a33c900294069802811da002d416a802ce02c80242d802eb0fd00324f8064d8007df01'); push('0810ca0117e00199b002e8011f900401e804b218f0049206f804de3c'); });
assert.equal(await T('soc'), '77'); assert.equal(await T('rackvidd'), '359'); assert.equal(await T('ute'), '16'); assert.equal(await T('cell'), '33'); assert.equal(await T('kwh'), '54,7'); assert.equal(await T('effekt'), '0,6');
assert.equal(await T('vaxel span.pa').catch(() => p.textContent('#vaxel .pa')), 'P');
const frunk = p.locator('#knapplista button').first();
await frunk.click(); assert.equal(kommandon.length, 0, 'ett tryck skickar inget'); await frunk.click(); await vanta('Frunk: skickat');
await p.click('text=Kupé 21°'); await vanta('Kupé 21°: skickat'); assert.deepEqual(kommandon, [[2, 1], [62, 21]]);
await p.evaluate(() => push('0810ca0103900404')); assert(await p.isDisabled('#knapplista button'), 'spärrat i D');
await p.evaluate(() => push('0810ca01')); assert.equal(await p.textContent('#vaxel .pa'), 'D', 'trasigt meddelande kraschar inte');
await p.evaluate(() => bryt()); assert.equal(await T('status'), 'Anslutningen bröts'); assert.equal(await T('fart'), '–', 'gamla värden rensas');
// Demo och bilder
await p.click('#demo'); await p.waitForTimeout(500);
if (process.env.BILDER) { await p.screenshot({ path: process.env.BILDER + '/platta.png' }); for (const [n, w, h] of [['mobil', 390, 800], ['liggande', 800, 380]]) { await p.setViewportSize({ width: w, height: h }); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' svämmar över'); await p.screenshot({ path: `${process.env.BILDER}/${n}.png` }); }
  await p.setViewportSize({ width: 1180, height: 740 }); await p.click('#visa'); await p.waitForTimeout(35500); await p.screenshot({ path: process.env.BILDER + '/kor.png' }); }
assert.deepEqual(fel, []); console.log('Alla tester gick igenom'); await b.close(); srv.close();
