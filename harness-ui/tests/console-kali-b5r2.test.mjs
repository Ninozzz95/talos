/*
 * TALOS Cyber B5, cablaggio giro 2 (16/12/2026): le cure del verificatore (GIALLO).
 *   R2-01 le chiavi delle ricevute: nessun lanciatore le imposta, quindi il server le carica o le crea DA SOLO nella cartella dati
 *         (`.cyber/chiavi-ricevute.env`, lo stesso formato di `harness-receipt-keypair.mjs`), solo quando servono e mai stampate.
 *   R2-02 l'interruttore: un collegamento (fisico, simbolico, giunzione) o una `.cyber` collegata lo tengono spento, con il motivo;
 *         un tetto di 4 KB; una lettura sola finché il file non cambia.
 *   R2-03 il mutante M6: stato acceso ma senza servizio ⇒ 200 { acceso, disponibile:false, mancano:['servizio'] }.
 *   R2-04 la riga «Funzioni cyber» in Impostazioni › Sicurezza e privacy: GET/POST `/api/v1/cyber/settings`, gettone, gesto, Origin.
 * ⛔ Nessun WSL: la casa Kali qui non c'è mai.
 */
import assert from 'node:assert/strict';
import { existsSync, linkSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect } from 'node:util';
import test from 'node:test';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';

const RADICE = fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(RADICE, p)).href);
const kds = await carica('src/kali-del-server.mjs');
const { createHttpApp } = await carica('src/http-app.mjs');
const { generateHarnessReceiptKeypair } = await carica('src/harness-receipt-keypair.mjs');
const FILE_INTERRUTTORE = '.cyber-impostazione.json';

test('R2-01 — senza la coppia nell\'ambiente le chiavi nascono da sole nella cartella dati, solo quando servono, e restano le stesse', () => {
  const dati = cartellaDiProva('talos-kali-r2-chiavi-');
  const cfg = kds.kaliConfigDelServer({ cartellaDati: dati });
  assert.ok(cfg.chiavi, 'c\'è sempre un portachiavi');
  const file = join(dati, '.cyber', 'chiavi-ricevute.env');
  assert.equal(JSON.stringify(cfg.chiavi).includes('PRIVATE'), false, 'la privata non esce da JSON.stringify');
  assert.equal(inspect(cfg.chiavi).includes('PRIVATE'), false, 'né dalla stampa');
  assert.equal(existsSync(file), false, 'prima di servire non nasce niente su disco');
  assert.match(cfg.chiavi.keyId, /^talos-harness-receipt-/u);
  assert.match(cfg.chiavi.chiavePrivata, new RegExp('^-----BEGIN ' + 'PRIVATE KEY-----', 'u'));
  assert.match(cfg.chiavi.chiavePubblica, /^-----BEGIN PUBLIC KEY-----/u);
  assert.ok(existsSync(file), 'il file nasce in <dati>/.cyber/chiavi-ricevute.env');
  const testo = readFileSync(file, 'utf8');
  for (const nome of ['TALOS_HARNESS_RECEIPT_PRIVATE_KEY_B64=', 'TALOS_HARNESS_RECEIPT_PUBLIC_KEY_B64=', 'TALOS_HARNESS_RECEIPT_KEY_ID=']) assert.ok(testo.includes(nome), nome);
  const dopo = kds.kaliConfigDelServer({ cartellaDati: dati });
  assert.equal(dopo.chiavi.keyId, cfg.chiavi.keyId, 'al riavvio si ricarica la stessa coppia, non una nuova');
  // la coppia dell'ambiente vince: niente file
  const altra = cartellaDiProva('talos-kali-r2-chiavi-amb-');
  const k = generateHarnessReceiptKeypair();
  const conAmbiente = kds.kaliConfigDelServer({ cartellaDati: altra, firmaRicevute: { keyId: k.keyId, chiavePrivata: Buffer.from(k.privateKeyBase64, 'base64').toString('utf8') } });
  assert.equal(conAmbiente.chiavi.keyId, k.keyId);
  assert.equal(existsSync(join(altra, '.cyber')), false);
});

test('R2-01b — una .cyber collegata altrove: niente chiavi e niente file fuori dalla cartella dati', (t) => {
  const dati = cartellaDiProva('talos-kali-r2-giu-');
  const fuori = cartellaDiProva('talos-kali-r2-fuori-');
  try { symlinkSync(fuori, join(dati, '.cyber'), 'junction'); } catch (e) { t.skip(`giunzione non creabile: ${e.code}`); return; }
  const cfg = kds.kaliConfigDelServer({ cartellaDati: dati });
  assert.equal(cfg.chiavi.chiavePrivata, undefined);
  assert.equal(existsSync(join(fuori, 'chiavi-ricevute.env')), false, 'la chiave non finisce fuori');
});

test('R2-02 — interruttore: collegamento fisico, .cyber giunzione, file troppo grande ⇒ spento col motivo; una lettura finché non cambia', (t) => {
  const dati = cartellaDiProva('talos-kali-r2-int-');
  const f = join(dati, FILE_INTERRUTTORE);
  const on = kds.interruttoreCyber(f);
  writeFileSync(f, '{"acceso":true}');
  assert.equal(on(), true);
  for (let i = 0; i < 50; i += 1) on();
  assert.equal(on.letture, 1, 'lo stesso file non si rilegge a ogni domanda');
  writeFileSync(f, '{"acceso":false}');
  assert.equal(on(), false, 'un cambio si vede subito');
  assert.equal(on.letture, 2);
  writeFileSync(f, `{"acceso":true}${' '.repeat(5000)}`);
  assert.equal(on(), false, 'oltre 4 KB: spento');
  assert.equal(on.motivo(), 'troppo-grande');
  // collegamento fisico verso un file con {"acceso":true}
  const altro = join(cartellaDiProva('talos-kali-r2-altro-'), 'x.json');
  writeFileSync(altro, '{"acceso":true}');
  const g = join(cartellaDiProva('talos-kali-r2-hl-'), FILE_INTERRUTTORE);
  linkSync(altro, g);
  const onG = kds.interruttoreCyber(g);
  assert.equal(onG(), false, 'un collegamento fisico non accende');
  assert.equal(onG.motivo(), 'collegamento');
  // giunzione su .cyber
  const d2 = cartellaDiProva('talos-kali-r2-int2-');
  writeFileSync(join(d2, FILE_INTERRUTTORE), '{"acceso":true}');
  const on2 = kds.interruttoreCyber(join(d2, FILE_INTERRUTTORE));
  assert.equal(on2(), true);
  try { symlinkSync(cartellaDiProva('talos-kali-r2-fuori2-'), join(d2, '.cyber'), 'junction'); } catch (e) { t.diagnostic(`giunzione non creabile: ${e.code}`); return; }
  assert.equal(on2(), false, 'una .cyber collegata spegne tutto');
  assert.equal(on2.motivo(), 'collegamento');
  // collegamento simbolico (spesso EPERM su Windows senza privilegi)
  const d3 = cartellaDiProva('talos-kali-r2-sl-');
  try { symlinkSync(altro, join(d3, FILE_INTERRUTTORE), 'file'); } catch (e) { t.diagnostic(`symlink non creabile: ${e.code}`); return; }
  const on3 = kds.interruttoreCyber(join(d3, FILE_INTERRUTTORE));
  assert.equal(on3(), false);
  assert.equal(on3.motivo(), 'collegamento');
});

async function appDiProva(t, opzioni) {
  const TOKEN = 'g'.repeat(43);
  const app = createHttpApp({ token: TOKEN, staticHandler: async () => null, ...opzioni });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const porta = server.address().port;
  const base = `http://127.0.0.1:${porta}`;
  const chiama = (metodo, via, { headers = {}, corpo = null } = {}) => new Promise((ok, ko) => {
    const r = request({ host: '127.0.0.1', port: porta, method: metodo, path: via, headers }, (rs) => {
      let b = ''; rs.setEncoding('utf8'); rs.on('data', (x) => { b += x; });
      rs.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} ok({ status: rs.statusCode, json: j, testo: b, headers: rs.headers }); });
    });
    r.on('error', ko); if (corpo !== null) r.write(typeof corpo === 'string' ? corpo : JSON.stringify(corpo)); r.end();
  });
  const ingresso = await chiama('GET', `/?token=${TOKEN}`);
  const conCookie = { Cookie: String(ingresso.headers['set-cookie'] ?? '').split(';')[0] };
  const gesto = { ...conCookie, Origin: base, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' };
  return { chiama, conCookie, gesto, base, porta };
}

test('R2-03 — (mutante M6) accese ma senza servizio: lo stato dice 200 «manca il servizio», le altre rotte 503', async (t) => {
  const { chiama, conCookie } = await appDiProva(t, { funzioniCyberAccese: () => true });
  const stato = await chiama('GET', '/api/v1/cyber/kali/stato', { headers: conCookie });
  assert.equal(stato.status, 200, stato.testo);
  assert.deepEqual(stato.json.data, { acceso: true, disponibile: false, mancano: ['servizio'] });
  const carte = await chiama('GET', '/api/v1/cyber/kali/carte', { headers: conCookie });
  assert.equal(carte.status, 503);
  assert.equal(carte.json.error.code, 'KALI_NON_CONFIGURATA');
});

test('R2-04 — la riga di Impostazioni scrive l\'interruttore: gettone, gesto e Origin; lo stato spento dice il motivo', async (t) => {
  const dati = cartellaDiProva('talos-kali-r2-imp-');
  const file = join(dati, FILE_INTERRUTTORE);
  const funzioniCyberAccese = kds.interruttoreCyber(file);
  const { chiama, conCookie, gesto, porta } = await appDiProva(t, { funzioniCyberAccese, impostazioneCyber: kds.impostazioneCyber(file, funzioniCyberAccese) });
  const VIA = '/api/v1/cyber/settings';
  assert.equal((await chiama('GET', VIA)).status, 401, 'senza gettone niente');
  assert.equal((await chiama('POST', VIA, { headers: { 'Content-Type': 'application/json' }, corpo: { acceso: true } })).status, 401);
  const letta = await chiama('GET', VIA, { headers: conCookie });
  assert.equal(letta.status, 200, letta.testo);
  assert.deepEqual(letta.json.data, { acceso: false });
  for (const [nome, h] of [['Origin estraneo', { ...gesto, Origin: 'http://evil.example' }], ['altra porta', { ...gesto, Origin: `http://127.0.0.1:${porta + 1}` }],
    ['senza Sec-Fetch-Site', { ...gesto, 'Sec-Fetch-Site': undefined }], ['text/plain', { ...gesto, 'Content-Type': 'text/plain' }]]) {
    const headers = Object.fromEntries(Object.entries(h).filter(([, v]) => v !== undefined));
    const r = await chiama('POST', VIA, { headers, corpo: { acceso: true } });
    assert.equal(r.status, 403, `${nome}: ${r.testo}`);
    assert.equal(existsSync(file), false, `${nome}: il file non nasce`);
  }
  for (const corpo of [{ acceso: 'true' }, { acceso: true, altro: 1 }, [true]]) {
    assert.equal((await chiama('POST', VIA, { headers: gesto, corpo })).status, 400, JSON.stringify(corpo));
  }
  const accesa = await chiama('POST', VIA, { headers: gesto, corpo: { acceso: true } });
  assert.equal(accesa.status, 200, accesa.testo);
  assert.deepEqual(accesa.json.data, { acceso: true });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { acceso: true });
  assert.equal(funzioniCyberAccese(), true);
  const spenta = await chiama('POST', VIA, { headers: gesto, corpo: { acceso: false } });
  assert.deepEqual(spenta.json.data, { acceso: false });
  assert.equal(funzioniCyberAccese(), false);
  // .cyber collegata: la riga e lo stato lo dicono, e accendere non si può
  try { symlinkSync(cartellaDiProva('talos-kali-r2-fuori3-'), join(dati, '.cyber'), 'junction'); } catch (e) { t.diagnostic(`giunzione non creabile: ${e.code}`); return; }
  writeFileSync(file, '{"acceso":true}');
  assert.deepEqual((await chiama('GET', VIA, { headers: conCookie })).json.data, { acceso: false, motivo: 'collegamento' });
  assert.deepEqual((await chiama('GET', '/api/v1/cyber/kali/stato', { headers: conCookie })).json.data, { acceso: false, motivo: 'collegamento' });
  const rifiutata = await chiama('POST', VIA, { headers: gesto, corpo: { acceso: true } });
  assert.equal(rifiutata.status, 409, rifiutata.testo);
  assert.equal(rifiutata.json.error.code, 'KALI_CYBER_COLLEGAMENTO');
});
