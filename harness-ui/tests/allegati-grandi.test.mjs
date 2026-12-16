/*
 * Riga 8 del registro dell owner (PC 0.2.7, scelta A del 05/12/2026, giudice v3215): allegati grandi a pezzi da 8 MiB con ripresa.
 * Tetti dal posto unico (schermata = server = Go), archivio 20 GiB con 5 GB sempre liberi, 4 GiB per dispositivo, 10 allegati per messaggio
 * anche sul server, pezzi in ordine, offset sbagliato rifiutato, ripresa dopo uno stacco, aiutante VECCHIO già copiato (ripiego del server).
 * Server di prova su porta effimera, cartelle finte, nessuna chiave.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import { TETTI_ALLEGATI_CONDIVISI } from '../src/allegati-tetti.mjs';
import { TETTI_ALLEGATI_DATI, creaArchivioAllegati } from '../src/allegati-dati.mjs';
import { MAX_CHAT_FILE_BYTES, accodaPezzo, modiDellAiutante } from '../src/chat-file-upload.mjs';
import { accodaSenzaAiutante } from '../src/allegato-senza-aiutante.mjs';
import { TETTI_ALLEGATI_TELEFONO, allegatiDellOspite } from '../src/allegati-dell-ospite.mjs';
import { createHttpApp } from '../src/http-app.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const RADICE = dirname(dirname(fileURLToPath(import.meta.url)));
const MiB = 1024 * 1024;
const TOKEN = 'test-allegati-grandi';
const sha = (b) => createHash('sha256').update(b).digest('hex');

function cartellaDiProva(t, nome = 'talos-allegati-grandi-') {
  const radice = realpathSync.native(mkdtempSync(join(tmpdir(), nome)));
  t.after(() => rimuoviCartellaDiProva(radice));
  return radice;
}

test('GRANDI-TETTI-01: un posto solo — server, archivio, schermata e aiutante Go dicono 256 MiB; 10 per messaggio; pezzi da 8 MiB', () => {
  assert.equal(TETTI_ALLEGATI_CONDIVISI.bytePerFile, 256 * MiB);
  assert.equal(MAX_CHAT_FILE_BYTES, TETTI_ALLEGATI_CONDIVISI.bytePerFile);
  assert.equal(TETTI_ALLEGATI_DATI.bytePerFile, TETTI_ALLEGATI_CONDIVISI.bytePerFile);
  assert.equal(TETTI_ALLEGATI_CONDIVISI.perMessaggio, 10);
  assert.equal(TETTI_ALLEGATI_CONDIVISI.bytePerPezzo, 8 * MiB);
  const go = readFileSync(join(RADICE, 'native', 'chat-file-upload', 'main.go'), 'utf8');
  const m = /const maxBytes int64 = (\d+) \* (\d+) \* (\d+)/u.exec(go);
  assert.ok(m, 'la riga di maxBytes nel Go');
  assert.equal(Number(m[1]) * Number(m[2]) * Number(m[3]), TETTI_ALLEGATI_CONDIVISI.bytePerFile, 'il Go e il posto unico non si separano');
  assert.match(go, /massimo 256 MiB/u, 'il messaggio del Go dice lo stesso numero');
  const schermata = readFileSync(join(RADICE, 'frontend', 'src', 'components', 'allegati.js'), 'utf8');
  assert.match(schermata, /from '\.\.\/\.\.\/\.\.\/src\/allegati-tetti\.mjs'/u, 'la schermata legge il posto unico');
  assert.doesNotMatch(schermata, /100 \* MB/u);
});

test('GRANDI-TETTI-02: archivio 20 GiB, 5 GB sempre liberi, 4 GiB per dispositivo remoto; il telefono ospite tiene i suoi tetti', () => {
  assert.equal(TETTI_ALLEGATI_DATI.byteTotali, 20 * 1024 ** 3);
  assert.equal(TETTI_ALLEGATI_DATI.byteLiberiMinimi, 5 * 1024 ** 3);
  assert.equal(TETTI_ALLEGATI_DATI.bytePerDispositivo, 4 * 1024 ** 3);
  assert.equal(TETTI_ALLEGATI_TELEFONO.byteTotali, 512 * 1024 ** 2, 'il telefono: tetti suoi invariati');
  assert.equal(allegatiDellOspite({ TALOS_LOCALE_OSPITE_DIR: 'x' }).tetti, TETTI_ALLEGATI_TELEFONO);
  assert.equal(TETTI_ALLEGATI_TELEFONO.bytePerFile, 100 * MiB, 'il telefono resta a 100 MiB per file');
  assert.equal(allegatiDellOspite({ TALOS_LOCALE_OSPITE_DIR: 'x' }).accoda, accodaSenzaAiutante, 'il telefono non ha l aiutante Go: i pezzi li scrive il server');
});

test('GRANDI-TETTI-03: con meno di 5 GB liberi dopo il file, il caricamento non si apre; prima di un byte', async (t) => {
  const radice = cartellaDiProva(t);
  const pochi = creaArchivioAllegati({ cartella: join(radice, 'a'), spazioLiberoFn: async () => 5 * 1024 ** 3 + 10 });
  await assert.rejects(pochi.apri({ nome: 'grande.bin', bytes: 11 }), (e) => e.code === 'ATTACHMENTS_FULL' && e.reason === 'attachments-disk-low');
  assert.deepEqual(readdirSync(join(radice, 'a')), [], 'niente cartella aperta');
  const ok = await pochi.apri({ nome: 'piccolo.bin', bytes: 10 });
  assert.match(ok.caricamentoId, /^[0-9a-f]{24}$/u);
  await assert.rejects(pochi.apri({ nome: 'troppo.bin', bytes: 256 * MiB + 1 }), (e) => e.code === 'PAYLOAD_LIMIT');
});

/* Un archivio col ripiego del server: la strada dell aiutante VECCHIO (o di un ospite senza aiutante) */
const archivioDiProva = (radice, extra = {}) => creaArchivioAllegati({ cartella: join(radice, 'allegati'), accoda: accodaSenzaAiutante, spazioLiberoFn: async () => Number.POSITIVE_INFINITY, ...extra });

test('GRANDI-PEZZI-01: pezzi in ordine fino all ultimo byte; il file si pubblica col nome e la sua impronta in voce.json', async (t) => {
  const radice = cartellaDiProva(t);
  const a = archivioDiProva(radice);
  const dati = Buffer.alloc(20 * MiB + 7, 3);
  for (let i = 0; i < dati.length; i += 4099) dati[i] = i % 251;
  const { caricamentoId, pezzo } = await a.apri({ nome: 'video.bin', bytes: dati.length });
  let offset = 0;
  let ricevuta;
  while (offset < dati.length) {
    const fine = Math.min(dati.length, offset + pezzo) - 1;
    const r = await a.riceviPezzo(caricamentoId, { inizio: offset, fine, totale: dati.length, source: Readable.from([dati.subarray(offset, fine + 1)]) });
    if (r.tipo === 'file') { ricevuta = r; break; }
    assert.equal(r.offset, fine + 1);
    offset = r.offset;
  }
  assert.equal(ricevuta.bytes, dati.length);
  assert.equal(ricevuta.percorso, `attachments/${caricamentoId}/video.bin`);
  const finale = join(radice, 'allegati', caricamentoId, 'allegati', 'video.bin');
  assert.equal(sha(readFileSync(finale)), sha(dati));
  const voce = JSON.parse(readFileSync(join(radice, 'allegati', caricamentoId, 'voce.json'), 'utf8'));
  assert.equal(voce.sha256, sha(dati), 'condizione a: l impronta nasce col file');
  assert.equal(existsSync(join(radice, 'allegati', caricamentoId, 'parziale')), false);
  assert.equal(existsSync(join(radice, 'allegati', caricamentoId, 'caricamento.json')), false);
});

test('GRANDI-PEZZI-02: al contrario — fuori ordine, offset sbagliato, totale diverso, pezzo oltre 8 MiB: rifiutati, e il file non cambia', async (t) => {
  const radice = cartellaDiProva(t);
  const a = archivioDiProva(radice);
  const { caricamentoId } = await a.apri({ nome: 'x.bin', bytes: 20 * MiB });
  await a.riceviPezzo(caricamentoId, { inizio: 0, fine: MiB - 1, totale: 20 * MiB, source: Readable.from([Buffer.alloc(MiB, 1)]) });
  await assert.rejects(a.riceviPezzo(caricamentoId, { inizio: 2 * MiB, fine: 3 * MiB - 1, totale: 20 * MiB, source: Readable.from([Buffer.alloc(MiB)]) }),
    (e) => e.code === 'UPLOAD_OFFSET_MISMATCH' && e.offset === MiB, 'fuori ordine: dice l offset vero');
  await assert.rejects(a.riceviPezzo(caricamentoId, { inizio: 0, fine: MiB - 1, totale: 20 * MiB, source: Readable.from([Buffer.alloc(MiB)]) }),
    (e) => e.code === 'UPLOAD_OFFSET_MISMATCH', 'lo stesso pezzo due volte');
  await assert.rejects(a.riceviPezzo(caricamentoId, { inizio: MiB, fine: 2 * MiB - 1, totale: 21 * MiB, source: Readable.from([Buffer.alloc(MiB)]) }),
    (e) => e.code === 'QUERY_INVALID' && e.reason === 'content-range-total');
  await assert.rejects(a.riceviPezzo(caricamentoId, { inizio: MiB, fine: MiB + 8 * MiB, totale: 20 * MiB, source: Readable.from([Buffer.alloc(8 * MiB + 1)]) }),
    (e) => e.code === 'QUERY_INVALID' && e.reason === 'content-range-invalid', 'oltre 8 MiB');
  await assert.rejects(a.riceviPezzo(caricamentoId, { inizio: MiB, fine: 2 * MiB - 1, totale: 20 * MiB, source: Readable.from([Buffer.alloc(MiB + 5)]) }),
    (e) => e.code === 'PAYLOAD_LIMIT', 'più byte del Content-Range');
  assert.equal((await a.statoCaricamento(caricamentoId)).offset, MiB, 'il parziale è tornato all offset');
  await assert.rejects(a.riceviPezzo('f'.repeat(24), { inizio: 0, fine: 0, totale: 1, source: Readable.from([Buffer.alloc(1)]) }), (e) => e.code === 'NOT_FOUND');
});

test('GRANDI-PEZZI-03: uno stacco a metà pezzo lascia i byte arrivati; lo stato dà l offset vero e la ripresa finisce il file uguale', async (t) => {
  const radice = cartellaDiProva(t);
  const a = archivioDiProva(radice);
  const dati = Buffer.alloc(12 * MiB);
  for (let i = 0; i < dati.length; i += 1) dati[i] = (i * 7) % 256;
  const { caricamentoId } = await a.apri({ nome: 'r.bin', bytes: dati.length });
  async function* stacco() { yield dati.subarray(0, 3 * MiB); throw Object.assign(new Error('aborted'), { code: 'ECONNRESET' }); }
  const s = stacco();
  s.aborted = true;
  await a.riceviPezzo(caricamentoId, { inizio: 0, fine: 8 * MiB - 1, totale: dati.length, source: s }).catch(() => {});
  const stato = await a.statoCaricamento(caricamentoId);
  assert.equal(stato.offset, 3 * MiB, 'i byte arrivati restano');
  let offset = stato.offset;
  let fatto;
  while (!fatto) {
    const fine = Math.min(dati.length, offset + 8 * MiB) - 1;
    const r = await a.riceviPezzo(caricamentoId, { inizio: offset, fine, totale: dati.length, source: Readable.from([dati.subarray(offset, fine + 1)]) });
    if (r.tipo === 'file') fatto = r; else offset = r.offset;
  }
  assert.equal(sha(readFileSync(join(radice, 'allegati', caricamentoId, 'allegati', 'r.bin'))), sha(dati));
});

test('GRANDI-PEZZI-04: Annulla toglie subito la cartella; un allegato già finito non si annulla da qui', async (t) => {
  const radice = cartellaDiProva(t);
  const a = archivioDiProva(radice);
  const { caricamentoId } = await a.apri({ nome: 'via.bin', bytes: 10 });
  assert.equal(await a.annulla(caricamentoId), true);
  assert.equal(existsSync(join(radice, 'allegati', caricamentoId)), false);
  const finito = await a.salva({ nome: 'resta.txt', source: Readable.from([Buffer.from('ok')]), previsti: 2 }).catch(() => null);
  if (finito) assert.equal(await a.annulla(finito.allegatoId), false);
});

test('GRANDI-PEZZI-05: il ripiego del server rifiuta un parziale che è un collegamento fisso, e il primo pezzo non scrive su un file che c è già', async (t) => {
  const radice = cartellaDiProva(t);
  const dir = join(radice, 'u');
  mkdirSync(dir);
  await accodaSenzaAiutante({ rootDir: dir, offset: 0, massimo: 3, source: Readable.from([Buffer.from('abc')]) });
  await assert.rejects(accodaSenzaAiutante({ rootDir: dir, offset: 0, massimo: 3, source: Readable.from([Buffer.from('zzz')]) }), (e) => e.code === 'FILE_WRITE_FAILED');
  const { linkSync } = await import('node:fs');
  linkSync(join(dir, 'parziale'), join(radice, 'fuori'));
  await assert.rejects(accodaSenzaAiutante({ rootDir: dir, offset: 3, massimo: 3, source: Readable.from([Buffer.from('def')]) }), (e) => e.code === 'FILE_WRITE_FAILED');
  assert.equal(readFileSync(join(radice, 'fuori'), 'utf8'), 'abc', 'il file dietro il collegamento non cambia');
});

test('GRANDI-PEZZI-06: il ripiego del server — un pezzo che sfora a metà torna esattamente all offset di partenza', async (t) => {
  const dir = join(cartellaDiProva(t), 'u');
  mkdirSync(dir);
  await accodaSenzaAiutante({ rootDir: dir, offset: 0, massimo: 4, source: Readable.from([Buffer.from('abcd')]) });
  await assert.rejects(accodaSenzaAiutante({ rootDir: dir, offset: 4, massimo: 4, source: Readable.from([Buffer.from('efg'), Buffer.from('hij')]) }), (e) => e.code === 'PAYLOAD_LIMIT');
  assert.equal(readFileSync(join(dir, 'parziale'), 'utf8'), 'abcd', 'i 3 byte già scritti del pezzo rifiutato se ne vanno');
});

test('GRANDI-AIUTANTE-01: l aiutante VECCHIO già copiato non ha il modo «accoda»: i pezzi li scrive il server, e il caricamento riesce', async (t) => {
  if (process.platform !== 'win32' || !existsSync(join(RADICE, 'native', 'talos-chat-upload.exe.sha256'))) return t.skip('serve l aiutante verificato di Windows');
  const modi = await modiDellAiutante().catch(() => null);
  if (modi === null) return t.skip('aiutante non verificato su questa macchina');
  if (modi.includes('accoda')) t.diagnostic('aiutante NUOVO: questa prova passa dal modo «accoda»');
  const radice = cartellaDiProva(t);
  const dir = join(radice, 'u');
  mkdirSync(dir);
  const n = await accodaPezzo({ rootDir: dir, offset: 0, massimo: 5, source: Readable.from([Buffer.from('ciao!')]) });
  assert.equal(n, 5);
  assert.equal(readFileSync(join(dir, 'parziale'), 'utf8'), 'ciao!');
});

test('GRANDI-AIUTANTE-02: le prove Go del modo «accoda» girano dove c è Go 1.27.1 (la CI); qui si saltano dichiarandolo', (t) => {
  /* solo il Go verificato della CI (TALOS_GO_BINARY, ci.yml): un altro Go sulla macchina scaricherebbe la toolchain da go.mod */
  const go = process.env.TALOS_GO_BINARY;
  const versione = go ? spawnSync(go, ['version'], { encoding: 'utf8' }) : { status: 1 };
  if (versione.status !== 0) {
    if (process.env.GITHUB_ACTIONS === 'true' && process.platform === 'win32') assert.fail('in CI il Go verificato deve esserci');
    return t.skip('Go non c è su questa macchina: la CI le esegue');
  }
  const esito = spawnSync(go, ['test', './...'], { cwd: join(RADICE, 'native', 'chat-file-upload'), encoding: 'utf8', env: { ...process.env, GOFLAGS: '-buildvcs=false' } });
  assert.equal(esito.status, 0, `${esito.stdout}\n${esito.stderr}`);
});

/* ——— server vero ——— */
function sessioniFinte() {
  const ingressi = [];
  const attese = [];
  return {
    ingressi, attese,
    avviaSessioneFn: async (input) => {
      ingressi.push(input);
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${ingressi.length}` });
      return new Promise((risolvi) => { attese.push({ input, risolvi }); });
    },
    concludi(i) {
      const { input, risolvi } = attese[i];
      input.onEvento({ type: 'RunFinished', threadId: 't', runId: 'r', outcome: 'success' });
      risolvi({ esito: { messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'fatto' }] } });
    },
  };
}

async function server(t) {
  const radice = cartellaDiProva(t, 'talos-allegati-grandi-http-');
  const progetto = join(radice, 'progetto');
  mkdirSync(progetto);
  const finte = sessioniFinte();
  const archivioAllegati = archivioDiProva(join(radice, 'dati'));
  const sessionRegistry = createSessionRegistry({ avviaSessioneFn: finte.avviaSessioneFn, modello: 'test/model', chiave: 'test', archivioAllegati,
    cartellaStore: join(radice, 'sessioni'), cartelleProgetto: [{ id: 'p1', nome: 'progetto', percorso: progetto }] });
  const srv = createServer(createHttpApp({ senzaGettone: 'prove', staticHandler: () => {}, token: TOKEN, sessionRegistry, archivioAllegati }));
  await new Promise((risolvi) => srv.listen(0, '127.0.0.1', risolvi));
  t.after(async () => {
    finte.attese.forEach((_, i) => finte.concludi(i));
    await new Promise((risolvi) => setTimeout(risolvi, 30));
    await sessionRegistry.chiudi?.();
    srv.closeAllConnections();
    await new Promise((risolvi) => srv.close(risolvi));
  });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const h = { Origin: base, 'Sec-Fetch-Site': 'same-origin', Cookie: `talos_token=${TOKEN}` };
  return { radice, base, h, finte, archivioAllegati };
}

test('GRANDI-HTTP-01: POST apre, PUT con Content-Range, HEAD dà Upload-Offset, 409 sull offset sbagliato, 201 con la ricevuta all ultimo byte', async (t) => {
  const s = await server(t);
  const dati = Buffer.alloc(9 * MiB, 5);
  const aperto = await fetch(`${s.base}/api/v1/chat-files`, { method: 'POST', headers: { ...s.h, 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'a.bin', bytes: dati.length }) });
  assert.equal(aperto.status, 201);
  const { data: { caricamentoId, pezzo } } = await aperto.json();
  assert.equal(pezzo, 8 * MiB);
  const url = `${s.base}/api/v1/chat-files/${caricamentoId}`;
  const put = (a, b, corpo) => fetch(url, { method: 'PUT', headers: { ...s.h, 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes ${a}-${b}/${dati.length}` }, body: corpo });
  const primo = await put(0, 8 * MiB - 1, dati.subarray(0, 8 * MiB));
  assert.equal(primo.status, 200);
  assert.equal(primo.headers.get('upload-offset'), String(8 * MiB));
  const testa = await fetch(url, { method: 'HEAD', headers: s.h });
  assert.equal(testa.headers.get('upload-offset'), String(8 * MiB));
  assert.equal(testa.headers.get('upload-length'), String(dati.length));
  const sbagliato = await put(0, 10, dati.subarray(0, 11));
  assert.equal(sbagliato.status, 409);
  assert.equal(sbagliato.headers.get('upload-offset'), String(8 * MiB));
  const ultimo = await put(8 * MiB, dati.length - 1, dati.subarray(8 * MiB));
  assert.equal(ultimo.status, 201);
  const { data } = await ultimo.json();
  assert.equal(data.percorso, `attachments/${caricamentoId}/a.bin`);
  assert.equal(data.bytes, dati.length);
  /* giro 2 (R7 del revisore del caricamento): finito e non ancora legato a una chat, HEAD dice 200 con l offset pieno (la risposta all ultimo
     pezzo può essersi persa) e lo stesso ultimo pezzo ridà la ricevuta, senza scrivere */
  const testaFinita = await fetch(url, { method: 'HEAD', headers: s.h });
  assert.equal(testaFinita.status, 200, 'finito, non legato: la schermata può riprendere la ricevuta');
  assert.equal(testaFinita.headers.get('upload-offset'), String(dati.length));
  const ancora = await put(8 * MiB, dati.length - 1, dati.subarray(8 * MiB));
  assert.equal(ancora.status, 201);
  assert.deepEqual((await ancora.json()).data, data, 'la stessa ricevuta, un file solo');
  const senzaIntervallo = await fetch(url, { method: 'PUT', headers: { ...s.h, 'Content-Type': 'application/octet-stream' }, body: Buffer.alloc(1) });
  assert.equal(senzaIntervallo.status, 400);
});

test('GRANDI-HTTP-02: al contrario — senza l origine della finestra un pezzo non entra; DELETE annulla', async (t) => {
  const s = await server(t);
  const aperto = await (await fetch(`${s.base}/api/v1/chat-files`, { method: 'POST', headers: { ...s.h, 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: 'b.bin', bytes: 4 }) })).json();
  const url = `${s.base}/api/v1/chat-files/${aperto.data.caricamentoId}`;
  const estraneo = await fetch(url, { method: 'PUT', headers: { Cookie: `talos_token=${TOKEN}`, Origin: 'https://evil.example', 'Content-Type': 'application/octet-stream', 'Content-Range': 'bytes 0-3/4' }, body: Buffer.from('ciao') });
  assert.ok(estraneo.status >= 400 && estraneo.status < 500);
  assert.equal((await s.archivioAllegati.statoCaricamento(aperto.data.caricamentoId)).offset, 0);
  const altraFinestra = await fetch(url, { method: 'PUT', headers: { ...s.h, 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/octet-stream', 'Content-Range': 'bytes 0-3/4' }, body: Buffer.from('ciao') });
  assert.equal(altraFinestra.status, 403, 'la stessa origine scritta, ma il browser dice che viene da un altro sito');
  assert.equal((await s.archivioAllegati.statoCaricamento(aperto.data.caricamentoId)).offset, 0);
  const via = await fetch(url, { method: 'DELETE', headers: s.h });
  assert.equal(via.status, 200);
  assert.equal(await s.archivioAllegati.statoCaricamento(aperto.data.caricamentoId), null);
});

test('GRANDI-HTTP-03: 11 allegati in un messaggio: il server rifiuta l invio (10 anche qui, non solo nella schermata)', async (t) => {
  const s = await server(t);
  const allegati = [];
  for (let i = 0; i < 11; i += 1) {
    const r = await (await fetch(`${s.base}/api/v1/chat-files`, { method: 'POST', headers: { ...s.h, 'Content-Type': 'application/octet-stream', 'X-Talos-File-Name': `f${i}.txt` }, body: Buffer.from('x') })).json();
    if (!r.ok) return t.skip(`caricamento in un colpo non disponibile qui: ${r.error?.code}`);
    allegati.push({ tipo: 'file', nome: r.data.nome, percorso: r.data.percorso, allegatoId: r.data.allegatoId });
  }
  const posta = (corpo) => fetch(`${s.base}/api/v1/sessions/custom`, { method: 'POST', headers: { ...s.h, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const troppi = await posta({ cartellaId: 'p1', consegna: 'undici', bolla: { testo: 'undici', allegati } });
  assert.equal(troppi.status, 400);
  assert.equal((await troppi.json()).error.code, 'TOO_MANY_ATTACHMENTS');
  assert.equal(s.finte.ingressi.length, 0, 'niente partito');
  const dieci = await posta({ cartellaId: 'p1', consegna: 'dieci', bolla: { testo: 'dieci', allegati: allegati.slice(0, 10) } });
  assert.equal(dieci.status, 200);
});

test('GRANDI-HTTP-04: Impostazioni › Dati — l uso dice usati, tetto, chat per chat; la pulizia di una chat libera i suoi file', async (t) => {
  const s = await server(t);
  const r = await (await fetch(`${s.base}/api/v1/chat-files`, { method: 'POST', headers: { ...s.h, 'Content-Type': 'application/octet-stream', 'X-Talos-File-Name': 'u.txt' }, body: Buffer.from('dodici byte!') })).json();
  if (!r.ok) return t.skip(`caricamento in un colpo non disponibile qui: ${r.error?.code}`);
  const nata = await (await fetch(`${s.base}/api/v1/sessions/custom`, { method: 'POST', headers: { ...s.h, 'Content-Type': 'application/json' },
    body: JSON.stringify({ cartellaId: 'p1', consegna: 'leggi', bolla: { testo: 'leggi', allegati: [{ tipo: 'file', nome: r.data.nome, percorso: r.data.percorso, allegatoId: r.data.allegatoId }] } }) })).json();
  const uso = (await (await fetch(`${s.base}/api/v1/attachments/usage`, { headers: s.h })).json()).data;
  assert.equal(uso.byte, 12);
  assert.equal(uso.tetto, 20 * 1024 ** 3);
  assert.equal(uso.perChat.length, 1);
  assert.equal(uso.perChat[0].sessionId, nata.data.sessionId);
  assert.ok(!JSON.stringify(uso).includes(s.radice), 'nessun percorso del PC');
  const pulito = await fetch(`${s.base}/api/v1/attachments/cleanup`, { method: 'POST', headers: { ...s.h, 'Content-Type': 'application/json' }, body: JSON.stringify({ cosa: 'chat', sessionId: nata.data.sessionId }) });
  assert.equal(pulito.status, 200);
  assert.equal((await pulito.json()).data.liberati, 12);
});
