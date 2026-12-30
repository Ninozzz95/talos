// @ts-check
/*
 * EV-1, lotto D (forma FORMA-CODICE-EV1-027-2026-12-06.md, righe 50-53): «mai scrivibile».
 * `path-policy.mjs` ha l'opzione `maiScrivibili` (percorsi assoluti): una scrittura lì è un RIFIUTO
 * `MAI_SCRIVIBILE_DAL_MODELLO`, senza carta, anche in Accesso pieno; `process-policy.mjs` rifiuta un comando che nomina quella
 * cartella. Spento, cioè di serie, l'elenco è vuoto e niente cambia (nemmeno una lettura del disco).
 * Fonti: claude-code-2026-12-02/CHANGELOG.md:9104 (i percorsi protetti passano col salto dei permessi: qui no),
 * codex-2026-12-02/codex-rs/protocol/src/permissions.rs:2350-2382 (sottocartelle in sola lettura di una radice scrivibile).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  MAI_SCRIVIBILE_DAL_MODELLO, PathPolicyError, comandoNominaUnMaiScrivibile, maiScrivibileDa, motivoDaChiedere, rifiutoMaiScrivibile,
} from '../src/path-policy.mjs';
import { ProcessPolicyError, createProcessPolicy, processoNominaUnMaiScrivibile } from '../src/process-policy.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

function banco(t) {
  const radice = realpathSync(mkdtempSync(join(tmpdir(), 'talos-ev1-d-')));
  t.after(() => rimuoviCartellaDiProvaAttesa(radice));
  const dati = join(radice, 'dati');
  const evoluzione = join(dati, 'evoluzione');
  const progetto = join(radice, 'progetto');
  mkdirSync(join(evoluzione, 'oggetti'), { recursive: true });
  mkdirSync(join(dati, 'evoluzione2'), { recursive: true });
  mkdirSync(join(progetto, 'evoluzione'), { recursive: true });
  writeFileSync(join(evoluzione, 'oggetti', 'sha256-aa'), 'x');
  return { radice, dati, evoluzione, progetto, mai: [evoluzione] };
}

const nonToccareIlDisco = () => { throw new Error('il disco non va toccato a elenco vuoto'); };

test('EVD-MS-01 spento: elenco vuoto o assente = nessun rifiuto e nessuna lettura del disco', () => {
  for (const maiScrivibili of [undefined, null, [], ['']]) {
    assert.equal(maiScrivibileDa('C:/qualunque/evoluzione/oggetti/x', { cartella: 'C:/qualunque', maiScrivibili, realpathFn: nonToccareIlDisco }), null);
    assert.equal(comandoNominaUnMaiScrivibile('del C:\\qualunque\\evoluzione\\x', { cartella: 'C:/qualunque', maiScrivibili, realpathFn: nonToccareIlDisco }), null);
    assert.equal(rifiutoMaiScrivibile({ tipo: 'scrivi', percorso: 'x', cartella: 'C:/qualunque', maiScrivibili }), null);
  }
});

test('EVD-MS-02 rossa: scrittura in <dati>/evoluzione/oggetti in Accesso pieno = rifiuto, senza carta', (t) => {
  const b = banco(t);
  const bersaglio = join(b.evoluzione, 'oggetti', 'sha256-bb');
  for (const tipo of ['scrivi', 'file_edit']) {
    const r = rifiutoMaiScrivibile({ tipo, percorso: bersaglio, cartella: b.progetto, maiScrivibili: b.mai, accessoPieno: true });
    assert.equal(r?.codice, MAI_SCRIVIBILE_DAL_MODELLO, tipo);
    assert.equal(r?.radice, b.evoluzione);
  }
  /* relativo alla cartella della sessione, e la cartella stessa */
  assert.equal(rifiutoMaiScrivibile({ tipo: 'scrivi', percorso: 'evoluzione/oggetti/x', cartella: b.dati, maiScrivibili: b.mai })?.codice, MAI_SCRIVIBILE_DAL_MODELLO);
  assert.equal(rifiutoMaiScrivibile({ tipo: 'scrivi', percorso: b.evoluzione, cartella: b.progetto, maiScrivibili: b.mai })?.codice, MAI_SCRIVIBILE_DAL_MODELLO);
  /* senza carta: la domanda della carta in Accesso pieno non dice niente, quindi il rifiuto deve venire da qui */
  assert.equal(motivoDaChiedere({ tipo: 'scrivi', percorso: bersaglio, cartella: b.progetto, accessoPieno: true }), null);
  /* una lettura non è una scrittura */
  assert.equal(rifiutoMaiScrivibile({ tipo: 'leggi', percorso: bersaglio, cartella: b.progetto, maiScrivibili: b.mai }), null);
});

test('EVD-MS-03 rossa: attraverso una giunzione creata nella cartella di prova = rifiuto', (t) => {
  const b = banco(t);
  symlinkSync(b.evoluzione, join(b.progetto, 'scorciatoia'), 'junction');
  symlinkSync(b.dati, join(b.progetto, 'dati-via'), 'junction');
  for (const percorso of ['scorciatoia/oggetti/sha256-cc', 'scorciatoia/nuovo.txt', join(b.progetto, 'dati-via', 'evoluzione', 'registro.jsonl')]) {
    assert.equal(rifiutoMaiScrivibile({ tipo: 'scrivi', percorso, cartella: b.progetto, maiScrivibili: b.mai })?.codice, MAI_SCRIVIBILE_DAL_MODELLO, percorso);
  }
  /* e l'elenco scritto attraverso la giunzione vale per il percorso vero */
  assert.equal(rifiutoMaiScrivibile({ tipo: 'scrivi', percorso: join(b.evoluzione, 'x'), cartella: b.progetto, maiScrivibili: [join(b.progetto, 'scorciatoia')] })?.codice, MAI_SCRIVIBILE_DAL_MODELLO);
});

test('EVD-MS-04 rossa al contrario: C:/progetto/evoluzione/x, <progetto>/evoluzione e <dati>/evoluzione2 NON sono rifiutati', (t) => {
  const b = banco(t);
  for (const [percorso, cartella] of [
    ['C:/progetto/evoluzione/x', 'C:/progetto'],
    [join(b.progetto, 'evoluzione', 'x'), b.progetto],
    ['evoluzione/oggetti/x', b.progetto],
    [join(b.dati, 'evoluzione2', 'x'), b.progetto],
    [join(b.dati, 'evoluzione.bak'), b.progetto],
    [join(b.dati, 'altro.txt'), b.progetto],
  ]) {
    assert.equal(rifiutoMaiScrivibile({ tipo: 'scrivi', percorso, cartella, maiScrivibili: b.mai }), null, percorso);
  }
});

test('EVD-MS-05 rossa: le grafie di Windows dello stesso posto sono rifiutate', { skip: process.platform !== 'win32' }, (t) => {
  const b = banco(t);
  for (const percorso of [
    `\\\\?\\${b.evoluzione}\\x`,
    b.evoluzione.toUpperCase() + '\\x',
    `${b.evoluzione}. \\x`,
    b.evoluzione.replaceAll('\\', '/') + '/oggetti/x',
  ]) {
    assert.equal(rifiutoMaiScrivibile({ tipo: 'scrivi', percorso, cartella: b.progetto, maiScrivibili: b.mai })?.codice, MAI_SCRIVIBILE_DAL_MODELLO, percorso);
  }
});

test('EVD-MS-06 rossa: un comando di shell che nomina la cartella = rifiuto; uno che non la nomina passa', (t) => {
  const b = banco(t);
  const opzioni = { cartella: b.progetto, maiScrivibili: b.mai };
  for (const comando of [
    `Remove-Item -Recurse "${b.evoluzione}\\oggetti"`,
    `echo x > ${b.evoluzione}\\oggetti\\sha256-dd`,
    `cp a.txt '${b.evoluzione.replaceAll('\\', '/')}/registro.jsonl'`,
    `del scorciatoia2\\..\\..\\dati\\evoluzione\\x`,
  ]) {
    assert.equal(comandoNominaUnMaiScrivibile(comando, opzioni)?.codice, MAI_SCRIVIBILE_DAL_MODELLO, comando);
    assert.equal(rifiutoMaiScrivibile({ tipo: 'shell', comando, ...opzioni })?.codice, MAI_SCRIVIBILE_DAL_MODELLO, comando);
  }
  for (const comando of ['echo evoluzione', `dir ${join(b.dati, 'evoluzione2')}`, 'git status', `type ${join(b.progetto, 'evoluzione', 'x')}`]) {
    assert.equal(comandoNominaUnMaiScrivibile(comando, opzioni), null, comando);
  }
});

test('EVD-MS-07: un elenco con un percorso non assoluto è un errore di chi chiama, non un via libera', () => {
  assert.throws(() => maiScrivibileDa('x', { cartella: 'C:/p', maiScrivibili: ['relativo/evoluzione'] }), (e) => e instanceof PathPolicyError && e.code === 'MAI_SCRIVIBILI_NON_VALIDI');
});

function politica(b, extra = {}) {
  const chiamate = [];
  const finto = (...a) => { chiamate.push(a); return { pid: 1 }; };
  const p = createProcessPolicy({ allowedExecutables: ['git'], cwdRoot: b.radice, spawnFn: finto, execFileFn: finto, execFileSyncFn: finto, ...extra });
  return { p, chiamate };
}

test('EVD-PP-01 spento: senza elenco la politica dei processi resta quella di oggi', (t) => {
  const b = banco(t);
  const { p, chiamate } = politica(b);
  p.spawn('git', ['-C', b.evoluzione, 'status'], { cwd: b.evoluzione });
  assert.equal(chiamate.length, 1);
  assert.equal(processoNominaUnMaiScrivibile({ args: [b.evoluzione], cwd: b.progetto, maiScrivibili: [] }), null);
});

test('EVD-PP-02 rossa: un processo che nomina la cartella è rifiutato prima di partire', (t) => {
  const b = banco(t);
  symlinkSync(b.evoluzione, join(b.progetto, 'scorciatoia'), 'junction');
  const { p, chiamate } = politica(b, { maiScrivibili: b.mai });
  const casi = [
    [['-C', b.evoluzione, 'status'], b.progetto],
    [['add', join(b.evoluzione, 'oggetti', 'x')], b.progetto],
    [[`--output=${b.evoluzione}\\x`], b.progetto],
    [['add', 'evoluzione/oggetti'], b.dati],
    [['add', 'scorciatoia/x'], b.progetto],
    [['status'], join(b.evoluzione, 'oggetti')],
  ];
  for (const [args, cwd] of casi) {
    for (const via of ['spawn', 'execFile', 'execFileSync']) {
      assert.throws(() => p[via]('git', args, { cwd }), (e) => e instanceof ProcessPolicyError && e.code === MAI_SCRIVIBILE_DAL_MODELLO, `${via} ${args.join(' ')}`);
    }
  }
  assert.equal(chiamate.length, 0);
  for (const [args, cwd] of [[['add', join(b.dati, 'evoluzione2', 'x')], b.progetto], [['add', 'evoluzione/x'], b.progetto], [['log', '--grep=evoluzione'], b.progetto]]) {
    p.spawn('git', args, { cwd });
  }
  assert.equal(chiamate.length, 3);
});

test('EVD-PP-03: un elenco non valido ferma la politica alla nascita', () => {
  assert.throws(() => createProcessPolicy({ maiScrivibili: ['relativo'] }), (e) => e instanceof ProcessPolicyError && e.code === 'POLICY_INVALID');
  assert.throws(() => createProcessPolicy({ maiScrivibili: null }), (e) => e instanceof ProcessPolicyError && e.code === 'POLICY_INVALID');
  assert.throws(() => createProcessPolicy({ maiScrivibili: 'C:/x' }), (e) => e instanceof ProcessPolicyError && e.code === 'POLICY_INVALID');
});
