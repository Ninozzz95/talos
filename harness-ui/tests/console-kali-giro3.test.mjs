/*
 * TALOS Cyber B5-UI giro 3 (16/12/2026), lato server. Bozzetto approvato `kali-variante-B.html`.
 *   G1 il guardiano dell'inventario: `/api/v1/cyber/settings` (GET e POST) e la rotta nuova `kali/rifiuti` sono nell'inventario.
 *   G3 le carte dei rifiuti (stato s5) vengono dal server: dal registro firmato, solo i due tipi del bozzetto, senza segreti.
 *   G4 la prova dell'ambito: un sito nuovo senza il codice di prova chiesto non entra; la rotta HTTP lo rifiuta.
 * ATT_ROOT: la radice da provare (i mutanti girano su una COPIA).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chiaviDiProva } from './aiuto/ambito-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const { createHttpApp, metodiAmmessiPerRotta } = await carica('src/http-app' + '.mjs');
const SK = await carica('src/kernel/servizio-kali.mjs');
const RK = await carica('src/kernel/registro-kali.mjs');

function cartella(t) { const c = mkdtempSync(join(tmpdir(), 'talos-kali-g3-')); t.after(() => rmSync(c, { recursive: true, force: true })); return c; }

async function avvia(t, opzioni) {
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, ...opzioni });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const porta = server.address().port;
  const gesto = { origin: `http://127.0.0.1:${porta}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
  const chiama = (metodo, percorso, corpo, intestazioni = {}) => new Promise((ok, ko) => {
    const testo = corpo === undefined ? null : JSON.stringify(corpo);
    const rq = request({ host: '127.0.0.1', port: porta, method: metodo, path: `/api/v1/cyber/kali/${percorso}`, headers: intestazioni }, (rs) => {
      let b = ''; rs.setEncoding('utf8'); rs.on('data', (d) => { b += d; });
      rs.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* vuoto */ } ok({ status: rs.statusCode, json: j, testo: b }); });
    });
    rq.on('error', ko);
    if (testo !== null) rq.write(testo);
    rq.end();
  });
  return { chiama, gesto };
}

/** Un servizio VERO col registro firmato VERO in una cartella di prova, e un DNS finto (mai la rete). */
function servizioVero(t, { acceso = true, ora = Date.now } = {}) {
  const P = chiaviDiProva(); const K = { chiavePrivata: P.privata, chiavePubblica: P.pubblica, keyId: P.keyId };
  const percorso = join(cartella(t), 'kali', 'registro.jsonl');
  const registro = RK.creaRegistroKali({ percorso, ...K });
  const txt = new Map();
  const s = SK.creaServizioKali({ funzioniCyberAccese: () => acceso, chiavi: K, registro, percorsoRegistro: percorso, ora,
    risolviTxt: async (n) => { if (!txt.has(n)) throw new Error('ENOTFOUND'); return txt.get(n); }, scarica: async () => { throw new Error('no'); } });
  return { s, registro, txt };
}

const SEGRETO = 'sk-ant-' + 'api03-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefgh';
function scriviRifiuti(registro) {
  registro.registra({ chi: 'modello', via: 'pc', comando: JSON.stringify(['nmap', '-sT', 'shop.esempio.it']), bersaglio: 'shop.esempio.it', esito: 'avviato', hashUscita: null });
  registro.registra({ chi: 'modello', via: 'pc', comando: JSON.stringify(['sudo', 'nmap', '-sS', 'shop.esempio.it']), bersaglio: 'shop.esempio.it', esito: 'rifiutato', hashUscita: null });
  registro.registra({ chi: 'modello', via: 'pc', comando: JSON.stringify(['masscan', '-p1-65535', '203.0.113.0/24']), bersaglio: '203.0.113.0/24', esito: 'rifiutato', hashUscita: null });
  registro.registra({ chi: 'modello', via: 'pc', comando: JSON.stringify(['curl', '-sI', 'https://admin.esempio.it']), bersaglio: 'admin.esempio.it', esito: 'rifiutato', hashUscita: null });
  registro.registra({ chi: 'modello', via: 'pc', comando: JSON.stringify(['sudo', 'curl', '-H', `Authorization: Bearer ${SEGRETO}`, 'https://shop.esempio.it']), bersaglio: 'shop.esempio.it', esito: 'rifiutato', hashUscita: null });
}

// ---------------------------------------------------------------- G1
test('G1 inventario: /api/v1/cyber/settings dice GET e POST (non 404), kali/rifiuti solo GET', () => {
  assert.deepEqual(metodiAmmessiPerRotta('/api/v1/cyber/settings'), ['GET', 'HEAD', 'POST']);
  assert.deepEqual(metodiAmmessiPerRotta('/api/v1/cyber/kali/rifiuti'), ['GET', 'HEAD']);
  assert.equal(metodiAmmessiPerRotta('/api/v1/cyber/setting'), null, 'una lettera in meno non è coperta');
});

// ---------------------------------------------------------------- G3
test('G3 carte dei rifiuti: solo «amministratore» e «pacchetti a mano», con la versione normale e la voce del registro', (t) => {
  const { s, registro } = servizioVero(t);
  scriviRifiuti(registro);
  const carte = s.elencaRifiuti();
  assert.equal(carte.length, 3, JSON.stringify(carte));
  const [admin, pacchetti, conSegreto] = carte;
  assert.deepEqual(admin, { voce: 2, tipo: 'admin', comando: 'sudo nmap -sS shop.esempio.it', alternativa: 'nmap -sT shop.esempio.it', bersaglio: 'shop.esempio.it' });
  assert.deepEqual(pacchetti, { voce: 3, tipo: 'pacchetti', comando: 'masscan -p1-65535 203.0.113.0/24', alternativa: null, bersaglio: '203.0.113.0/24' });
  assert.equal(conSegreto.voce, 5);
  assert.equal(conSegreto.tipo, 'admin');
  for (const c of carte) assert.deepEqual(Object.keys(c).sort(), ['alternativa', 'bersaglio', 'comando', 'tipo', 'voce']);
  const testo = JSON.stringify(carte);
  assert.equal(testo.includes(SEGRETO), false, 'il segreto nel comando non esce');
  assert.equal(/firma|hash|gettone|chiave/iu.test(testo), false, testo);
});

test('G3 carte dei rifiuti: quelle vecchie (oltre 30 minuti) non tornano; spente ⇒ KALI_CYBER_SPENTA', (t) => {
  const { s, registro } = servizioVero(t, { ora: () => Date.now() + 31 * 60 * 1000 });
  scriviRifiuti(registro);
  assert.deepEqual(s.elencaRifiuti(), []);
  const spento = servizioVero(t, { acceso: false }).s;
  assert.throws(() => spento.elencaRifiuti(), { code: 'KALI_CYBER_SPENTA' });
});

test('G3 HTTP: GET kali/rifiuti manda le carte (200), mai segreti; spente ⇒ 403', async (t) => {
  const { s, registro } = servizioVero(t);
  scriviRifiuti(registro);
  const { chiama } = await avvia(t, { funzioniCyberAccese: () => true, servizioKali: s });
  const r = await chiama('GET', 'rifiuti');
  assert.equal(r.status, 200, r.testo);
  assert.deepEqual(r.json.data.map((c) => c.tipo), ['admin', 'pacchetti', 'admin']);
  assert.equal(r.testo.includes(SEGRETO), false);
  const spente = await avvia(t, { funzioniCyberAccese: () => false, servizioKali: servizioVero(t, { acceso: false }).s });
  const r2 = await spente.chiama('GET', 'rifiuti');
  assert.equal(r2.status, 403);
  assert.equal(r2.json?.error?.code, 'KALI_CYBER_SPENTA');
});

// ---------------------------------------------------------------- G4
const fin = () => ({ da: new Date(Date.now() - 1000).toISOString(), a: new Date(Date.now() + 86_400_000).toISOString() });

test('G4 servizio: un sito nuovo senza il codice di prova chiesto ⇒ rifiuto «prova-non-chiesta»; vietato e localhost non la chiedono', async (t) => {
  const { s } = servizioVero(t);
  await assert.rejects(s.attivaAmbito({ nome: 'Negozio', bersagli: [{ host: 'blog.esempio.it', classe: 'solo-visita' }], porte: [443], ...fin(), produzione: false }),
    (e) => e.code === 'KALI_AMBITO_RIFIUTATO' && e.reason === 'prova-non-chiesta');
  assert.equal(s.ambitoVerificato(), null);
  const v = await s.attivaAmbito({ nome: 'Lab', bersagli: [{ host: 'localhost', classe: 'attaccabile' }, { host: 'pagamenti.esempio.it', classe: 'bloccato' }], porte: [443], ...fin(), produzione: false });
  assert.equal(v.nome, 'Lab');
});

test('G4 HTTP: POST ambito senza prova ⇒ 4xx KALI_AMBITO_RIFIUTATO; con prova chiesta e controllata ⇒ 200', async (t) => {
  const { s, txt } = servizioVero(t);
  const { chiama, gesto } = await avvia(t, { funzioniCyberAccese: () => true, servizioKali: s });
  const corpo = { nome: 'Negozio online', bersagli: [{ host: 'shop.esempio.it', classe: 'attaccabile' }], porte: [443], ...fin(), produzione: true, confermaNome: 'shop.esempio.it' };
  const senza = await chiama('POST', 'ambito', corpo, gesto);
  assert.ok(senza.status >= 400 && senza.status < 500, `senza prova: ${senza.status}`);
  assert.equal(senza.json?.error?.code, 'KALI_AMBITO_RIFIUTATO');
  const p = await chiama('POST', 'ambito/prova', { dominio: 'shop.esempio.it' }, gesto);
  assert.equal(p.status, 200, p.testo);
  txt.set(p.json.data.txt.nome, [[p.json.data.txt.valore]]);
  const c = await chiama('POST', 'ambito/controlla', { dominio: 'shop.esempio.it', metodo: 'dns-txt' }, gesto);
  assert.equal(c.json?.data?.provata, true, c.testo);
  const con = await chiama('POST', 'ambito', corpo, gesto);
  assert.equal(con.status, 200, con.testo);
  assert.equal(con.json.data.nome, 'Negozio online');
});
