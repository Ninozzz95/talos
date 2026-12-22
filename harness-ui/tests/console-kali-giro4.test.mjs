/*
 * TALOS Cyber B5-UI giro 4 (16/12/2026), lato server: le cure della verifica avversaria (C:/T/cu-sb/verifica-kali-ui/VERIFICA.md).
 *   R1 le carte dei rifiuti (e l'«alternativa») non portano password: mysql -pX, hydra -p/-P, smbclient -U u%X, wpscan --api-token,
 *      nmap --script-args creds.*=; la regola e quella di TALOS (forme-di-segreto.mjs), non una parallela.
 *   R2 il registro firmato si oscura PRIMA della firma: il file, la lettura e l'esportazione non hanno la password, e la catena regge.
 *   R3 «Ferma tutto» e collegato nel prodotto: kaliConfigDelServer da alFermaTutto, che spegne TALOS-Kali (wsl --terminate) e ferma
 *      l'installazione al passo dopo; il gesto vero resta obbligatorio.
 *   R4 la prova di un sito vale anche scritto in maiuscole o col punto finale (stessa normalizzazione del kernel).
 *   Mutanti della verifica: M1, M3-M10 (vedi le prove «M…»).
 * ATT_ROOT: la radice da provare (i mutanti girano su una COPIA).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chiaviDiProva } from './aiuto/ambito-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const { createHttpApp } = await carica('src/http-app' + '.mjs');
const SK = await carica('src/kernel/servizio-kali.mjs');
const RK = await carica('src/kernel/registro-kali.mjs');
const KDS = await carica('src/kali-del-server.mjs');
const CK = await carica('src/kernel/casa-kali.mjs');
const FS = await carica('src/forme-di-segreto.mjs');

const PW = 'Hunter2Secret99';
const TOKEN = 'Zx9Qw8Er7Ty6Ui5Op4As3Df2Gh1Jk0Lz';
const CON_SEGRETI = [
  ['sudo', 'hydra', '-l', 'admin', '-p', PW, 'ssh://h.it'],
  ['sudo', 'hydra', '-L', 'u.txt', '-C', `admin:${PW}`, 'ssh://h.it'], // giro 6: -P e un file di parole (resta in chiaro), -C login:pass no
  ['sudo', 'mysql', `-p${PW}`, '-h', 'h.it'],
  ['nmap', '-sS', '--script-args', `creds.global=admin:${PW}`, 'h.it'],
  ['sudo', 'nmap', '--script-args', `creds.http=admin:${PW},http.useragent=x`, 'h.it'],
  ['sudo', 'smbclient', '-U', `admin%${PW}`, '//h.it/c'],
  ['sudo', 'wpscan', '--api-token', TOKEN, '--url', 'h.it'],
  ['sudo', 'sqlmap', `--password=${PW}`, '-u', 'https://h.it/'],
];
const senzaSegreti = (testo) => !testo.includes(PW) && !testo.includes(TOKEN);

function cartella(t) { const c = mkdtempSync(join(tmpdir(), 'talos-kali-g4-')); t.after(() => rmSync(c, { recursive: true, force: true })); return c; }
function servizioVero(t, { acceso = true, ora = Date.now, alFermaTutto = null } = {}) {
  const P = chiaviDiProva(); const K = { chiavePrivata: P.privata, chiavePubblica: P.pubblica, keyId: P.keyId };
  const percorso = join(cartella(t), 'kali', 'registro.jsonl');
  const registro = RK.creaRegistroKali({ percorso, ...K });
  const txt = new Map();
  const s = SK.creaServizioKali({ funzioniCyberAccese: () => acceso, chiavi: K, registro, percorsoRegistro: percorso, ora, alFermaTutto,
    risolviTxt: async (n) => { if (!txt.has(n)) throw new Error('ENOTFOUND'); return txt.get(n); }, scarica: async () => { throw new Error('no'); } });
  return { s, registro, txt, percorso, K };
}
const rifiuta = (registro, argv) => registro.registra({ chi: 'modello', via: 'pc', comando: JSON.stringify(argv), bersaglio: 'h.it', esito: 'rifiutato', hashUscita: null });
const fin = () => ({ da: new Date(Date.now() - 1000).toISOString(), a: new Date(Date.now() + 86_400_000).toISOString() });

// ---------------------------------------------------------------- R1
test('R1 forme-di-segreto: le opzioni con password degli attrezzi di Kali si oscurano (la regola di TALOS, non una parallela)', () => {
  for (const argv of CON_SEGRETI) {
    const fuori = FS.oscuraFormeDiSegreto(argv.join(' '));
    assert.ok(senzaSegreti(fuori), fuori);
    assert.ok(fuori.includes(FS.SEGRETO_OSCURATO), fuori);
  }
  assert.equal(FS.oscuraFormeDiSegreto('nmap --script-args http.useragent=x h.it'), 'nmap --script-args http.useragent=x h.it', 'senza credenziali resta');
});

test('R1 carte dei rifiuti: comando e alternativa senza password', () => {
  let n = 0;
  for (const argv of CON_SEGRETI) {
    const c = SK.cartaDelRifiuto({ n: ++n, comando: JSON.stringify(argv), bersaglio: 'h.it' });
    assert.ok(c, argv.join(' '));
    assert.ok(senzaSegreti(JSON.stringify(c)), JSON.stringify(c));
  }
  const nmap = SK.cartaDelRifiuto({ n: 1, comando: JSON.stringify(CON_SEGRETI[3]), bersaglio: 'h.it' });
  assert.equal(nmap.alternativa, `nmap -sT --script-args creds.global=${FS.SEGRETO_OSCURATO} h.it`);
});

// ---------------------------------------------------------------- R2
test('R2 registro: la password si oscura PRIMA della firma; file, lettura ed esportazione puliti, catena integra', (t) => {
  const { s, registro, percorso } = servizioVero(t);
  for (const argv of CON_SEGRETI) rifiuta(registro, argv);
  registro.registra({ chi: 'persona', via: 'pc', comando: `mysql -u root -p${PW} shop`, bersaglio: null, esito: 'eseguito', hashUscita: null });
  const file = readFileSync(percorso, 'utf8');
  assert.ok(senzaSegreti(file), 'il file firmato non ha password');
  assert.equal(registro.verifica().ok, true);
  const voce = JSON.parse(file.split('\n')[0]);
  assert.deepEqual(JSON.parse(voce.comando), ['sudo', 'hydra', '-l', 'admin', '-p', FS.SEGRETO_OSCURATO, 'ssh://h.it'], 'resta un argv JSON');
  const e = s.esportaRegistro();
  assert.equal(e.integra, true);
  assert.ok(senzaSegreti(e.testo));
  const l = s.leggiRegistro({ ultime: 50 });
  assert.equal(l.integra, true);
  assert.ok(senzaSegreti(JSON.stringify(l)));
  assert.equal(s.elencaRifiuti().length, 8);
});

// ---------------------------------------------------------------- R3
class FiglioFinto extends EventEmitter {
  constructor(argomenti, risposte) {
    super(); this.stdout = new EventEmitter(); this.stderr = new EventEmitter(); this.stdin = { end() {}, write() {}, on() {} };
    const [testo, ms] = risposte(argomenti);
    setTimeout(() => { if (testo) this.stdout.emit('data', Buffer.from(testo)); this.emit('close', 0); }, ms);
  }
  kill() {}
}
function casaFinta(t, risposte) {
  const chiamate = [];
  const dati = cartella(t);
  let scaricato = 0;
  const casa = CK.creaCasaKali({ piattaforma: 'win32', env: { SystemRoot: 'C:\\Windows', LOCALAPPDATA: dati }, lstatFn: async () => { throw Object.assign(new Error('no'), { code: 'ENOENT' }); },
    fetchFn: async () => { scaricato += 1; throw new Error('niente rete nelle prove'); },
    spawnFn: (exe, argomenti) => { chiamate.push(argomenti.join(' ')); return new FiglioFinto(argomenti, risposte); } });
  return { casa, chiamate, scaricato: () => scaricato };
}

test('R3 casa: ferma() spegne SOLO TALOS-Kali (wsl --terminate), cioe i comandi e la sua rete', async (t) => {
  const { casa, chiamate } = casaFinta(t, () => ['', 1]);
  assert.equal(typeof casa.ferma, 'function');
  const r = await casa.ferma();
  assert.deepEqual(chiamate, [`--terminate ${CK.NOME_DISTRO_KALI}`]);
  assert.equal(r.spenta, true);
});

test('R3 casa: «Ferma tutto» durante l\'installazione la ferma al passo dopo (niente download, niente import)', async (t) => {
  const { casa, chiamate, scaricato } = casaFinta(t, (a) => (a[0] === '-l' ? ['  NAME STATE VERSION\n* Ubuntu Running 2\n', 30] : ['', 1]));
  const corsa = casa.installa({ funzioniCyberAccese: true });
  await casa.ferma();
  await assert.rejects(corsa, /Stop everything/u);
  assert.equal(scaricato(), 0);
  assert.equal(chiamate.some((c) => c.startsWith('--import')), false);
});

test('R3 server: kaliConfigDelServer collega alFermaTutto alla casa; il servizio lo chiama', async (t) => {
  let fermata = 0;
  const cfg = KDS.kaliConfigDelServer({ cartellaDati: cartella(t), casa: { ferma: async () => { fermata += 1; return { spenta: true }; } } });
  assert.equal(typeof cfg.alFermaTutto, 'function');
  const { s } = servizioVero(t, { alFermaTutto: cfg.alFermaTutto });
  await s.fermaTutto();
  assert.equal(fermata, 1);
});

// ---------------------------------------------------------------- R4
test('R4 ambito: la prova chiesta per shop.esempio.it vale per «SHOP.Esempio.IT» e «shop.esempio.it.»; niente bloccati', async (t) => {
  for (const host of ['SHOP.Esempio.IT', 'shop.esempio.it.']) {
    const { s, txt } = servizioVero(t);
    const p = s.provaProprieta({ dominio: 'shop.esempio.it' });
    txt.set(p.txt.nome, [[p.txt.valore]]);
    const v = await s.attivaAmbito({ nome: 'Negozio', bersagli: [{ host, classe: 'attaccabile' }], porte: [443], ...fin(), produzione: false });
    assert.deepEqual(v.bloccati, [], `${host}: ${JSON.stringify(v.bloccati)}`);
  }
});

// ---------------------------------------------------------------- mutanti della verifica
test('M1 la prova di un sito non apre gli altri', async (t) => {
  const { s } = servizioVero(t);
  s.provaProprieta({ dominio: 'shop.esempio.it' });
  await assert.rejects(s.attivaAmbito({ nome: 'Due', bersagli: [{ host: 'shop.esempio.it', classe: 'attaccabile' }, { host: 'blog.esempio.it', classe: 'attaccabile' }], porte: [443], ...fin(), produzione: false }),
    (e) => e.code === 'KALI_AMBITO_RIFIUTATO' && e.reason === 'prova-non-chiesta');
});

test('M3 M4 M9 esportazione: chiave PUBBLICA sola; un registro manomesso esce «non integro»', (t) => {
  const { s, registro, percorso, K } = servizioVero(t);
  rifiuta(registro, ['sudo', 'nmap', '-sS', 'h.it']);
  rifiuta(registro, ['masscan', 'h.it']);
  const e = s.esportaRegistro();
  assert.equal(e.chiavePubblica, String(K.chiavePubblica.export?.({ type: 'spki', format: 'pem' }) ?? K.chiavePubblica));
  assert.match(e.chiavePubblica, /BEGIN PUBLIC KEY/u);
  assert.equal(/PRIVATE/u.test(JSON.stringify(e)), false);
  assert.equal(e.integra, true);
  writeFileSync(percorso, readFileSync(percorso, 'utf8').replace('masscan', 'massXan'), 'utf8');
  assert.equal(s.esportaRegistro().integra, false, 'manomesso');
  assert.equal(s.leggiRegistro().integra, false, 'manomesso, anche in lettura');
});

test('M5 al massimo 8 carte dei rifiuti, le piu nuove', (t) => {
  const { s, registro } = servizioVero(t);
  for (let i = 0; i < 11; i += 1) rifiuta(registro, ['masscan', `h${i}.it`]);
  const carte = s.elencaRifiuti();
  assert.equal(carte.length, SK.CARTE_RIFIUTO_MASSIME);
  assert.equal(carte.at(-1).comando, 'masscan h10.it');
});

test('M6 M7 «Ferma tutto» rifiuta le carte aperte e lascia una voce firmata', async (t) => {
  const { s, percorso } = servizioVero(t);
  let rifiutate = 0;
  s.chiediConferma({ comando: 'nmap -sV h.it', sito: 'h.it', titolo: 'x', alRifiuto: async () => { rifiutate += 1; } });
  s.chiediConferma({ comando: 'nikto -h h.it', sito: 'h.it', titolo: 'y', alRifiuto: async () => { rifiutate += 1; } });
  const r = await s.fermaTutto();
  assert.equal(r.fermate, 2);
  assert.equal(rifiutate, 2);
  assert.deepEqual(s.elencaCarte(), []);
  const ultima = JSON.parse(readFileSync(percorso, 'utf8').trim().split('\n').at(-1));
  assert.equal(ultima.comando, 'ferma-tutto');
  assert.equal(ultima.esito, 'fermato');
});

test('M6 bis: «Rifiuta» su una sola carta chiama il suo alRifiuto (chi aspettava la risposta non resta appeso)', async (t) => {
  const { s } = servizioVero(t);
  let rifiutate = 0;
  s.chiediConferma({ comando: 'nmap -sV h.it', sito: 'h.it', titolo: 'x', alRifiuto: async () => { rifiutate += 1; } });
  const [carta] = s.elencaCarte();
  const r = await s.rifiuta(carta.id);
  assert.equal(r.stato, 'rifiutata');
  assert.equal(rifiutate, 1);
  assert.deepEqual(s.elencaCarte(), []);
});

test('M8 sudo con opzioni (anche con valore): il programma vero e quello dopo', () => {
  assert.equal(SK.cartaDelRifiuto({ n: 1, comando: JSON.stringify(['sudo', '-u', 'root', 'masscan', 'h.it']) }).tipo, 'pacchetti');
  assert.equal(SK.cartaDelRifiuto({ n: 2, comando: JSON.stringify(['sudo', '-n', 'nmap', '-sS', 'h.it']) }).alternativa, 'nmap -sT h.it');
  assert.equal(SK.cartaDelRifiuto({ n: 3, comando: JSON.stringify(['sudo', '-E', '-u', 'kali', 'nmap', '-sS', 'h.it']) }).alternativa, 'nmap -sT h.it');
});

test('M10 HTTP: POST ferma senza il gesto ⇒ 403 KALI_GESTO_RICHIESTO; col gesto ⇒ 200', async (t) => {
  const { s } = servizioVero(t);
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, funzioniCyberAccese: () => true, servizioKali: s });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const porta = server.address().port;
  const chiama = (h) => new Promise((ok, ko) => {
    const rq = request({ host: '127.0.0.1', port: porta, method: 'POST', path: '/api/v1/cyber/kali/ferma', headers: h }, (rs) => {
      let b = ''; rs.setEncoding('utf8'); rs.on('data', (d) => { b += d; }); rs.on('end', () => ok({ status: rs.statusCode, testo: b }));
    });
    rq.on('error', ko); rq.write('{}'); rq.end();
  });
  const senza = await chiama({ 'content-type': 'application/json' });
  assert.equal(senza.status, 403, senza.testo);
  assert.match(senza.testo, /KALI_GESTO_RICHIESTO/u);
  const con = await chiama({ origin: `http://127.0.0.1:${porta}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' });
  assert.equal(con.status, 200, con.testo);
});

test('M10 impostazioni: POST /api/v1/cyber/settings senza il gesto ⇒ 403 KALI_GESTO_RICHIESTO e nessuna scrittura; col gesto ⇒ 200', async (t) => {
  const scritture = [];
  const impostazioneCyber = { leggi: () => ({ acceso: false }), scrivi: ({ acceso }) => { scritture.push(acceso); return { acceso }; } };
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, impostazioneCyber });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const porta = server.address().port;
  const chiama = (h) => new Promise((ok, ko) => {
    const rq = request({ host: '127.0.0.1', port: porta, method: 'POST', path: '/api/v1/cyber/settings', headers: h }, (rs) => {
      let b = ''; rs.setEncoding('utf8'); rs.on('data', (d) => { b += d; }); rs.on('end', () => ok({ status: rs.statusCode, testo: b }));
    });
    rq.on('error', ko); rq.write(JSON.stringify({ acceso: true })); rq.end();
  });
  // Tre richieste che passano la guardia dell'origine (rifiutoOrigineApprovazione) ma non il gesto: origine, sito, tipo.
  const loc = `http://127.0.0.1:${porta}`;
  for (const h of [
    { 'sec-fetch-site': 'none', 'content-type': 'application/json' },
    { origin: loc, 'sec-fetch-site': 'none', 'content-type': 'application/json' },
    { origin: loc, 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' },
  ]) {
    const senza = await chiama(h);
    assert.equal(senza.status, 403, senza.testo);
    assert.match(senza.testo, /KALI_GESTO_RICHIESTO/u);
  }
  assert.deepEqual(scritture, []);
  const con = await chiama({ origin: loc, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' });
  assert.equal(con.status, 200, con.testo);
  assert.deepEqual(scritture, [true]);
});
