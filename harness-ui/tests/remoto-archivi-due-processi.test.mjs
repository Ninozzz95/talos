import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { creaAdattatorePortachiaviInMemoria } from '../src/adattatore-keyring.mjs';
import { creaCustodeFileComputerUse } from '../src/computer-use/file-approvati.mjs';
import { creaArchiviCustoditi } from '../src/remoto/archivi-custoditi.mjs';
import { creaElencoDispositivi } from '../src/remoto/dispositivi.mjs';
import { creaRemoto } from '../src/remoto/index.mjs';
import { creaRotteRemoto } from '../src/remoto/rotte.mjs';

/*
 * 22/12/2026, riga 132, secondo giro (revisione avversaria): due processi di TALOS sugli stessi archivi del remoto, la domanda che dice
 * che cosa è cambiato, gli avvisi col tetto, i file che non si leggono. Ogni `avvia()` è un processo: stesso portachiavi, stessa cartella.
 */
function banco(t) {
  const dir = mkdtempSync(join(tmpdir(), 'talos-remoto-due-'));
  t.after(() => rimuoviCartellaDiProva(dir));
  const cartella = join(dir, 'remoto'); mkdirSync(cartella);
  const keyring = creaAdattatorePortachiaviInMemoria();
  const file = (n) => join(cartella, `${n}.json`);
  const ora = { ms: 1_800_000_000_000 };
  const avvia = ({ portachiavi = keyring } = {}) => {
    const avvisi = [];
    const archivi = creaArchiviCustoditi({ cartella, portachiavi, avvisa: (azione, nomi) => avvisi.push([azione, ...nomi]), attendi: async () => {}, adesso: () => ora.ms });
    const telefoni = creaElencoDispositivi({ file: file('telefoni'), fs: archivi.fs });
    const remoto = creaRemoto({ keyring, fileImpostazioni: file('impostazioni'), fileTelefoni: file('telefoni'), archivi, chiama: async () => ({ dati: null }),
      sessionRegistry: { esiste: () => false }, iscriviConRigiocata: () => () => {}, caricaIroh: async () => ({}), nomePc: 'PC',
      avviaTrasporto: async () => ({ id: 'pc-id', relayDiCasa: () => null, indirizziDiretti: () => [], ferma: async () => {} }) });
    const cambiati = async () => { await telefoni.elenca(); return archivi.cambiati(); };
    return { avvisi, archivi, telefoni, remoto, cambiati, rotta: creaRotteRemoto({ remoto }) };
  };
  const cambia = (n, fn) => { const j = JSON.parse(readFileSync(file(n), 'utf8')); fn(j); writeFileSync(file(n), JSON.stringify(j)); };
  return { cartella, keyring, file, ora, avvia, cambia };
}
const falso = (o = {}) => ({ id: 'falso-0001', endpointId: 'FALSO-0123456789', nome: 'Finto', collegatoAlle: 1, ultimaVoltaAlle: 1, revocatoAlle: null, ...o });
const entra = async (p, chi) => Boolean(await p.telefoni.ammesso(chi));
const vuoto = (percorso) => ({ v: 1, dispositivi: { 'telefono-01': [{ percorso, at: 1 }] } });

test('ARC-10 due processi: A collega e revoca, B legge e scrive «visto», riavvio: la revoca resta, il nuovo resta, zero avvisi', async (t) => {
  const b = banco(t);
  const A = b.avvia(); const vecchio = await A.telefoni.aggiungi({ endpointId: 'VECCHIO', nome: 'Pixel' });
  const B = b.avvia(); assert.equal(await entra(B, 'VECCHIO'), true);
  await A.telefoni.aggiungi({ endpointId: 'NUOVO', nome: 'Pad' });
  assert.equal(await entra(B, 'NUOVO'), true, 'B prende la versione approvata da A');
  await A.telefoni.revoca(vecchio.id);
  assert.equal(await entra(B, 'VECCHIO'), false, 'la revoca vale subito anche in B');
  await B.telefoni.visto(vecchio.id);
  assert.deepEqual([await entra(A, 'VECCHIO'), await entra(A, 'NUOVO')], [false, true]);
  const C = b.avvia();
  assert.deepEqual([await entra(C, 'VECCHIO'), await entra(C, 'NUOVO'), await C.cambiati()], [false, true, null]);
  assert.deepEqual([A.avvisi, B.avvisi, C.avvisi], [[], [], []]);
});

test('ARC-11 il file di prima della revoca rimesso da fuori non fa rientrare il telefono nemmeno nel processo che non ha revocato', async (t) => {
  const b = banco(t);
  const A = b.avvia(); const v = await A.telefoni.aggiungi({ endpointId: 'VECCHIO', nome: 'Pixel' });
  const prima = readFileSync(b.file('telefoni'), 'utf8');
  const B = b.avvia(); await entra(B, 'VECCHIO');
  await A.telefoni.revoca(v.id);
  writeFileSync(b.file('telefoni'), prima);
  assert.equal(await entra(B, 'VECCHIO'), false);
  assert.equal(await entra(A, 'VECCHIO'), false);
});

test('ARC-12 le impostazioni: chi scrive parte dall’ultima versione approvata, non dalla sua copia di prima', async (t) => {
  const b = banco(t); const A = b.avvia(); const B = b.avvia();
  await A.remoto.stato(); await B.remoto.stato();
  await A.remoto.imposta({ relay: { modo: 'proprio', url: 'https://relay.mio.example/' } });
  await B.remoto.imposta({ acceso: false });
  assert.match(readFileSync(b.file('impostazioni'), 'utf8'), /relay\.mio\.example/);
  assert.deepEqual([A.avvisi, B.avvisi], [[], []]);
});

for (const [caso, voce, nome] of [['revocatoAlle "x"', falso({ revocatoAlle: 'x' }), 'Finto'], ['revocatoAlle true', falso({ revocatoAlle: true }), 'Finto'],
  ['nome oggetto', falso({ nome: { toString: 1, valueOf: 1 } }), null], ['nome con a capo e bidi', falso({ nome: 'Pad\n\u202Eoiggaggap' + 'x'.repeat(200) }), undefined]]) {
  test(`ARC-13 chi entrerebbe si vede sempre nella domanda e nell’avviso d’adozione: ${caso}`, async (t) => {
    const b = banco(t); const A = b.avvia(); await A.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
    b.cambia('telefoni', (j) => { j.dispositivi.push(voce); });
    const testo = readFileSync(b.file('telefoni'), 'utf8');
    const Q = b.avvia(); const c = await Q.cambiati();
    assert.equal(c.telefoni.length, 2);
    const visto = c.telefoni[1];
    assert.deepEqual([visto.codice, visto.collegatoAlle], ['FALS O-01 2345 6789', 1]);
    if (nome !== undefined) assert.equal(visto.nome, nome);
    else assert.ok(!/[\n\u202E]/u.test(visto.nome) && [...visto.nome].length <= 64, visto.nome);
    writeFileSync(b.file('telefoni'), testo);
    const N = b.avvia({ portachiavi: creaAdattatorePortachiaviInMemoria() });
    assert.equal(await entra(N, 'FALSO-0123456789'), true, 'senza voce si adotta');
    assert.deepEqual(N.avvisi.map((a) => [a[0], a.length]), [['adopted', 3]]);
    assert.equal(N.avvisi[0][2], visto.nome ?? 'FALS O-01 2345 6789');
  });
}

test('ARC-14 adozione: l’avviso esce sempre se il file c’è, anche con un elenco vuoto o strano', async (t) => {
  for (const testo of ['{"v":1,"dispositivi":[]}', 'null', '{rotto']) {
    const b = banco(t); writeFileSync(b.file('telefoni'), testo);
    const p = b.avvia(); await p.telefoni.elenca().catch(() => {});
    assert.deepEqual(p.avvisi, [['adopted', 'telefoni.json']], testo);
  }
});

test('ARC-15 «cambiati» dice quali file: solo le cartelle consentite ⇒ i telefoni entrano e la domanda elenca i percorsi', async (t) => {
  const b = banco(t); const A = b.avvia(); await A.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  writeFileSync(b.file('consensi'), JSON.stringify(vuoto('C:/rubata')));
  writeFileSync(b.file('impostazioni'), '{"acceso":true}');
  const Q = b.avvia();
  assert.equal(await entra(Q, 'VERO'), true);
  const { visto, ...c } = Q.archivi.cambiati();
  assert.match(visto, /^[0-9a-f]{64}$/u);
  assert.deepEqual(c, { tieni: true, chiusi: false, telefoni: null, consensi: [{ percorso: 'C:/rubata', dispositivo: 'telefono-01' }], bloccate: null, tolte: [], tolteIgnote: false, impostazioni: true });
});

test('ARC-16 «tienili» senza il segno di ciò che si è visto, o col testo cambiato dopo, si rifiuta col suo codice', async (t) => {
  const b = banco(t); const A = b.avvia(); await A.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  b.cambia('telefoni', (j) => { j.dispositivi[0].nome = 'Pixel di Nino'; });
  const Q = b.avvia(); const { visto } = await Q.cambiati();
  await assert.rejects(Q.archivi.decidi(true), { code: 'REMOTE_DEVICES_CHANGED_AGAIN' });
  b.cambia('telefoni', (j) => { j.dispositivi.push(falso()); });
  const scelta = (corpo) => Q.rotta({ method: 'POST', percorso: '/api/v1/remote/changed', corpo });
  const no = await scelta({ tieni: true, visto });
  assert.deepEqual([no.stato, no.errore?.code], [409, 'REMOTE_DEVICES_CHANGED_AGAIN']);
  assert.equal(await entra(Q, 'VERO'), false);
  const ora = await Q.cambiati();
  assert.deepEqual(ora.telefoni.map((v) => v.nome), ['Pixel di Nino', 'Finto'], 'la domanda nuova mostra il testo di adesso');
  assert.equal((await scelta({ tieni: true, visto: 7 })).stato, 400);
  assert.equal((await scelta({ tieni: true, visto: ora.visto })).stato, 200);
  assert.equal(await entra(Q, 'VERO'), true);
});

test('ARC-17 al massimo un avviso per file ogni 10 minuti', async (t) => {
  const b = banco(t); const A = b.avvia(); await A.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  const raffica = async () => { for (let i = 0; i < 8; i += 1) { writeFileSync(b.file('telefoni'), `{"x":${i}}`); assert.equal(await entra(A, 'VERO'), true); } };
  await raffica(); assert.deepEqual(A.avvisi, [['changed', 'telefoni.json']]);
  writeFileSync(b.file('consensi'), '{}'); await entra(A, 'VERO');
  assert.equal(A.avvisi.length, 2, 'un altro file ha il suo avviso');
  b.ora.ms += 600_000; await raffica(); assert.equal(A.avvisi.length, 3);
});

test('ARC-18 una cartella al posto del file: il suo codice, nessun telefono fantasma, e «toglili» rimette tutto in piedi', async (t) => {
  const b = banco(t); const A = b.avvia(); await A.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  rmSync(b.file('telefoni')); mkdirSync(b.file('telefoni'));
  const Q = b.avvia(); const c = await Q.cambiati();
  assert.deepEqual([c.tieni, c.chiusi, c.telefoni], [false, true, []]);
  await assert.rejects(Q.telefoni.aggiungi({ endpointId: 'FANTASMA', nome: 'F' }), { code: 'REMOTE_FILE_UNREADABLE' });
  assert.equal(await entra(Q, 'FANTASMA'), false);
  await assert.rejects(Q.archivi.decidi(true, c.visto), { code: 'REMOTE_DEVICES_CHANGED_AGAIN' });
  await Q.archivi.decidi(false);
  await Q.telefoni.aggiungi({ endpointId: 'DOPO', nome: 'Pad' });
  assert.deepEqual([await entra(Q, 'DOPO'), await entra(Q, 'VERO'), Q.archivi.cambiati()], [true, false, null]);
});

test('ARC-19 JSON rotto: «tienili» non si offre né si accetta, «toglili» dà un archivio vuoto e il collegamento torna', async (t) => {
  for (const n of ['telefoni', 'consensi', 'cartelle-bloccate']) {
    const b = banco(t); const A = b.avvia(); await A.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
    writeFileSync(b.file(n), '{rotto');
    const Q = b.avvia(); const c = await Q.cambiati();
    assert.deepEqual([c.tieni, c.chiusi], [false, n === 'telefoni'], n);
    await assert.rejects(Q.archivi.decidi(true, c.visto), { code: 'REMOTE_DEVICES_CHANGED_AGAIN' }, n);
    await Q.archivi.decidi(false);
    await Q.telefoni.aggiungi({ endpointId: 'DOPO', nome: 'Pad' });
    assert.equal(await entra(b.avvia(), 'DOPO'), true, n);
  }
});

test('ARC-20 un salvataggio fallito lascia l’elenco com’era: niente telefono fantasma, la revoca non detta non è persa in memoria', async (t) => {
  const b = banco(t); let rotto = false;
  /* come `archivi.fs.stat`: una firma che si crede subito, senza la finestra incerta dei 2 secondi che farebbe rileggere il disco */
  const fs = { ...fsp, stat: async () => ({ mtimeNs: 0n, size: 1 }), rename:async (...a) => { if (rotto) throw Object.assign(new Error('pieno'), { code: 'ENOSPC' }); return fsp.rename(...a); } };
  const telefoni = creaElencoDispositivi({ file: b.file('telefoni'), fs }); const p = { telefoni };
  await telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  rotto = true;
  await assert.rejects(telefoni.aggiungi({ endpointId: 'FANTASMA', nome: 'F' }), { code: 'ENOSPC' });
  assert.deepEqual([await entra(p, 'FANTASMA'), await entra(p, 'VERO'), (await telefoni.elenca()).length], [false, true, 1]);
});

test('ARC-21 portachiavi in sola lettura: una riga di registro sola, e i telefoni restano', async (t) => {
  const b = banco(t); const A = b.avvia(); await A.telefoni.aggiungi({ endpointId: 'VERO', nome: 'Pixel' });
  const righe = []; const prima = console.warn; console.warn = (...a) => righe.push(a.join(' ')); t.after(() => { console.warn = prima; });
  const Q = b.avvia({ portachiavi: { ...b.keyring, get: (...a) => b.keyring.get(...a), set: () => { throw Object.assign(new Error('sola lettura'), { code: 'KEYRING_READ_ONLY' }); } } });
  await assert.rejects(Q.telefoni.aggiungi({ endpointId: 'DOPO', nome: 'Pad' }), { code: 'REMOTE_FILES_NOT_PROTECTED' }, 'salvato sì, protetto no: chi chiede lo sa');
  for (let i = 0; i < 10; i += 1) assert.equal(await entra(Q, 'DOPO'), true);
  assert.equal(righe.filter((r) => r.includes('could not be saved to the keychain')).length, 1, righe.join('\n'));
});

test('ARC-22 una dipendenza null del custode vale come assente', (t) => {
  const b = banco(t); writeFileSync(b.file('telefoni'), 'x');
  const c = creaCustodeFileComputerUse({ file: [b.file('telefoni')], portachiavi: b.keyring, deps: { readFile: null, readFileSync: null, rename: null, renameSync: null, scrivi: null, readdir: null, stat: null, unlink: null } });
  return c.controlla().then((e) => assert.deepEqual([e.errori.length, e.ripristinati.length, c.impronta(b.file('telefoni'))], [0, 1, 'assente'], 'si legge davvero, col lettore di serie'));
});
