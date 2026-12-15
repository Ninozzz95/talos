import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import * as cornice from '../src/browser-frame.mjs';
import { decidiVia } from '../src/browser-proxy-universale.mjs';
import { createHttpApp } from '../src/http-app.mjs';

/*
 * ⛔ 0.2.7, cura di sicurezza (giudice 10/12 17:36, «sicurezza, revisore obbligatorio») — LA SONDA DELLA CORNICE NON È UNA PORTA
 *   VERSO LA RETE INTERNA. Il modello sceglie l'indirizzo di `naviga`; il pannello Browser disegnava la lettura e chiedeva da solo
 *   `GET /api/v1/browser/incorniciabile?url=<quell'indirizzo>`, e il server lo scaricava con `fetch` (rinvii seguiti) e il solo
 *   filtro di schema e credenziali: 127.0.0.1, 192.168.x, 169.254.169.254, un nome che risolve all'interno, un rinvio verso
 *   l'interno. Ora, di serie, la sonda applica la regola del nucleo (`validaUrlNaviga` + DNS controllato nella connessione + ogni
 *   rinvio rivalidato, niente https→http); la regola larga resta SOLO con `locale: true`, che il frontend manda unicamente per un
 *   indirizzo scritto a mano nella barra del Browser.
 * Concorrenti: Hermes `tools/browser_url_policy.py:126` (indirizzi privati rifiutati di serie) e `tools/web_tools_extract.py:210`
 *   (il bersaglio di un rinvio si ricontrolla); Codex `network-proxy/src/connect_policy.rs:207` (il controllo sta sull'indirizzo
 *   a cui ci si connette davvero).
 */

const NOSTRA = 'http://127.0.0.1:4174';
const intestazioni = (obj) => ({ get: (k) => obj[String(k).toLowerCase()] ?? null });
const vuoto = { cancel: async () => {} };

/** Una spia che risponde come `fetch`: conta le chiamate, e dice «incorniciabile» a chiunque la raggiunga. */
function spia(risposte = {}) {
  const chiamate = [];
  const fn = async (indirizzo, opzioni = {}) => {
    chiamate.push({ indirizzo: String(indirizzo), opzioni });
    const r = risposte[String(indirizzo)];
    if (r) return { url: String(indirizzo), status: r.status, headers: intestazioni(r.headers || {}), body: r.body || vuoto };
    return { url: String(indirizzo), status: 200, headers: intestazioni({ 'content-type': 'text/plain' }), body: vuoto };
  };
  fn.chiamate = chiamate;
  return fn;
}

const INTERNI = [
  'http://127.0.0.1/',
  'http://10.1.2.3/',
  'http://192.168.1.1/admin',
  'http://169.254.169.254/latest/meta-data/',
  'http://[::1]/',
  'http://[::ffff:127.0.0.1]/',
  'http://localhost/',
  'http://stampante.local/',
  'http://localhost:3000/',
  'https://example.org:8443/',
];

test('SONDA-STRETTA: senza il segno, un indirizzo interno (o una porta non standard) non parte mai, da nessuna strada', async () => {
  for (const indirizzo of INTERNI) {
    const fetchFn = spia();
    const saltoPubblicoFn = spia();
    const esito = await cornice.verificaIncorniciabile(indirizzo, { fetchFn, saltoPubblicoFn, origineNostra: NOSTRA });
    assert.equal(esito.incorniciabile, false, `${indirizzo}: incorniciabile`);
    assert.equal(esito.genere, 'indirizzo', `${indirizzo}: il genere dice «indirizzo che non apro», non un guasto di rete`);
    assert.match(String(esito.dettagli?.codice || ''), /^TALOS_WEB_URL_BLOCKED:/, `${indirizzo}: il codice della regola del nucleo`);
    assert.equal(fetchFn.chiamate.length + saltoPubblicoFn.chiamate.length, 0, `${indirizzo}: nessuna richiesta è partita`);
  }
});

test('SONDA-STRETTA: un nome che RISOLVE all\'interno si ferma nella connessione (risolutore finto)', async () => {
  const fetchFn = spia();
  const domande = [];
  const risolvi = (nome, _opzioni, callback) => { domande.push(nome); callback(null, [{ address: '10.0.0.5', family: 4 }]); };
  const esito = await cornice.verificaIncorniciabile('http://interno.esempio.test/', { fetchFn, risolvi, origineNostra: NOSTRA });
  assert.deepEqual(domande, ['interno.esempio.test'], 'la risoluzione è quella della connessione, una volta');
  assert.equal(esito.incorniciabile, false);
  assert.equal(esito.genere, 'indirizzo');
  assert.equal(esito.dettagli?.codice, 'TALOS_WEB_ADDRESS_NOT_PUBLIC');
  assert.equal(fetchFn.chiamate.length, 0, 'il fetch largo non si usa senza il segno');
});

test('SONDA-STRETTA: il risolutore della sonda rifiuta se ANCHE UN SOLO indirizzo non è pubblico, e passa i pubblici', async () => {
  assert.equal(typeof cornice.creaRicercaPubblica, 'function', 'il risolutore agganciato esiste');
  const chiedi = (indirizzi, opzioni = {}) => new Promise((ok) => {
    cornice.creaRicercaPubblica((_n, _o, cb) => cb(null, indirizzi))('x.esempio.test', opzioni, (errore, a, f) => ok({ errore, a, f }));
  });
  const misto = await chiedi([{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }]);
  assert.equal(misto.errore?.message, 'TALOS_WEB_ADDRESS_NOT_PUBLIC');
  const mappato = await chiedi([{ address: '::ffff:192.168.0.1', family: 6 }]);
  assert.equal(mappato.errore?.message, 'TALOS_WEB_ADDRESS_NOT_PUBLIC');
  const pubblico = await chiedi([{ address: '93.184.216.34', family: 4 }]);
  assert.deepEqual([pubblico.errore, pubblico.a, pubblico.f], [null, '93.184.216.34', 4]);
  const tutti = await chiedi([{ address: '93.184.216.34', family: 4 }], { all: true });
  assert.deepEqual(tutti.a, [{ address: '93.184.216.34', family: 4 }]);
  const nessuno = await chiedi([]);
  assert.equal(nessuno.errore?.message, 'TALOS_WEB_ADDRESS_NOT_PUBLIC', 'una risposta vuota non è un via libera');
  const guasto = await new Promise((ok) => cornice.creaRicercaPubblica((_n, _o, cb) => cb(Object.assign(new Error('x'), { code: 'ENOTFOUND' })))('y', {}, (e) => ok(e)));
  assert.equal(guasto.code, 'ENOTFOUND', 'il guasto DNS resta un guasto DNS');
});

test('SONDA-STRETTA: un rinvio pubblico → interno si ferma al salto, e il salto interno non parte', async () => {
  const saltoPubblicoFn = spia({ 'https://pubblico.esempio.org/': { status: 302, headers: { location: 'http://127.0.0.1/admin' } } });
  const fetchFn = spia();
  const esito = await cornice.verificaIncorniciabile('https://pubblico.esempio.org/', { fetchFn, saltoPubblicoFn, origineNostra: NOSTRA });
  assert.equal(esito.incorniciabile, false);
  assert.equal(esito.genere, 'indirizzo');
  assert.match(String(esito.dettagli?.codice), /^TALOS_WEB_URL_BLOCKED:/);
  assert.deepEqual(saltoPubblicoFn.chiamate.map((c) => c.indirizzo), ['https://pubblico.esempio.org/'], 'solo il primo salto è partito');
  assert.equal(saltoPubblicoFn.chiamate[0].opzioni.redirect, 'manual', 'i rinvii li cammina la sonda, non fetch');
  assert.equal(fetchFn.chiamate.length, 0);
});

test('SONDA-STRETTA: niente https → http, e un tetto ai salti', async () => {
  const giu = spia({ 'https://a.esempio.org/': { status: 301, headers: { location: 'http://b.esempio.org/' } } });
  const esito = await cornice.verificaIncorniciabile('https://a.esempio.org/', { fetchFn: spia(), saltoPubblicoFn: giu, origineNostra: NOSTRA });
  assert.equal(esito.incorniciabile, false);
  assert.equal(esito.dettagli?.codice, 'TALOS_WEB_REDIRECT_DOWNGRADE');
  assert.equal(giu.chiamate.length, 1);
  const catena = {};
  for (let i = 0; i < 8; i += 1) catena[`https://s${i}.esempio.org/`] = { status: 302, headers: { location: `https://s${i + 1}.esempio.org/` } };
  const lunga = spia(catena);
  const troppi = await cornice.verificaIncorniciabile('https://s0.esempio.org/', { fetchFn: spia(), saltoPubblicoFn: lunga, origineNostra: NOSTRA });
  assert.equal(troppi.dettagli?.codice, 'TALOS_WEB_TOO_MANY_REDIRECTS');
  assert.equal(lunga.chiamate.length, 6, 'il primo più cinque rinvii, come `naviga`');
});

test('SONDA-STRETTA, al contrario: un indirizzo pubblico normale passa SEMPRE, con titolo e intestazioni', async () => {
  const corpo = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('<html><head><title>Esempio</title></head>')); c.close(); } });
  const saltoPubblicoFn = spia({
    'https://esempio.org/': { status: 302, headers: { location: '/casa' } },
    'https://esempio.org/casa': { status: 200, headers: { 'content-type': 'text/html' }, body: corpo },
  });
  const fetchFn = spia();
  const esito = await cornice.verificaIncorniciabile('https://esempio.org/', { fetchFn, saltoPubblicoFn, origineNostra: NOSTRA });
  assert.deepEqual(esito, { url: 'https://esempio.org/casa', incorniciabile: true, motivo: null, stato: 200, titolo: 'Esempio', genere: null, dettagli: {} });
  assert.equal(fetchFn.chiamate.length, 0, 'il pubblico passa dalla strada stretta, non da quella larga');
  const negato = await cornice.verificaIncorniciabile('https://esempio.org/x', { fetchFn, saltoPubblicoFn: spia({ 'https://esempio.org/x': { status: 200, headers: { 'x-frame-options': 'DENY' } } }), origineNostra: NOSTRA });
  assert.equal(negato.genere, 'xfo-deny', 'le intestazioni si leggono anche sulla strada stretta');
});

test('SONDA-LOCALE: col segno, localhost:3000 e la rete di casa passano come prima (la persona li ha scritti)', async () => {
  for (const indirizzo of ['http://localhost:3000/', 'http://192.168.1.20:8080/']) {
    const fetchFn = spia();
    const saltoPubblicoFn = spia();
    const esito = await cornice.verificaIncorniciabile(indirizzo, { fetchFn, saltoPubblicoFn, origineNostra: NOSTRA, locale: true });
    assert.equal(esito.incorniciabile, true, indirizzo);
    assert.equal(fetchFn.chiamate.length, 1, indirizzo);
    assert.equal(saltoPubblicoFn.chiamate.length, 0, indirizzo);
  }
  // il segno non apre ciò che non è http(s) né le credenziali
  const file = await cornice.verificaIncorniciabile('file:///C:/x', { fetchFn: spia(), origineNostra: NOSTRA, locale: true });
  assert.equal(file.incorniciabile, false);
  // e `locale` vale solo se è proprio `true`
  const finto = spia();
  await cornice.verificaIncorniciabile('http://localhost:3000/', { fetchFn: finto, saltoPubblicoFn: spia(), origineNostra: NOSTRA, locale: '1' });
  assert.equal(finto.chiamate.length, 0, 'un valore qualunque non è il segno');
});

/* La rotta: senza `&locale=1` la regola stretta; con `&locale=1` la larga. Il `fetchFn` dell'app è una spia: niente rete vera. */
async function banco(t, fetchFn) {
  const server = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, fetchFn }));
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(4951, '127.0.0.1', ok); });
  t.after(() => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }));
  return 'http://127.0.0.1:4951';
}

test('SONDA-ROTTA: il segno arriva solo come `&locale=1`, e senza la rotta non tocca l\'indirizzo interno', async (t) => {
  const fetchFn = spia();
  const base = await banco(t, fetchFn);
  const chiedi = async (coda) => (await (await fetch(`${base}/api/v1/browser/incorniciabile?${coda}`)).json()).data;
  const senza = await chiedi(`url=${encodeURIComponent('http://127.0.0.1:3000/')}`);
  assert.equal(senza.incorniciabile, false);
  assert.equal(senza.genere, 'indirizzo');
  assert.equal(fetchFn.chiamate.length, 0, 'senza segno la rotta non scarica l\'indirizzo interno');
  const altro = await chiedi(`url=${encodeURIComponent('http://127.0.0.1:3000/')}&locale=si`);
  assert.equal(altro.genere, 'indirizzo', 'solo `1` è il segno');
  assert.equal(fetchFn.chiamate.length, 0);
  const con = await chiedi(`url=${encodeURIComponent('http://127.0.0.1:3000/')}&locale=1`);
  assert.equal(con.incorniciabile, true);
  assert.deepEqual(fetchFn.chiamate.map((c) => c.indirizzo), ['http://127.0.0.1:3000/']);
});

/*
 * ⛔ 0.2.7, giro 2 (revisore ROSSO, giudice 10/12 18:36: «un indirizzo interno senza il segno NON apre MAI il Chromium pilotato»).
 *   Col giro 1 la sonda stretta rifiutava l'interno, ma `decidiVia` vedeva solo «non incorniciabile» e, col browser vero acceso,
 *   sceglieva `vivo`: un collegamento della chat a http://192.168.1.1/ apriva la pagina interna nel pilotato, e `browser_page` la
 *   leggeva senza carta. Ora un rifiuto della regola dei pubblici (`genere: 'indirizzo'`) senza il segno non ha corsie.
 */
test('SONDA-RINVII: un 307 o un 308 pubblico → pubblico si segue come un 302 (non è la pagina, non è un rifiuto)', async () => {
  for (const status of [307, 308]) {
    const saltoPubblicoFn = spia({ 'https://a.esempio.org/': { status, headers: { location: 'https://b.esempio.org/fine' } } });
    const esito = await cornice.verificaIncorniciabile('https://a.esempio.org/', { fetchFn: spia(), saltoPubblicoFn, origineNostra: NOSTRA });
    assert.deepEqual(saltoPubblicoFn.chiamate.map((c) => c.indirizzo), ['https://a.esempio.org/', 'https://b.esempio.org/fine'], `${status}: il rinvio si segue`);
    assert.equal(esito.genere, null, `${status}: niente rifiuto`);
    assert.equal(esito.stato, 200, `${status}: lo stato è quello della pagina d'arrivo`);
    assert.equal(esito.incorniciabile, true, `${status}`);
  }
});

test('VIA-SENZA-SEGNO: un rifiuto della regola dei pubblici, senza il segno, non sceglie MAI il browser pilotato', () => {
  for (const url of ['http://192.168.1.1/', 'http://10.0.0.8/admin', 'http://169.254.169.254/latest/', 'http://stampante.local/', 'http://router/',
    'https://interno.esempio.org/', 'https://example.org:8443/']) {
    for (const vivoDisponibile of [true, false]) {
      const scelta = decidiVia({ incorniciabile: false, motivo: 'Address refused by the public-address rule (TALOS_WEB_URL_BLOCKED:address)', genere: 'indirizzo', url, proxyDisponibile: true, vivoDisponibile });
      assert.equal(scelta.via, 'cornice', `${url} (vivo ${vivoDisponibile}): nessuna corsia`);
      assert.match(scelta.perche, /^Address refused by the public-address rule .*address bar/, `${url}: il perché dice il rifiuto e come aprirlo (scriverlo a mano)`);
    }
  }
  // al contrario: senza rifiuto la scelta resta quella di prima (una pagina che vieta la cornice va nel vero; col segno la sonda larga
  // non dà mai `indirizzo` a un http(s) interno, quindi lo scritto a mano resta sul vero come nella 0.2.6)
  assert.equal(decidiVia({ incorniciabile: false, genere: 'xfo-deny', url: 'http://192.168.1.1/', vivoDisponibile: true }).via, 'vivo');
  assert.equal(decidiVia({ incorniciabile: false, genere: 'xfo-deny', url: 'https://github.com/x', proxyDisponibile: false, vivoDisponibile: true }).via, 'vivo');
  assert.equal(decidiVia({ incorniciabile: false, genere: 'dns', url: 'https://esempio.org/', proxyDisponibile: false, vivoDisponibile: true }).via, 'vivo');
  assert.equal(decidiVia({ incorniciabile: false, url: 'https://github.com/x', proxyDisponibile: false, vivoDisponibile: true }).via, 'vivo', 'senza genere come prima');
  assert.equal(decidiVia({ incorniciabile: true, url: 'https://esempio.org/', vivoDisponibile: true }).via, 'cornice');
});

async function bancoConVivo(t, fetchFn) {
  const browserVivo = { apri: async () => { throw new Error('la prova non apre mai il pilotato'); } };
  const server = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, fetchFn, browserVivo }));
  await new Promise((ok, ko) => { server.once('error', ko); server.listen(4952, '127.0.0.1', ok); });
  t.after(() => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }));
  return 'http://127.0.0.1:4952';
}

test('VIA-ROTTA: col browser vero acceso, un interno senza `&locale=1` torna con via «cornice» (il rifiuto), col segno come prima', async (t) => {
  const fetchFn = spia({ 'http://192.168.1.1/': { status: 200, headers: { 'x-frame-options': 'DENY' } } });
  const base = await bancoConVivo(t, fetchFn);
  const chiedi = async (coda) => (await (await fetch(`${base}/api/v1/browser/incorniciabile?${coda}`)).json()).data;
  for (const indirizzo of ['http://192.168.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://stampante.local/', 'http://localhost:3000/']) {
    const senza = await chiedi(`url=${encodeURIComponent(indirizzo)}`);
    assert.equal(senza.genere, 'indirizzo', indirizzo);
    assert.equal(senza.via, 'cornice', `${indirizzo}: senza segno nessun pilotato`);
  }
  assert.equal(fetchFn.chiamate.length, 0, 'senza segno nessuna richiesta all\'interno');
  const con = await chiedi(`url=${encodeURIComponent('http://192.168.1.1/')}&locale=1`);
  assert.equal(con.genere, 'xfo-deny');
  assert.equal(con.via, 'vivo', 'scritto a mano e non incorniciabile: il browser vero, come nella 0.2.6');
});
