import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

import * as store from '../src/session-store.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { aggiungiAllAttesaSync, leggiAttesa } from '../src/session-attesa.mjs';
import { CARTELLA_AFFITTI } from '../src/session-lease.mjs';

/*
 * 21/11/2026 — candidata PC 0.2.5: una riga che aspetta in memoria (il file di attesa non l'ha presa) non si riscrive per una chat
 * il cui diario non c'è più sul disco. Due processi veri sullo stesso archivio; il disco è SPIATO, mai riempito davvero.
 * «Il diario non c'è» vale solo con ENOENT: un errore di lettura (EBUSY, EACCES, EPERM, EIO) non è un'eliminazione.
 * 02/12/2026 (riga 212, candidata 0.2.6; revisore del 21/11): ENOENT sul diario vale solo se la cartella delle chat c'è; una cartella
 * via per un istante (ORFANA-03), rifatta vuota da TALOS stesso (ORFANA-04) o illeggibile (ORFANA-05) non è un'eliminazione.
 */
const FIGLIO = fileURLToPath(new URL('./fixtures/affitto-processo-elimina.mjs', import.meta.url));
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const pieno = () => Object.assign(new Error('ENOSPC: no space left on device, write (test)'), { code: 'ENOSPC' });

function discoSpiato() {
  const disco = { pieno: true, rifiutate: 0, scritte: 0 };
  disco.aggiungi = (c, s, righe) => {
    if (disco.pieno && righe[0]?.tipo === 'attesa') { disco.rifiutate += 1; throw pieno(); }
    disco.scritte += 1;
    return aggiungiAllAttesaSync(c, s, righe);
  };
  return disco;
}

/* una chat con un giro, lasciata da questo processo; `prendi(cartella, id)` la fa prendere a qualcun altro; poi arriva una riga tardiva */
async function rigaInAttesa(t, { extra = {}, prendi }) {
  const avviso = console.warn; console.warn = () => {}; t.after(() => { console.warn = avviso; });
  const errore = console.error; const log = []; console.error = (...a) => { log.push(a.map(String).join(' ')); }; t.after(() => { console.error = errore; });
  const cartella = mkdtempSync(join(tmpdir(), 'orfana-'));
  store.attivaAffittiArchivio(cartella, { etichetta: 'this TALOS', battitoMs: 50, rilascioDopoMs: 100_000 });
  t.after(() => store.disattivaAffittiArchivio(cartella));
  const stato = { sessionId: null, onEvento: null };
  const giro = new Promise((ok) => { stato.fine = ok; });
  const registro = createSessionRegistry({
    cartellaStore: cartella, affittoFraProcessi: { etichetta: 'this TALOS' }, guardaWorkspaceFn: () => () => {}, ritentaCodaAffittataMs: 50,
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    modello: 'm', chiave: 'k',
    avviaSessioneFn: async (input) => {
      while (!stato.sessionId) await pausa(5);
      stato.onEvento = input.onEvento;
      input.onEvento({ type: 'RunStarted', threadId: 't1', runId: 'r1' });
      input.onEvento({ type: 'TextMessageStart', messageId: 'm1', role: 'assistant' });
      input.onEvento({ type: 'TextMessageContent', messageId: 'm1', delta: 'g1 ' });
      input.onEvento({ type: 'TextMessageEnd', messageId: 'm1' });
      input.onEvento({ type: 'RunFinished', threadId: 't1', runId: 'r1', outcome: { type: 'success' }, result: { detto: 'Fatto.' } });
      stato.fine();
      return { ok: true, esito: { detto: 'Fatto.', comeFinita: 'concluso', messaggiFinali: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'Fatto.' }] } };
    },
    ...extra,
  });
  let chiuso = false;
  const chiudi = async () => { if (!chiuso) { chiuso = true; await registro.chiudi({ attesaMassimaMs: 1000 }).catch(() => {}); } };
  t.after(chiudi);
  const { sessionId: id } = registro.avviaLibero({ cartellaLibera: mkdtempSync(join(tmpdir(), 'orfana-l-')), consegna: 'scrivi', permessi: 'Full access' });
  stato.sessionId = id;
  await giro;
  await registro.attendiAssestamento(id);
  await store.attendiScritture({ cartellaStore: cartella, sessionId: id });
  store.affittiDellArchivio(cartella).rilascia(id);
  const altro = await prendi(cartella, id);
  await stato.onEvento({ type: 'CUSTOM', name: 'talos.tardivo', value: { id: 'tardivo-1', testo: 'the text of a chat about to be deleted' } });
  await pausa(20);
  return { cartella, id, registro, log, altro, chiudi, invia: (evento) => stato.onEvento(evento) };
}

/* la chat tenuta da un altro TALOS vivo (questo stesso pid: l'affitto non scade), senza eliminarla */
function affittoDellAltro(cartella, id) {
  mkdirSync(join(cartella, CARTELLA_AFFITTI), { recursive: true });
  writeFileSync(join(cartella, CARTELLA_AFFITTI, `${id}.json`), JSON.stringify({ istanza: '99999999-9999-4999-8999-999999999999', pid: process.pid, host: hostname(), avviatoIl: '2026-11-21T00:00:00.000Z', presoIl: '2026-11-21T00:01:00.000Z', etichetta: 'the other TALOS' }));
  return null;
}

/* il secondo TALOS: un processo vero, che prende la chat e la elimina a comando */
async function altroProcesso(t, cartella, id) {
  const figlio = spawn(process.execPath, [FIGLIO, cartella, id], { stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => { try { figlio.kill(); } catch { /* già uscito */ } });
  const righe = [];
  createInterface({ input: figlio.stdout }).on('line', (l) => righe.push(l));
  const attendi = (prefisso, ms = 20_000) => new Promise((ok, ko) => {
    const scade = setTimeout(() => ko(new Error(`the other process did not print ${prefisso}: ${righe.join(' | ')}`)), ms);
    const guarda = () => { const r = righe.find((x) => x.startsWith(prefisso)); if (r) { clearTimeout(scade); ok(r); } else setTimeout(guarda, 10); };
    guarda();
  });
  const uscito = new Promise((ok) => figlio.on('exit', ok));
  await attendi('PRONTO');
  return { elimina: async () => { figlio.stdin.write('elimina\n'); const r = await attendi('ELIMINATA'); await attendi('FINE'); await uscito; return JSON.parse(r.slice('ELIMINATA '.length)); } };
}

test('ORFANA-01 (RED before) another REAL TALOS deletes the chat while a line waits only in memory (disk full, simulated); the disk comes back: no waiting file, no journal, no chat back, after the retries and after a restart', { timeout: 120_000 }, async (t) => {
  const disco = discoSpiato();
  const { cartella, id, registro, altro, chiudi } = await rigaInAttesa(t, { extra: { aggiungiAllAttesaFn: disco.aggiungi }, prendi: (c, s) => altroProcesso(t, c, s) });
  assert.ok(disco.rifiutate >= 1, 'premise: the disk refused the waiting row');
  assert.equal(registro.righeInAttesa(id).length, 1, 'premise: the line waits in memory');
  const eliminata = await altro.elimina();
  assert.equal(eliminata?.ok, true, `premise: the other TALOS deleted the chat: ${JSON.stringify(eliminata)}`);
  assert.equal(existsSync(join(cartella, `${id}.jsonl`)), false, 'premise: the journal is gone');
  disco.pieno = false; // il disco si libera
  await pausa(800); // una quindicina di ritenti
  const dellaChat = () => readdirSync(cartella).filter((f) => f.includes(id));
  assert.deepEqual(dellaChat(), [], 'nothing of the deleted chat on the disk after the retries');
  assert.deepEqual(registro.righeInAttesa(id), [], 'the line of a deleted chat no longer waits');
  await chiudi();
  store.disattivaAffittiArchivio(cartella);
  store.attivaAffittiArchivio(cartella, { etichetta: 'restart', battitoMs: 0, rilascioDopoMs: 0 });
  const nuovo = createSessionRegistry({ cartellaStore: cartella, affittoFraProcessi: { etichetta: 'restart' }, guardaWorkspaceFn: () => () => {}, modello: 'm', chiave: 'k', avviaSessioneFn: async () => ({ ok: true, esito: {} }) });
  t.after(() => nuovo.chiudi({ attesaMassimaMs: 1000 }));
  await nuovo.ripristina();
  await pausa(200);
  assert.equal(nuovo.esiste(id), false, 'the deleted chat does not come back after a restart');
  assert.deepEqual(dellaChat(), [], 'and nothing of it is on the disk');
});

test('ORFANA-02 a reading error on the journal is NOT a deletion: the line stays in memory, and once the journal answers again the retry writes it on the disk', { timeout: 60_000 }, async (t) => {
  const disco = discoSpiato();
  const occhio = { errore: 'EBUSY', viste: 0 };
  const lstatDiarioFn = (p, o) => { // solo il diario non risponde: la cartella sì, ed è la stessa
    if (!p.endsWith('.jsonl')) return lstatSync(p, o);
    occhio.viste += 1;
    if (occhio.errore) throw Object.assign(new Error(`${occhio.errore}: resource busy or locked, lstat (test)`), { code: occhio.errore });
    return lstatSync(p, o);
  };
  const { cartella, id, registro, log } = await rigaInAttesa(t, { extra: { aggiungiAllAttesaFn: disco.aggiungi, lstatDiarioFn }, prendi: async (c, s) => affittoDellAltro(c, s) });
  assert.ok(disco.rifiutate >= 1, 'premise: the disk refused the waiting row');
  disco.pieno = false; // il disco torna, ma il diario non risponde
  for (const codice of ['EBUSY', 'EACCES', 'EPERM', 'EIO']) {
    occhio.errore = codice;
    const prima = occhio.viste;
    for (let i = 0; i < 100 && occhio.viste < prima + 2; i += 1) await pausa(10);
    assert.ok(occhio.viste >= prima + 2, `the retry looked at the journal (${codice})`);
    assert.equal(registro.righeInAttesa(id).length, 1, `${codice}: the line is not dropped`);
    assert.equal(leggiAttesa(cartella, id).attese.length, 0, `${codice}: and not written while the journal is uncertain`);
    assert.ok(log.some((l) => l.includes(`waiting line of ${id} kept in memory`) && l.includes(`(${codice})`)), `${codice}: the error is reported: ${log.join(' | ')}`);
  }
  occhio.errore = null;
  for (let i = 0; i < 100 && leggiAttesa(cartella, id).attese.length === 0; i += 1) await pausa(10);
  assert.deepEqual(leggiAttesa(cartella, id).attese.map((a) => a.record?.value?.id), ['tardivo-1'], 'the journal answers: the retry writes the line');
});

/* la cartella delle chat va via (rinominata per davvero) proprio mentre il ritento guarda il diario, e torna subito dopo */
test('ORFANA-03 (RED on the first cure of 21/11) the folder of the chats is renamed away while the retry looks at the journal and put back right after: the line is NOT let go, and the next retry writes it', { timeout: 60_000 }, async (t) => {
  const disco = discoSpiato();
  const occhio = { cartella: null, sposta: false, spostamenti: 0 };
  const lstatDiarioFn = (p, o) => {
    if (occhio.sposta && p.endsWith('.jsonl')) { occhio.sposta = false; renameSync(occhio.cartella, `${occhio.cartella}-via`); occhio.spostamenti += 1; }
    try { return lstatSync(p, o); }
    finally { if (!p.endsWith('.jsonl') && occhio.cartella && existsSync(`${occhio.cartella}-via`)) renameSync(`${occhio.cartella}-via`, occhio.cartella); }
  };
  const { cartella, id, registro, log } = await rigaInAttesa(t, { extra: { aggiungiAllAttesaFn: disco.aggiungi, lstatDiarioFn }, prendi: async (c, s) => affittoDellAltro(c, s) });
  occhio.cartella = cartella;
  assert.ok(disco.rifiutate >= 1, 'premise: the disk refused the waiting row');
  occhio.sposta = true;
  disco.pieno = false; // il disco torna proprio mentre la cartella va via
  for (let i = 0; i < 200 && leggiAttesa(cartella, id).attese.length === 0; i += 1) await pausa(10);
  assert.equal(occhio.spostamenti, 1, 'premise: the folder went away once, for real, during a retry');
  assert.equal(existsSync(`${cartella}-via`), false, 'premise: and it came back');
  assert.ok(log.some((l) => l.includes(`waiting line of ${id} kept in memory`) && l.includes('(ENOENT)')), `the doubt is reported: ${log.join(' | ')}`);
  assert.deepEqual(leggiAttesa(cartella, id).attese.map((a) => a.record?.value?.id), ['tardivo-1'], 'the folder is back: the retry writes the line');
  assert.equal(registro.righeInAttesa(id).length, 1, 'and it still waits for the chat to be free');
});

/* misurato il 02/12: con la cartella via più di un ritento, il ritento riprende l'affitto e la ricrea vuota (solo `.affitti`) */
test('ORFANA-04 the folder of the chats is renamed away long enough for TALOS to make a new empty one: a new folder is not the folder of the chat, the line is NOT let go; the old folder put back, the retry writes it', { timeout: 60_000 }, async (t) => {
  const disco = discoSpiato();
  const { cartella, id, registro, log } = await rigaInAttesa(t, { extra: { aggiungiAllAttesaFn: disco.aggiungi }, prendi: async (c, s) => affittoDellAltro(c, s) });
  assert.ok(disco.rifiutate >= 1, 'premise: the disk refused the waiting row');
  const via = `${cartella}-via`;
  let spostata = false;
  for (let i = 0; i < 200 && !spostata; i += 1) { try { renameSync(cartella, via); spostata = true; } catch { await pausa(10); } }
  assert.ok(spostata, 'premise: the folder of the chats went away');
  disco.pieno = false; // il disco torna mentre la cartella non c'è
  for (let i = 0; i < 200 && !existsSync(cartella); i += 1) await pausa(10);
  await pausa(300); // parecchi ritenti con la cartella nuova
  assert.equal(existsSync(cartella) && !existsSync(join(cartella, `${id}.jsonl`)), true, 'premise: TALOS made a new folder without the journal');
  assert.equal(registro.righeInAttesa(id).length, 1, 'the line is not let go in a new folder');
  assert.ok(log.some((l) => l.includes(`waiting line of ${id} kept in memory`) && l.includes('(CARTELLA_CAMBIATA)')), `the doubt is reported: ${log.join(' | ')}`);
  let tornata = false;
  for (let i = 0; i < 300 && !tornata; i += 1) { try { rmSync(cartella, { recursive: true, force: true }); renameSync(via, cartella); tornata = true; } catch { await pausa(10); } }
  assert.ok(tornata, 'premise: the old folder came back');
  for (let i = 0; i < 200 && leggiAttesa(cartella, id).attese.length === 0; i += 1) await pausa(10);
  assert.deepEqual(leggiAttesa(cartella, id).attese.map((a) => a.record?.value?.id), ['tardivo-1'], 'the old folder is back: the retry writes the line');
});

test('ORFANA-05 the journal answers ENOENT but the folder of the chats cannot be read: the line stays and each error is reported once; once the same folder answers, the deleted chat lets go only the line that was not on the disk', { timeout: 60_000 }, async (t) => {
  const disco = discoSpiato();
  disco.pieno = false; // la prima riga tardiva va sul disco, la seconda resta in memoria
  const occhio = { errore: null, viste: 0, cartella: null };
  const lstatDiarioFn = (p, o) => {
    if (occhio.cartella && p.endsWith('.jsonl')) throw Object.assign(new Error('ENOENT: no such file or directory, lstat (test)'), { code: 'ENOENT' });
    if (p === occhio.cartella) occhio.viste += 1;
    if (occhio.errore) throw Object.assign(new Error(`${occhio.errore}: lstat (test)`), { code: occhio.errore });
    return lstatSync(p, o);
  };
  const { cartella, id, registro, log, invia } = await rigaInAttesa(t, { extra: { aggiungiAllAttesaFn: disco.aggiungi, lstatDiarioFn }, prendi: async (c, s) => affittoDellAltro(c, s) });
  const sulDisco = () => leggiAttesa(cartella, id).attese.map((a) => a.record?.value?.id);
  assert.deepEqual(sulDisco(), ['tardivo-1'], 'premise: the first late line is on the disk');
  disco.pieno = true;
  await invia({ type: 'CUSTOM', name: 'talos.tardivo', value: { id: 'tardivo-2', testo: 'a second late line' } });
  await pausa(20);
  assert.ok(disco.rifiutate >= 1, 'premise: the disk refused the second waiting row');
  assert.equal(registro.righeInAttesa(id).length, 2, 'premise: two lines wait, one of them only in memory');
  occhio.cartella = cartella;
  disco.pieno = false;
  for (const codice of ['ENOENT', 'EBUSY', 'EACCES', 'EPERM', 'EIO']) {
    occhio.errore = codice;
    const prima = occhio.viste;
    for (let i = 0; i < 100 && occhio.viste < prima + 3; i += 1) await pausa(10);
    assert.ok(occhio.viste >= prima + 3, `the retry looked at the folder (${codice})`);
    assert.equal(registro.righeInAttesa(id).length, 2, `${codice}: the line is not dropped`);
    assert.deepEqual(sulDisco(), ['tardivo-1'], `${codice}: and not written while the folder is uncertain`);
    assert.equal(log.filter((l) => l.includes(`waiting line of ${id} kept in memory`) && l.includes(`(${codice})`)).length, 1, `${codice}: reported once: ${log.join(' | ')}`);
  }
  occhio.errore = null; // la stessa cartella risponde, il diario no: la chat è stata eliminata
  for (let i = 0; i < 100 && registro.righeInAttesa(id).length > 1; i += 1) await pausa(10);
  assert.equal(registro.righeInAttesa(id).length, 1, 'the same folder is there and the journal is not: the line only in memory is let go');
  assert.deepEqual(sulDisco(), ['tardivo-1'], 'and it was not written');
});

test('ORFANA-06 at close there is no next retry: a line whose journal cannot be checked is written as before, not lost', { timeout: 60_000 }, async (t) => {
  const disco = discoSpiato();
  const occhio = { errore: null };
  const lstatDiarioFn = (p, o) => {
    if (occhio.errore && p.endsWith('.jsonl')) throw Object.assign(new Error(`${occhio.errore}: lstat (test)`), { code: occhio.errore });
    return lstatSync(p, o);
  };
  const { cartella, id, registro, log, chiudi } = await rigaInAttesa(t, { extra: { aggiungiAllAttesaFn: disco.aggiungi, lstatDiarioFn, ritentaCodaAffittataMs: 60_000 }, prendi: async (c, s) => affittoDellAltro(c, s) });
  assert.ok(disco.rifiutate >= 1, 'premise: the disk refused the waiting row');
  assert.equal(registro.righeInAttesa(id).length, 1, 'premise: the line waits in memory');
  occhio.errore = 'EBUSY';
  disco.pieno = false;
  await chiudi();
  assert.deepEqual(leggiAttesa(cartella, id).attese.map((a) => a.record?.value?.id), ['tardivo-1'], 'the last attempt at close writes the line');
  assert.equal(log.some((l) => l.includes('LOST at close')), false, `nothing lost: ${log.join(' | ')}`);
});

/* un numero di file NTFS può superare 2^53: letto come Number, due cartelle diverse sembrerebbero la stessa */
test('ORFANA-07 the folder identity is compared whole (bigint): a folder whose file number differs only beyond 2^53 is another folder, the line stays; the same folder back, the deleted chat lets it go', { timeout: 60_000 }, async (t) => {
  const disco = discoSpiato();
  const A = 2n ** 60n + 1n;
  const occhio = { armato: false, ino: A };
  const lstatDiarioFn = (p, o) => {
    if (p.endsWith('.jsonl')) {
      if (occhio.armato) throw Object.assign(new Error('ENOENT: no such file or directory, lstat (test)'), { code: 'ENOENT' });
      return lstatSync(p, o);
    }
    return o?.bigint ? { dev: 7n, ino: occhio.ino } : { dev: 7, ino: Number(occhio.ino) };
  };
  const { id, registro, log } = await rigaInAttesa(t, { extra: { aggiungiAllAttesaFn: disco.aggiungi, lstatDiarioFn }, prendi: async (c, s) => affittoDellAltro(c, s) });
  assert.ok(disco.rifiutate >= 1, 'premise: the disk refused the waiting row');
  occhio.ino = A + 1n;
  assert.equal(Number(occhio.ino), Number(A), 'premise: as a Number the two file numbers are the same');
  occhio.armato = true;
  disco.pieno = false;
  for (let i = 0; i < 100 && !log.some((l) => l.includes('(CARTELLA_CAMBIATA)')); i += 1) await pausa(10);
  assert.ok(log.some((l) => l.includes(`waiting line of ${id} kept in memory`) && l.includes('(CARTELLA_CAMBIATA)')), `another folder is reported: ${log.join(' | ')}`);
  assert.equal(registro.righeInAttesa(id).length, 1, 'the line is not let go in another folder');
  occhio.ino = A;
  for (let i = 0; i < 100 && registro.righeInAttesa(id).length; i += 1) await pausa(10);
  assert.deepEqual(registro.righeInAttesa(id), [], 'the same folder and no journal: the line is let go');
});

test('ORFANA-08 at close the journal is gone and the same folder is there: the line of the deleted chat is let go, not written at the last attempt', { timeout: 60_000 }, async (t) => {
  const disco = discoSpiato();
  const occhio = { armato: false };
  const lstatDiarioFn = (p, o) => {
    if (occhio.armato && p.endsWith('.jsonl')) throw Object.assign(new Error('ENOENT: no such file or directory, lstat (test)'), { code: 'ENOENT' });
    return lstatSync(p, o);
  };
  const { cartella, id, registro, log, chiudi } = await rigaInAttesa(t, { extra: { aggiungiAllAttesaFn: disco.aggiungi, lstatDiarioFn, ritentaCodaAffittataMs: 60_000 }, prendi: async (c, s) => affittoDellAltro(c, s) });
  assert.ok(disco.rifiutate >= 1, 'premise: the disk refused the waiting row');
  assert.equal(registro.righeInAttesa(id).length, 1, 'premise: the line waits in memory');
  occhio.armato = true;
  disco.pieno = false;
  await chiudi();
  assert.deepEqual(leggiAttesa(cartella, id).attese, [], 'the deleted chat gets no waiting file at close');
  assert.equal(log.some((l) => l.includes('LOST at close')), false, `a deleted chat is not "lost": ${log.join(' | ')}`);
});
