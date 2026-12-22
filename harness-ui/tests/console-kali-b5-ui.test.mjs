/*
 * TALOS Cyber B5-UI (16/12/2026): le rotte sottili della Console Kali (`/api/v1/cyber/kali/*`) e il servizio `servizio-kali.mjs`.
 * ⛔ Il gettone della seconda conferma nasce SOLO dal clic della persona (POST «consenti» con Origin e Sec-Fetch-Site della pagina
 *    di TALOS) e non torna mai nella risposta; un nome del sito sbagliato è rifiutato e la carta resta; tutto spento di serie.
 * Stub ovunque: niente WSL, niente rete (DNS finto).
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
const AF = await carica('src/kernel/ambito-firmato.mjs');
const { nomeSitoUguale } = await carica('src/kernel/servizio-kali.mjs');

const cartella = (t) => { const d = mkdtempSync(join(tmpdir(), 'talos-b5ui-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

async function avvia(t, { acceso = true, txt = new Map(), conConfig = true } = {}) {
  const K = chiaviDiProva();
  const dir = cartella(t);
  const stato = { acceso };
  const kaliConfig = conConfig ? {
    percorsoRegistro: join(dir, 'kali', 'registro.jsonl'),
    chiavi: { chiavePrivata: K.privata, chiavePubblica: K.pubblica, keyId: K.keyId },
    casa: { stato: async () => ({ installata: true }), installa: async () => ({}) },
    risolviTxt: async (n) => { if (!txt.has(n)) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); return txt.get(n); },
    scarica: async (url) => ({ status: 404, url, text: async () => '' }),
  } : null;
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, funzioniCyberAccese: () => stato.acceso, kaliConfig });
  const server = createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => server.close(r)));
  const porta = server.address().port;
  const gesto = { origin: `http://127.0.0.1:${porta}`, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
  const chiama = (metodo, percorso, corpo, intestazioni = {}) => new Promise((ok, ko) => {
    const testo = corpo === undefined ? null : JSON.stringify(corpo);
    const rq = request({ host: '127.0.0.1', port: porta, method: metodo, path: `/api/v1/cyber/kali/${percorso}`, headers: intestazioni }, (rs) => {
      let b = ''; rs.setEncoding('utf8'); rs.on('data', (d) => { b += d; });
      rs.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* vuoto */ } ok({ status: rs.statusCode, testo: b, json: j }); });
    });
    rq.on('error', ko);
    if (testo !== null) rq.write(testo);
    rq.end();
  });
  return { app, kali: app.servizioKali, stato, K, dir, gesto, chiama, kaliConfig, porta };
}

/** Un ambito in produzione firmato con le chiavi del servizio e una prova DNS valida (DNS finto). */
function ambitoProduzione(K, txt, host = 'shop.esempio.it') {
  const t0 = Date.now();
  const g = AF.emettiGettone({ dominio: host, ora: t0 });
  txt.set(g.txt.nome, [[g.txt.valore]]);
  const file = AF.firmaAmbito({ schema: AF.SCHEMA_AMBITO, id: 'negozio', produzione: true, porte: [443],
    finestra: { da: new Date(t0 - 1000).toISOString(), a: new Date(t0 + 5 * 24 * 3600 * 1000).toISOString() },
    bersagli: [{ host, classe: 'attaccabile' }], prove: [{ dominio: host, metodo: 'dns-txt', gettone: g.gettone, scadenza: g.scadenza }] }, K.privata, K.keyId);
  return { file, impronta: AF.improntaDelFileAmbito(file) };
}

test('spenta di serie: lo stato dice solo «spenta», ogni altra rotta è rifiutata', async (t) => {
  const { chiama, gesto } = await avvia(t, { acceso: false });
  const s = await chiama('GET', 'stato');
  assert.equal(s.status, 200);
  assert.deepEqual(s.json.data, { acceso: false });
  for (const [m, p] of [['GET', 'carte'], ['GET', 'registro'], ['POST', 'installa'], ['POST', 'ambito/prova']]) {
    const r = await chiama(m, p, m === 'POST' ? {} : undefined, m === 'POST' ? gesto : {});
    assert.equal(r.status, 403, `${m} ${p}`);
    assert.equal(r.json.error.code, 'KALI_CYBER_SPENTA');
  }
});

test('B4R3 spenta E senza configurazione: ogni rotta POST/GET dice KALI_CYBER_SPENTA (403), mai 503', async (t) => {
  const { chiama, gesto } = await avvia(t, { acceso: false, conConfig: false });
  for (const [m, p] of [['POST', 'installa'], ['POST', 'ambito/prova'], ['POST', 'carte/x/consenti'], ['POST', 'carte/x/rifiuta'],
    ['GET', 'carte'], ['GET', 'registro']]) {
    const r = await chiama(m, p, m === 'POST' ? {} : undefined, m === 'POST' ? gesto : {});
    assert.equal(r.status, 403, `${m} ${p}`);
    assert.equal(r.json?.error?.code, 'KALI_CYBER_SPENTA', `${m} ${p}`);
  }
});

test('accesa ma senza configurazione: KALI_NON_CONFIGURATA', async (t) => {
  const { chiama } = await avvia(t, { conConfig: false });
  const r = await chiama('GET', 'carte');
  assert.equal(r.status, 503);
  assert.equal(r.json.error.code, 'KALI_NON_CONFIGURATA');
});

test('il gettone NON si ottiene senza il clic: niente Origin, Origin estranea, niente Sec-Fetch-Site, tipo sbagliato', async (t) => {
  const txt = new Map();
  const { chiama, kali, K, gesto, porta } = await avvia(t, { txt });
  const { impronta } = ambitoProduzione(K, txt);
  const ricevuti = [];
  const { id } = kali.chiediConferma({ comando: 'nmap -sT --script vuln shop.esempio.it', sito: 'shop.esempio.it', porta: 443, titolo: 'scan',
    produzione: true, impronta, alConsenso: ({ secondaConferma }) => { ricevuti.push(secondaConferma); } });
  const corpo = { nomeSito: 'shop.esempio.it' };
  const senza = [
    {},
    { 'content-type': 'application/json' },
    { ...gesto, origin: 'http://evil.example' },
    { ...gesto, origin: `http://127.0.0.1:${porta + 1}` },
    { ...gesto, 'sec-fetch-site': 'cross-site' },
    { origin: gesto.origin, 'content-type': 'application/json' },
    { ...gesto, 'content-type': 'text/plain' },
  ];
  for (const h of senza) {
    const r = await chiama('POST', `carte/${id}/consenti`, corpo, h);
    assert.equal(r.status, 403, JSON.stringify(h));
    // un'Origin estranea la ferma già la guardia comune dell'app (ORIGIN_FORBIDDEN); le altre, la guardia del gesto
    assert.ok(['KALI_GESTO_RICHIESTO', 'ORIGIN_FORBIDDEN'].includes(r.json.error.code), r.json.error.code);
  }
  assert.equal(ricevuti.length, 0, 'nessun gettone senza il clic');
  assert.equal(kali.elencaCarte().length, 1, 'la carta resta');
  // la via del modello: nessuna origine diversa dalla carta crea il gettone
  assert.throws(() => AF.emettiConfermaUmana({ impronta, origine: 'modello' }), { message: /^second confirmation: origin not allowed \(modello\);/ });
  // nessuna rotta GET porta un gettone
  for (const p of ['stato', 'carte', 'registro']) {
    const r = await chiama('GET', p);
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(r.testo, /secondaConferma|gettone/u, p);
  }
});

test('nome del sito sbagliato: 422 e la carta resta; nome giusto: un gettone valido, mai nella risposta', async (t) => {
  const txt = new Map();
  const { chiama, kali, K, gesto } = await avvia(t, { txt });
  const { file, impronta } = ambitoProduzione(K, txt);
  const ricevuti = [];
  const { id } = kali.chiediConferma({ comando: 'nmap -sT --script vuln shop.esempio.it', sito: 'shop.esempio.it', porta: 443, titolo: 'scan',
    produzione: true, impronta, alConsenso: ({ secondaConferma }) => { ricevuti.push(secondaConferma); } });
  for (const nomeSito of ['shop.esempio.com', '', 'esempio.it', null]) {
    const r = await chiama('POST', `carte/${id}/consenti`, { nomeSito }, gesto);
    assert.equal(r.status, 422, String(nomeSito));
    assert.equal(r.json.error.code, 'KALI_NOME_SITO_SBAGLIATO');
  }
  assert.equal(ricevuti.length, 0);
  assert.equal(kali.elencaCarte().length, 1, 'la carta resta dopo il nome sbagliato');
  const ok = await chiama('POST', `carte/${id}/consenti`, { nomeSito: '  Shop.Esempio.IT. ' }, gesto);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json.data, { id, stato: 'consentita' });
  assert.equal(ricevuti.length, 1);
  assert.equal(typeof ricevuti[0]?.gettone, 'string');
  assert.ok(!ok.testo.includes(ricevuti[0].gettone), 'il gettone non torna alla pagina');
  assert.equal(kali.elencaCarte().length, 0, 'la carta è consumata');
  const di = { testo: JSON.stringify(file), chiavePubblica: K.pubblica, ora: () => Date.now(),
    risolviTxt: async (n) => { if (!txt.has(n)) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); return txt.get(n); },
    scarica: async (url) => ({ status: 404, url, text: async () => '' }) };
  await assert.rejects(AF.verificaAmbitoFirmato(di), (e) => e.motivo === 'produzione-senza-seconda-conferma');
  const v = await AF.verificaAmbitoFirmato({ ...di, secondaConferma: ricevuti[0] });
  assert.equal(v.produzione, true);
  const di2 = await chiama('POST', `carte/${id}/consenti`, { nomeSito: 'shop.esempio.it' }, gesto);
  assert.equal(di2.status, 404, 'la carta vale una volta');
  assert.equal(di2.json.error.code, 'KALI_CARTA_NON_TROVATA');
});

test('fuori produzione: un clic basta, senza gettone; «Rifiuta» non consente', async (t) => {
  const { chiama, kali, gesto } = await avvia(t);
  const chiamate = [];
  const a = kali.chiediConferma({ comando: 'nmap -sT 10.231.78.5', sito: '10.231.78.5', titolo: 'lab', alConsenso: (x) => chiamate.push(['si', x]), alRifiuto: () => chiamate.push(['no']) });
  const b = kali.chiediConferma({ comando: 'nmap -sT 10.231.78.6', sito: '10.231.78.6', titolo: 'lab', alConsenso: (x) => chiamate.push(['si', x]), alRifiuto: () => chiamate.push(['no']) });
  assert.equal((await chiama('POST', `carte/${a.id}/consenti`, {}, gesto)).status, 200);
  assert.equal((await chiama('POST', `carte/${b.id}/rifiuta`, {}, gesto)).status, 200);
  assert.deepEqual(chiamate, [['si', { secondaConferma: null }], ['no']]);
  const carte = await chiama('GET', 'carte');
  assert.deepEqual(carte.json.data, []);
});

test('il registro firmato è collegato: voci scritte, catena integra', async (t) => {
  const { chiama, kali, gesto, kaliConfig } = await avvia(t);
  const { id } = kali.chiediConferma({ comando: 'nmap -sT 10.231.78.5', sito: '10.231.78.5', titolo: 'lab' });
  await chiama('POST', `carte/${id}/consenti`, {}, gesto);
  await chiama('POST', 'ferma', {}, gesto);
  const r = await chiama('GET', 'registro');
  assert.equal(r.status, 200);
  assert.equal(r.json.data.integra, true);
  assert.equal(r.json.data.totale, 3);
  assert.deepEqual(r.json.data.voci.map((v) => [v.chi, v.esito]), [['modello', 'aspetta-conferma'], ['persona', 'consentito'], ['persona', 'fermato']]);
  assert.equal(readFileSync(kaliConfig.percorsoRegistro, 'utf8').trim().split('\n').length, 3);
  const s = await chiama('GET', 'stato');
  assert.equal(s.json.data.installata, true);
  assert.equal(s.json.data.registro.voci, 3);
});

test('ambito: codice di prova, «Controlla» col DNS finto, e in produzione il nome del sito per firmare', async (t) => {
  const txt = new Map();
  const { chiama, gesto } = await avvia(t, { txt });
  const p = await chiama('POST', 'ambito/prova', { dominio: 'blog.esempio.it' }, gesto);
  assert.equal(p.status, 200);
  assert.equal(p.json.data.dominio, 'blog.esempio.it');
  const c1 = await chiama('POST', 'ambito/controlla', { dominio: 'blog.esempio.it', metodo: 'dns-txt' }, gesto);
  assert.equal(c1.json.data.provata, false);
  txt.set(p.json.data.txt.nome, [[p.json.data.txt.valore]]);
  const c2 = await chiama('POST', 'ambito/controlla', { dominio: 'blog.esempio.it', metodo: 'dns-txt' }, gesto);
  assert.equal(c2.json.data.provata, true);
  const ora = Date.now();
  const corpo = { nome: 'Blog', bersagli: [{ host: 'blog.esempio.it', classe: 'attaccabile' }], porte: [443],
    da: new Date(ora - 1000).toISOString(), a: new Date(ora + 5 * 24 * 3600 * 1000).toISOString(), produzione: true };
  const senzaClic = await chiama('POST', 'ambito', { ...corpo, confermaNome: 'blog.esempio.it' });
  assert.equal(senzaClic.status, 403);
  const sbagliato = await chiama('POST', 'ambito', { ...corpo, confermaNome: 'blog.esempio.com' }, gesto);
  assert.equal(sbagliato.status, 422);
  assert.equal(sbagliato.json.error.code, 'KALI_NOME_SITO_SBAGLIATO');
  for (const produzione of ['true', 1, null]) { // cura B4R5: un «true» scritto come testo non diventa un ambito di prova
    const r = await chiama('POST', 'ambito', { ...corpo, produzione, confermaNome: 'blog.esempio.it' }, gesto);
    assert.equal(r.json?.error?.code, 'KALI_AMBITO_RIFIUTATO', String(produzione));
    assert.equal((await chiama('GET', 'stato')).json.data.ambito, null, String(produzione));
  }
  const giusto = await chiama('POST', 'ambito', { ...corpo, confermaNome: 'blog.esempio.it' }, gesto);
  assert.equal(giusto.status, 200, giusto.testo);
  assert.equal(giusto.json.data.nome, 'Blog');
  assert.equal(giusto.json.data.produzione, true);
  assert.doesNotMatch(giusto.testo, /secondaConferma/u);
  const s = await chiama('GET', 'stato');
  assert.equal(s.json.data.ambito.nome, 'Blog');
});

test('nomeSitoUguale: spazi, maiuscole e punto finale non contano; vuoto o diverso mai', () => {
  assert.equal(nomeSitoUguale(' Shop.Esempio.it. ', 'shop.esempio.it'), true);
  assert.equal(nomeSitoUguale('', ''), false);
  assert.equal(nomeSitoUguale(null, 'shop.esempio.it'), false);
  assert.equal(nomeSitoUguale('shop.esempio.it.evil', 'shop.esempio.it'), false);
});
