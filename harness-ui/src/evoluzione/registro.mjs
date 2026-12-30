// @ts-check
/*
 * EV-1, lotto D (forma FORMA-CODICE-EV1-027-2026-12-06.md, riga 51; architettura cap. 8, punto 16): il REGISTRO di Evolution.
 * `<dati>/evoluzione/registro.jsonl`, in sola aggiunta, a catena: ogni riga porta in `precedente` lo sha256 dei byte della riga
 * prima (`null` solo per la prima) e in `propria` l'impronta canonica di sé (senza `propria` e `firma`); `firma` è quella della
 * porta del firmatore (`firme.mjs`) o `null`. Si divide SOLO su `\n` (U+2028 e U+2029 restano dentro la riga, come in JSON).
 * Una coda senza `\n` è una scrittura interrotta: chi legge si ferma all'ultima riga intera e lo dice (`troncata`); la prossima
 * aggiunta la toglie prima di scrivere, così la catena resta attaccata all'ultima riga intera.
 * Fonte: hermes-agent-2026-12-02/tools/skill_ledger.py:1-8 (registro JSONL con blob sha256 e ritorno indietro).
 */
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fstatSync, ftruncateSync, mkdirSync, openSync, readFileSync, readSync, writeSync, fsyncSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { setTimeout as attendi } from 'node:timers/promises';

import { impronta } from './impronte.mjs';
import { firmaDiByteAsincrona, verificaFirmaDiByte } from './firme.mjs';

const shaDellaRiga = (riga) => `sha256:${createHash('sha256').update(Buffer.from(riga, 'utf8')).digest('hex')}`;

// Lock fra processi e worker di `<dati>/evoluzione` (`quota.sqlite`), come Hermes (hermes-agent-2026-11-01/hermes_state.py:802 e :859, cron/delivery_queue.py:176):
// tentativo NON bloccante (timeout SQLite 0) e nuovi tentativi con un'attesa a caso fino alla pazienza. Ogni aggiunta alla storia e al registro passa di qui,
// così due processi non scrivono mai allo stesso `pos` né attaccano la catena alla stessa riga (revisione di d3354a564, D1 e D2).
// L'attesa è ASINCRONA (revisione di 2244e8877, D3): un lock tenuto da un altro processo non ferma più il ciclo degli eventi del server.
// Rientrante nello stesso flusso logico, mai in un altro: il salvataggio, la quarantena e il ritorno indietro annidano le scritture, e il
// contesto viaggia con `AsyncLocalStorage`; una seconda richiesta concorrente dello stesso processo aspetta il suo turno come un altro processo.
// Il contesto porta, per ogni file, la PRESA `{ attiva }` e non solo il nome: un timer o una promessa nati dentro il corpo ereditano il
// contesto anche dopo il rilascio, e senza il segno spento nel `finally` rientrerebbero senza lock mentre un altro flusso lo tiene
// (revisione di 82ad21e74, R2). Doc di Node, AsyncLocalStorage: il contesto segue ogni continuazione asincrona creata dentro run().
const contesto = new AsyncLocalStorage();
const occupato = (e) => (e?.errcode & 0xff) === 5 || /database is locked/u.test(String(e?.message));
const carica = createRequire(import.meta.url);

export async function esclusivaFraProcessi(cartella, attesaLockMs, esegui) {
  if (!Number.isFinite(attesaLockMs) || attesaLockMs < 0) throw new TypeError('attesaLockMs non valido');
  const file = resolve(cartella, 'quota.sqlite');
  const tenuti = contesto.getStore();
  if (tenuti?.get(file)?.attiva) return await esegui();
  mkdirSync(cartella, { recursive: true });
  const { DatabaseSync } = carica('node:sqlite');
  const lock = new DatabaseSync(file, { timeout: 0 });
  const presa = { attiva: false };
  try {
    const inizio = performance.now();
    const fine = inizio + attesaLockMs;
    for (;;) {
      try { lock.exec('BEGIN IMMEDIATE'); break; } catch (e) {
        if (!occupato(e) || performance.now() >= fine) throw e;
        const veloce = performance.now() - inizio < 2000;
        await attendi(Math.min(Math.max(1, fine - performance.now()), veloce ? 20 + Math.random() * 130 : 250 + Math.random() * 750));
      }
    }
    presa.attiva = true;
    const mie = new Map(tenuti ?? []);
    return await contesto.run(mie.set(file, presa), esegui);
  } finally { presa.attiva = false; lock.close(); }
}

/** Divide SOLO su `\n`: `{ intere, coda }`, dove `coda` è ciò che segue l'ultimo `\n` (vuota se il testo finisce con `\n`). */
export function righeIntere(testo) {
  const pezzi = String(testo).split('\n');
  const coda = pezzi.pop() ?? '';
  return { intere: pezzi, coda };
}

/**
 * La catena di un registro: `{ ok, righe, rotte, troncata }`. `rotte` sono gli indici (da 0) delle righe intere che non tornano:
 * non JSON, impronta propria diversa, `precedente` che non è la riga prima, firma non valida per una chiave conosciuta.
 */
export function verificaCatena(testo, { chiaviDiQuestoPC = [], chiaviConosciute = [] } = {}, visita = null) {
  const { intere, coda } = righeIntere(testo);
  const rotte = [];
  let prima = null;
  intere.forEach((grezza, i) => {
    let riga;
    try { riga = JSON.parse(grezza); } catch { riga = null; }
    let buona = riga !== null && typeof riga === 'object' && !Array.isArray(riga);
    if (buona) {
      const { propria, firma, ...corpo } = riga;
      try { buona = riga.precedente === prima && propria === impronta(corpo); }
      catch { buona = false; }
      if (buona && firma != null) {
        const esito = verificaFirmaDiByte(Buffer.from(String(propria), 'utf8'), firma, { chiaviDiQuestoPC, chiaviConosciute });
        if (esito === 'firma-non-valida') buona = false;
      }
    }
    if (!buona) rotte.push(i);
    prima = shaDellaRiga(grezza);
    if (buona) visita?.(riga, prima);
  });
  return { ok: rotte.length === 0, righe: intere.length, rotte, troncata: coda !== '' };
}

/** Toglie una coda senza `\n` (scrittura interrotta) e dice qual è l'ultima riga intera. Il file resta aperto a chi chiama. */
function chiudiLaCoda(fd) {
  const dimensione = fstatSync(fd).size;
  if (dimensione === 0) return { ultima: '', recuperata: false };
  const byte = Buffer.alloc(dimensione);
  let letti = 0;
  while (letti < dimensione) {
    const n = readSync(fd, byte, letti, dimensione - letti, letti);
    if (n === 0) throw new Error('Lettura incompleta del registro');
    letti += n;
  }
  const ultimo = byte.lastIndexOf(0x0a, letti - 1);
  if (ultimo !== letti - 1) ftruncateSync(fd, ultimo + 1);
  if (ultimo === -1) return { ultima: '', recuperata: true };
  const inizio = byte.lastIndexOf(0x0a, ultimo - 1) + 1;
  return { ultima: byte.subarray(inizio, ultimo).toString('utf8'), recuperata: ultimo !== letti - 1 };
}

/**
 * Aggiunge una riga JSON a un file in sola aggiunta, attaccata all'ultima riga intera. `fai(ultimaRiga)` rende l'oggetto da scrivere.
 * Usata dal registro e dalla storia di ogni creazione (`magazzino.mjs`).
 */
export function aggiungiRiga(file, fai) {
  const fd = openSync(file, existsSync(file) ? 'r+' : 'w+');
  try {
    const { ultima, recuperata } = chiudiLaCoda(fd);
    return scriviInCoda(fd, fai(ultima, recuperata));
  } finally {
    closeSync(fd);
  }
}

/**
 * Come `aggiungiRiga`, ma `fai` può essere asincrona (la firma del TPM passa dall'aiutante che resta vivo): il file resta
 * aperto finché la riga è scritta. Si usa dentro `esclusivaFraProcessi`, che tiene il lock per tutta l'attesa.
 */
export async function aggiungiRigaAsincrona(file, fai) {
  const fd = openSync(file, existsSync(file) ? 'r+' : 'w+');
  try {
    const { ultima, recuperata } = chiudiLaCoda(fd);
    return scriviInCoda(fd, await fai(ultima, recuperata));
  } finally {
    closeSync(fd);
  }
}

function scriviInCoda(fd, oggetto) {
  const byte = Buffer.from(`${JSON.stringify(oggetto)}\n`);
  const pos = fstatSync(fd).size;
  for (let i = 0; i < byte.length;) {
    const n = writeSync(fd, byte, i, byte.length - i, pos + i);
    if (!n) throw new Error('Scrittura incompleta del registro');
    i += n;
  }
  fsyncSync(fd);
  return oggetto;
}

/** Le righe intere di un file JSONL: `{ righe, troncata, scartate }`; una riga intera che non è JSON si salta e si conta. */
export function leggiRighe(file) {
  if (!existsSync(file)) return { righe: [], troncata: false, scartate: 0 };
  const { intere, coda } = righeIntere(readFileSync(file, 'utf8'));
  const righe = [];
  let scartate = 0;
  for (const grezza of intere) {
    try { righe.push(JSON.parse(grezza)); } catch { scartate += 1; }
  }
  return { righe, troncata: coda !== '', scartate };
}

/**
 * Il registro di Evolution nella cartella dei dati. `firmatore`: la porta `{ chiave, firma(byte) }` (`firme.mjs`), o `null`
 * («senza firma»: vale la catena); anche una funzione che la rende, riletta a ogni riga. `ora`: l'orologio, iniettabile.
 * `seLaFirmaManca(errore)`: chi la passa accetta la riga «senza firma» quando il firmatore non risponde, e lo dice lui; senza, l'errore
 * ferma la scrittura.
 */
export function creaRegistro({ cartellaDati, firmatore = null, seLaFirmaManca = null, ora = () => new Date().toISOString(), attesaLockMs = 20000 } = {}) {
  if (typeof cartellaDati !== 'string' || cartellaDati === '') throw new TypeError('creaRegistro vuole la cartella dei dati');
  const cartella = join(cartellaDati, 'evoluzione');
  const file = join(cartella, 'registro.jsonl');
  function fotografia() {
    const perId = new Map();
    let ultima = null;
    const esito = verificaCatena(existsSync(file) ? readFileSync(file, 'utf8') : '', {}, (riga, sha) => {
      ultima = sha;
      const id = riga.evento?.idCreazione;
      if (!id) return;
      if (!perId.has(id)) perId.set(id, []);
      perId.get(id).push(riga);
    });
    if (!esito.ok) throw Object.assign(new Error('Catena del registro interrotta'), { code: 'REGISTRO_NON_DISPONIBILE' });
    return { perId, ultima, troncata: esito.troncata };
  }
  return Object.freeze({
    file, fotografia,
    async aggiungi(evento, attesaData) {
      if (evento === null || typeof evento !== 'object' || Array.isArray(evento)) throw new TypeError('evento del registro non valido');
      // La coda si rilegge sotto il lock: una fotografia presa fuori che non torna più = VERSIONE_CAMBIATA, mai una catena rotta.
      return esclusivaFraProcessi(cartella, attesaLockMs, () => aggiungiRigaAsincrona(file, async (ultima, recuperata) => {
        const attesa = attesaData ?? fotografia();
        const precedente = ultima === '' ? null : shaDellaRiga(ultima);
        if (precedente !== attesa.ultima) throw Object.assign(new Error('Registro cambiato'), { code: 'VERSIONE_CAMBIATA' });
        const corpo = { schema: 'talos.evoluzione.registro.v1', ora: ora(), precedente, evento, ...(recuperata && { codaRecuperata: true }) };
        const propria = impronta(corpo);
        let firma = null;
        try { firma = await firmaDiByteAsincrona(Buffer.from(propria, 'utf8'), typeof firmatore === 'function' ? firmatore() : firmatore); }
        catch (e) { if (!seLaFirmaManca) throw e; seLaFirmaManca(e); }
        return { ...corpo, propria, firma };
      }));
    },
    leggi: () => leggiRighe(file),
    verifica: (chiavi = {}) => verificaCatena(existsSync(file) ? readFileSync(file, 'utf8') : '', chiavi),
  });
}
