/*
 * TALOS Cyber B5-UI giro 2 (16/12/2026): la Console Kali montata nel Terminale.
 * 1) Il mutante «funzioni cyber non controllate»: con le funzioni cyber spente ogni POST a una rotta Kali è rifiutato DALLA ROTTA,
 *    anche quando il servizio non controlla da sé (servizio finto che registra ogni chiamata: non deve riceverne nessuna).
 * 2) «Esporta (firmato)» del bozzetto B: `GET /api/v1/cyber/kali/registro/esporta` dà le righe firmate così come sono nel file.
 * Stub ovunque: niente WSL, niente rete.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chiaviDiProva } from './aiuto/ambito-di-prova.mjs';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const carica = (p) => import(pathToFileURL(join(ROOT, p)).href);
const { createHttpApp } = await carica('src/http-app' + '.mjs');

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
      rs.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* vuoto */ } ok({ status: rs.statusCode, json: j }); });
    });
    rq.on('error', ko);
    if (testo !== null) rq.write(testo);
    rq.end();
  });
  return { app, gesto, chiama };
}

/** Un servizio finto che NON controlla le funzioni cyber: se una chiamata arriva qui, la rotta non ha fatto il suo lavoro. */
function servizioSpia() {
  const chiamate = [];
  const segna = (nome) => async (...a) => { chiamate.push(nome); return { ok: true, a }; };
  return { chiamate, servizio: { stato: segna('stato'), installa: segna('installa'), fermaTutto: segna('fermaTutto'), attivaAmbito: segna('attivaAmbito'),
    provaProprieta: segna('provaProprieta'), controllaProva: segna('controllaProva'), consenti: segna('consenti'), rifiuta: segna('rifiuta'),
    leggiRegistro: segna('leggiRegistro'), elencaCarte: segna('elencaCarte'), esportaRegistro: segna('esportaRegistro') } };
}

test('funzioni cyber spente: ogni POST Kali è rifiutato dalla rotta (403 KALI_CYBER_SPENTA), il servizio non riceve nulla', async (t) => {
  const { chiamate, servizio } = servizioSpia();
  const { chiama, gesto } = await avvia(t, { funzioniCyberAccese: () => false, servizioKali: servizio });
  // Giro 5 (K4): «ferma» e l unica POST che passa anche a funzioni spente (Ferma tutto deve sempre funzionare).
  for (const p of ['installa', 'ambito', 'ambito/prova', 'ambito/controlla', 'carte/AAAA/consenti', 'carte/AAAA/rifiuta']) {
    const r = await chiama('POST', p, { dominio: 'shop.esempio.it', nomeSito: 'shop.esempio.it' }, gesto);
    assert.equal(r.status, 403, `POST ${p}`);
    assert.equal(r.json?.error?.code, 'KALI_CYBER_SPENTA', `POST ${p}`);
  }
  const e = await chiama('GET', 'registro/esporta');
  assert.equal(e.status, 403);
  assert.equal(e.json?.error?.code, 'KALI_CYBER_SPENTA');
  assert.deepEqual(chiamate, []);
  const f = await chiama('POST', 'ferma', {}, gesto);
  assert.equal(f.status, 200, 'POST ferma a funzioni spente');
  assert.deepEqual(chiamate, ['fermaTutto']);
});

test('funzioni cyber accese: la stessa POST arriva al servizio (la prova sopra misura la rotta, non un guasto)', async (t) => {
  const { chiamate, servizio } = servizioSpia();
  const { chiama, gesto } = await avvia(t, { funzioniCyberAccese: () => true, servizioKali: servizio });
  const r = await chiama('POST', 'ferma', {}, gesto);
  assert.equal(r.status, 200);
  assert.deepEqual(chiamate, ['fermaTutto']);
});

test('Esporta (firmato): le righe del registro così come sono nel file, firme comprese, e la chiave pubblica per verificarle', async (t) => {
  const K = chiaviDiProva();
  const dir = mkdtempSync(join(tmpdir(), 'talos-kali-esporta-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const percorsoRegistro = join(dir, 'kali', 'registro.jsonl');
  const { app, chiama, gesto } = await avvia(t, { funzioniCyberAccese: () => true, kaliConfig: {
    percorsoRegistro, chiavi: { chiavePrivata: K.privata, chiavePubblica: K.pubblica, keyId: K.keyId },
    casa: { stato: async () => ({ installata: true }), installa: async () => ({}) },
    risolviTxt: async () => { throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); },
    scarica: async (url) => ({ status: 404, url, text: async () => '' }),
  } });
  assert.equal((await chiama('POST', 'ferma', {}, gesto)).status, 200); // scrive una voce firmata
  const r = await chiama('GET', 'registro/esporta');
  assert.equal(r.status, 200);
  const d = r.json.data;
  assert.equal(d.testo, readFileSync(percorsoRegistro, 'utf8'));
  assert.match(d.nome, /^talos-kali-registro-\d{8}-\d{4}\.jsonl$/u);
  assert.equal(d.keyId, K.keyId);
  assert.equal(typeof d.chiavePubblica, 'string');
  assert.ok(d.chiavePubblica.length > 20);
  assert.equal(d.integra, true);
  const riga = JSON.parse(d.testo.trim().split('\n').at(-1));
  assert.ok(Object.values(riga).some((v) => typeof v === 'string' && v.length >= 64), 'la riga porta la sua firma');
  assert.ok(!/PRIVATE/u.test(JSON.stringify(d)), 'mai la chiave privata');
  void app;
});
