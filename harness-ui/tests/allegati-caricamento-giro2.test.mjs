/*
 * Riga 8 (PC 0.2.7), giro 2 di cura, revisore del CARICAMENTO (R1-R8): le prenotazioni del tetto, la pulizia, l annullo, la ripresa della schermata.
 * Ogni prova dice il comportamento GIUSTO (le prove del revisore, in `rev-allegati-8-caricamento/prove-revisore.test.mjs`, dicevano il difetto).
 * Cartelle finte in TEMP, nessuna chiave, nessun server.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { creaArchivioAllegati } from '../src/allegati-dati.mjs';
import { accodaSenzaAiutante, salvaAllegatoSenzaAiutante } from '../src/allegato-senza-aiutante.mjs';
import { caricaAPezzi } from '../frontend/src/components/allegati-grandi.js';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const ORA = 3_600_000;
const cartella = (t) => { const d = mkdtempSync(join(tmpdir(), 'talos-carica-g2-')); t.after(() => rimuoviCartellaDiProva(d)); return d; };
const corpo = (...pezzi) => (async function* () { for (const p of pezzi) yield Buffer.from(p); })();
const tetti = (extra = {}) => ({ byteTotali: 1000, file: 2000, bytePerDispositivo: 1000, filePerDispositivo: 1000, byteLiberiMinimi: 0, bytePerFile: 600, ...extra });
const archivio = (dir, { tetti: t = {}, ...extra } = {}) => creaArchivioAllegati({ cartella: dir, salva: salvaAllegatoSenzaAiutante, accoda: accodaSenzaAiutante, tetti: tetti(t), ...extra });
const pieno = (e) => e.code === 'ATTACHMENTS_FULL';

test('CARICA-G2-R1 la prenotazione di un caricamento tolto dalla pulizia se ne va con lui; scaduto, non conta più', async (t) => {
  const dir = cartella(t);
  let ora = Date.now();
  const a = archivio(dir, { clock: () => ora });
  const x = await a.apri({ nome: 'x.bin', bytes: 500 });
  await a.riceviPezzo(x.caricamentoId, { inizio: 0, fine: 9, totale: 500, source: corpo('0123456789') });
  await assert.rejects(a.apri({ nome: 'y.bin', bytes: 600 }), pieno, 'finché è vivo, i suoi 500 contano');
  ora += 25 * ORA;
  await a.pulisci();
  assert.equal(existsSync(join(dir, x.caricamentoId)), false);
  const y = await a.apri({ nome: 'y.bin', bytes: 600 });
  assert.ok(y.caricamentoId, 'il tetto è tornato libero');
  /* scaduto senza pulizia: non conta più (la stessa età della pulizia) */
  const dir2 = cartella(t);
  let ora2 = Date.now();
  const b = archivio(dir2, { clock: () => ora2 });
  await b.apri({ nome: 'x.bin', bytes: 500 });
  ora2 += 25 * ORA;
  assert.ok((await b.apri({ nome: 'y.bin', bytes: 600 })).caricamentoId);
});

test('CARICA-G2-R1b anche il tetto dei FILE torna libero dopo la scadenza o la pulizia', async (t) => {
  const dir = cartella(t);
  let ora = Date.now();
  const a = archivio(dir, { clock: () => ora, tetti: { file: 3 } });
  for (let i = 0; i < 3; i += 1) await a.apri({ nome: `f${i}.bin`, bytes: 1 });
  await assert.rejects(a.apri({ nome: 'nuovo.bin', bytes: 1 }), pieno, 'tre aperti contano tre posti');
  ora += 25 * ORA;
  await a.pulisci();
  assert.ok((await a.apri({ nome: 'nuovo.bin', bytes: 1 })).caricamentoId);
});

test('CARICA-G2-R2 due aperture insieme: una sola passa il tetto (confronto e prenotazione nello stesso giro)', async (t) => {
  const a = archivio(cartella(t), { spazioLiberoFn: async () => 1e15, tetti: { byteLiberiMinimi: 1 } });
  await a.pronto();
  const esiti = await Promise.allSettled([a.apri({ nome: 'a.bin', bytes: 600 }), a.apri({ nome: 'b.bin', bytes: 600 })]);
  assert.deepEqual(esiti.map((e) => e.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(esiti.find((e) => e.status === 'rejected').reason.code, 'ATTACHMENTS_FULL');
});

test('CARICA-G2-R2b due POST in un colpo insieme con la misura vera del disco: uno solo passa', async (t) => {
  const dir = cartella(t);
  const a = creaArchivioAllegati({ cartella: dir, salva: salvaAllegatoSenzaAiutante, tetti: tetti({ byteLiberiMinimi: 1 }) });
  await a.pronto();
  const esiti = await Promise.allSettled([
    a.salva({ nome: 'a.bin', source: corpo('a'.repeat(600)), previsti: 600 }),
    a.salva({ nome: 'b.bin', source: corpo('b'.repeat(600)), previsti: 600 }),
  ]);
  assert.deepEqual(esiti.map((e) => e.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(a.uso().byte, 600);
});

test('CARICA-G2-R3 dopo un riavvio i caricamenti aperti si rileggono dal disco e contano', async (t) => {
  const dir = cartella(t);
  const prima = archivio(dir);
  const x = await prima.apri({ nome: 'x.bin', bytes: 600 });
  const dopo = archivio(dir);
  await assert.rejects(dopo.apri({ nome: 'y.bin', bytes: 600 }), pieno);
  await dopo.riceviPezzo(x.caricamentoId, { inizio: 0, fine: 599, totale: 600, source: corpo('x'.repeat(600)) });
  assert.equal(dopo.uso().byte, 600);
  await assert.rejects(dopo.apri({ nome: 'y.bin', bytes: 600 }), pieno, 'finito, conta come file');
});

test('CARICA-G2-R4 la pulizia guarda l ultimo byte arrivato, e mai un caricamento che sta ricevendo', async (t) => {
  const dir = cartella(t);
  const a = archivio(dir);
  const x = await a.apri({ nome: 'x.bin', bytes: 30 });
  await a.riceviPezzo(x.caricamentoId, { inizio: 0, fine: 9, totale: 30, source: corpo('a'.repeat(10)) });
  const dove = join(dir, x.caricamentoId);
  const vecchia = new Date(Date.now() - 25 * ORA);
  for (const f of ['caricamento.json', 'parziale', '']) utimesSync(f ? join(dove, f) : dove, vecchia, vecchia);
  await a.riceviPezzo(x.caricamentoId, { inizio: 10, fine: 19, totale: 30, source: corpo('b'.repeat(10)) });
  assert.ok(Date.now() - statSync(dove).mtimeMs > 24 * ORA, 'la cartella ha ancora la data vecchia');
  await a.pulisci();
  assert.equal(existsSync(dove), true, 'un pezzo appena arrivato tiene vivo il caricamento');
  assert.equal((await a.riceviPezzo(x.caricamentoId, { inizio: 20, fine: 29, totale: 30, source: corpo('c'.repeat(10)) })).tipo, 'file');
  /* un pezzo in corso da più di 24 ore (date vecchie su tutto): la pulizia non lo tocca */
  let ora = Date.now();
  const b = archivio(cartella(t), { clock: () => ora });
  const y = await b.apri({ nome: 'y.bin', bytes: 20 });
  let sblocca;
  const fermo = new Promise((r) => { sblocca = r; });
  let scritto;
  const scrittoP = new Promise((r) => { scritto = r; });
  const source = (async function* () { yield Buffer.from('a'.repeat(10)); scritto(); await fermo; yield Buffer.from('b'.repeat(10)); })();
  const pezzo = b.riceviPezzo(y.caricamentoId, { inizio: 0, fine: 19, totale: 20, source });
  await scrittoP;
  ora += 25 * ORA;
  await b.pulisci();
  sblocca();
  assert.equal((await pezzo).tipo, 'file', 'il pezzo in corso finisce e il file si pubblica');
});

test('CARICA-G2-R5 annulla mentre un pezzo scrive: il file non si pubblica, la cartella e la prenotazione se ne vanno', async (t) => {
  const dir = cartella(t);
  const a = archivio(dir);
  const x = await a.apri({ nome: 'x.bin', bytes: 600 });
  let sblocca;
  const fermo = new Promise((r) => { sblocca = r; });
  let scritto;
  const scrittoP = new Promise((r) => { scritto = r; });
  const source = (async function* () { yield Buffer.from('a'.repeat(300)); scritto(); await fermo; yield Buffer.from('b'.repeat(300)); })();
  const pezzo = a.riceviPezzo(x.caricamentoId, { inizio: 0, fine: 599, totale: 600, source }).then((v) => ({ ok: v }), (e) => ({ errore: e.code, motivo: e.reason }));
  await scrittoP;
  assert.equal(await a.annulla(x.caricamentoId), true);
  sblocca();
  assert.deepEqual(await pezzo, { errore: 'NOT_FOUND', motivo: 'upload-cancelled' });
  assert.equal(existsSync(join(dir, x.caricamentoId)), false);
  assert.equal((await a.usoDettagliato()).file, 0);
  assert.ok((await a.apri({ nome: 'y.bin', bytes: 600 })).caricamentoId, 'la prenotazione è tornata');
});

test('CARICA-G2-R6 un PUT 404 dimentica il caricamento: Riprova ne apre uno nuovo e riparte da 0', async () => {
  const chiamate = [];
  let posts = 0;
  const fetchFn = async (url, init) => {
    chiamate.push(`${init.method} ${url}`);
    if (init.method === 'POST') { posts += 1; return new Response(JSON.stringify({ ok: true, data: { caricamentoId: posts === 1 ? 'abc' : 'def' } }), { status: 201 }); }
    if (url.endsWith('/abc')) return new Response(JSON.stringify({ ok: false, error: { message: 'gone', reason: 'upload-unknown' } }), { status: 404 });
    return new Response(JSON.stringify({ ok: true, data: { tipo: 'file', nome: 'x', bytes: 100, allegatoId: 'def', percorso: 'attachments/def/x' } }), { status: 201 });
  };
  const stato = { inviati: 0 };
  const file = new Blob(['x'.repeat(100)]);
  await assert.rejects(caricaAPezzi({ file, stato, api: (p) => p, fetchFn }), (e) => e.stato === 404);
  assert.equal(stato.caricamentoId, null);
  assert.equal(stato.inviati, 0);
  const ricevuta = await caricaAPezzi({ file, stato, api: (p) => p, fetchFn });
  assert.equal(ricevuta.allegatoId, 'def');
  assert.deepEqual(chiamate, ['POST /api/v1/chat-files', 'PUT /api/v1/chat-files/abc', 'POST /api/v1/chat-files', 'PUT /api/v1/chat-files/def']);
});

/* Una schermata finta sopra l archivio vero: POST, HEAD e PUT come fa `http-app.mjs` */
function serverFinto(a, { perdiRisposta = () => false } = {}) {
  const fatti = [];
  const fetchFn = async (url, init) => {
    const id = url.split('/').pop();
    fatti.push(init.method);
    if (init.method === 'POST') { const r = await a.apri(JSON.parse(init.body)); return new Response(JSON.stringify({ ok: true, data: r }), { status: 201 }); }
    if (init.method === 'HEAD') { const s = await a.statoCaricamento(id); return new Response(null, { status: s ? 200 : 404, headers: s ? { 'Upload-Offset': String(s.offset) } : {} }); }
    const [, i, f, tot] = /bytes (\d+)-(\d+)\/(\d+)/u.exec(init.headers['Content-Range']);
    const buf = Buffer.from(await init.body.arrayBuffer());
    let esito;
    try { esito = await a.riceviPezzo(id, { inizio: +i, fine: +f, totale: +tot, source: corpo(buf) }); }
    catch (e) { return new Response(JSON.stringify({ ok: false, error: { message: e.message, reason: e.reason } }), { status: e.stato ?? 500, headers: Number.isSafeInteger(e.offset) ? { 'Upload-Offset': String(e.offset) } : {} }); }
    if (perdiRisposta(esito)) throw new TypeError('network: response lost');
    return new Response(JSON.stringify({ ok: true, data: esito }), { status: esito.tipo === 'file' ? 201 : 200 });
  };
  return { fetchFn, fatti };
}

test('CARICA-G2-R7 la risposta all ultimo pezzo si perde: la schermata riprende e riceve la ricevuta, un file solo', async (t) => {
  const a = archivio(cartella(t), { tetti: { bytePerFile: 50 * 1024 * 1024, byteTotali: 100 * 1024 * 1024, bytePerDispositivo: 100 * 1024 * 1024 } });
  let persa = false;
  const { fetchFn, fatti } = serverFinto(a, { perdiRisposta: (esito) => { if (esito.tipo === 'file' && !persa) { persa = true; return true; } return false; } });
  const file = Object.assign(new Blob(['z'.repeat(9 * 1024 * 1024)]), { name: 'z.bin' });
  const ricevuta = await caricaAPezzi({ file, stato: { inviati: 0 }, api: (p) => p, fetchFn, attendi: async () => {} });
  assert.equal(ricevuta.tipo, 'file');
  assert.equal(ricevuta.bytes, 9 * 1024 * 1024);
  assert.equal(persa, true);
  assert.deepEqual(fatti, ['POST', 'PUT', 'PUT', 'HEAD', 'PUT']);
  assert.equal((await a.usoDettagliato()).file, 1);
});

test('CARICA-G2-R8 un 409 senza Upload-Offset: si aspetta, si chiede l offset (HEAD), mai da 0, e i tentativi hanno un tetto', async () => {
  const MiB = 1024 * 1024;
  const passi = [];
  const attese = [];
  let occupato = 2;
  const fetchFn = async (url, init) => {
    if (init.method === 'HEAD') { passi.push('HEAD'); return new Response(null, { status: 200, headers: { 'Upload-Offset': String(8 * MiB) } }); }
    passi.push(init.headers['Content-Range']);
    if (occupato > 0) { occupato -= 1; return new Response(JSON.stringify({ ok: false, error: { message: 'busy', reason: 'upload-busy' } }), { status: 409 }); }
    const fine = Number(/-(\d+)\//u.exec(init.headers['Content-Range'])[1]);
    return fine + 1 >= 20 * MiB ? new Response(JSON.stringify({ ok: true, data: { tipo: 'file', bytes: 20 * MiB } }), { status: 201 })
      : new Response(JSON.stringify({ ok: true, data: { offset: fine + 1 } }), { status: 200 });
  };
  const stato = { inviati: 8 * MiB, caricamentoId: 'abc' };
  const ricevuta = await caricaAPezzi({ file: new Blob(['x'.repeat(20 * MiB)]), stato, api: (p) => p, fetchFn, attendi: async (ms) => { attese.push(ms); } });
  assert.equal(ricevuta.tipo, 'file');
  assert.equal(attese.length, 2, 'un attesa per ogni 409 senza offset');
  assert.ok(!passi.some((p) => typeof p === 'string' && p.startsWith('bytes 0-')), `mai da 0: ${passi.join(' | ')}`);
  assert.deepEqual(passi.slice(0, 5), [`bytes ${8 * MiB}-${16 * MiB - 1}/${20 * MiB}`, 'HEAD', `bytes ${8 * MiB}-${16 * MiB - 1}/${20 * MiB}`, 'HEAD', `bytes ${8 * MiB}-${16 * MiB - 1}/${20 * MiB}`]);
  /* sempre occupato: dopo i tentativi il chip va in errore, senza girare per sempre */
  let put = 0;
  const sempre = async (url, init) => {
    if (init.method === 'HEAD') return new Response(null, { status: 200, headers: { 'Upload-Offset': String(8 * MiB) } });
    put += 1;
    return new Response(JSON.stringify({ ok: false, error: { message: 'busy', reason: 'upload-busy' } }), { status: 409 });
  };
  const s2 = { inviati: 8 * MiB, caricamentoId: 'abc' };
  await assert.rejects(caricaAPezzi({ file: new Blob(['x'.repeat(20 * MiB)]), stato: s2, api: (p) => p, fetchFn: sempre, attendi: async () => {} }), (e) => e.stato === 409 && e.motivo === 'upload-busy');
  assert.ok(put <= 6, `al massimo 6 PUT, non ${put}`);
  assert.equal(s2.fase, 'errore');
  assert.equal(s2.inviati, 8 * MiB);
});
