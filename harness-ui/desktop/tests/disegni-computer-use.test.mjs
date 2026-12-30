/*
 * Owner 28/12/2026, «Interruttore, acceso»: i disegni del computer use (bordo, segni, barra con «Ferma») accesi di serie e spenti dalla persona, ma a riposo
 *   sullo schermo non c'è NIENTE. Bolla e segno sono quelli veri; Electron è finto, come in `bolla-finestra.test.mjs` e `segno-finestra.test.mjs`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaBolla, SCORCIATOIA_BOLLA } from '../bolla-finestra.mjs';
import { creaSegnoFinestre } from '../segno-finestra.mjs';
import { creaDisegniComputerUse } from '../disegni-computer-use.mjs';
import { aspetta, BASE, finti, prossimoGiro, vivi } from './fixtures/segno-finestre-finte.mjs';

/** Il guscio intero, con le finestre finte. `forzata` = avviato con `--talos-bolla`. */
function guscio(t, { forzata = false, vecchio = false, graziaMs = 25, giriFuoco = 2 } = {}) {
  const perBolla = finti(); const perSegno = finti();
  const scorciatoie = new Map();
  const globalShortcut = {
    isRegistered: (a) => scorciatoie.has(a), register: (a, f) => { scorciatoie.set(a, f); return true; }, unregister: (a) => { scorciatoie.delete(a); },
  };
  const cartella = mkdtempSync(join(tmpdir(), 'talos-disegni-'));
  const screen = { ...perBolla.dipendenze.screen, getDisplayMatching: () => perBolla.schermi[0] };
  const bolla = creaBolla({ BrowserWindow: perBolla.dipendenze.BrowserWindow, globalShortcut, screen, registro: () => {}, portaDavanti: () => {},
    accesa: forzata, filePosto: join(cartella, 'bolla.json'), lingua: 'it-IT' });
  const segno = creaSegnoFinestre({ ...perSegno.dipendenze, accesa: forzata, vecchio });
  let menu = 0; const righe = [];
  const disegni = creaDisegniComputerUse({ bolla, segno, alCambio: () => { menu += 1; }, registro: (r) => righe.push(r), graziaMs, giriFuoco });
  t.after(() => { disegni.chiudi(); bolla.chiudi(); segno.chiudi(); rmSync(cartella, { recursive: true, force: true }); });
  return {
    bolla, segno, disegni, scorciatoie, righe, menu: () => menu,
    finestraBolla: () => vivi(perBolla)[0], finestreSegno: () => vivi(perSegno), nate: () => perBolla.finestre.length + perSegno.finestre.length,
    /** Ciò che la persona può vedere o perdere: finestre vive, scorciatoia presa, voce nel vassoio. */
    sulloSchermo: () => ({ finestre: vivi(perBolla).length + vivi(perSegno).length, scorciatoia: scorciatoie.has(SCORCIATOIA_BOLLA), voce: bolla.voceDelMenu() !== null }),
  };
}
const NIENTE = Object.freeze({ finestre: 0, scorciatoia: false, voce: false });
function figlio() {
  const proc = new EventEmitter();
  proc.connected = true; proc.mandati = [];
  proc.send = (m) => { proc.mandati.push(m); return true; };
  return proc;
}
const comincia = { tipo: 'cu-disegni', attivi: true };
const finisce = { tipo: 'cu-disegni', attivi: false };

test('DISEGNI-01 a riposo NIENTE: il server caricato non fa nascere finestre, scorciatoia o voce, nemmeno con la scorciatoia chiesta all avvio', async (t) => {
  const g = guscio(t);
  g.disegni.aggiorna(BASE, 1);
  /* ciò che `main.mjs` fa a ogni avvio e a ogni caricamento */
  await g.bolla.aggiorna(BASE, 1); await g.segno.aggiorna(BASE, 1); g.bolla.registraScorciatoia(); g.bolla.mostra();
  assert.deepEqual(g.sulloSchermo(), NIENTE);
  assert.equal(g.nate(), 0, 'nessuna finestra nemmeno nascosta: costerebbe RAM');
  assert.equal(g.disegni.accesi(), false);
});

test('DISEGNI-02 un compito li accende da solo e avvisa il server a pagine caricate; finito, dopo la breve attesa non resta niente', async (t) => {
  const g = guscio(t); const server = figlio();
  g.disegni.aggiorna(BASE, 1);
  assert.equal(g.disegni.messaggio(server, comincia), true);
  await prossimoGiro();
  assert.deepEqual(g.sulloSchermo(), { finestre: 3, scorciatoia: true, voce: true }, 'la barra e un segno per schermo');
  assert.equal(g.finestraBolla().caricati.length, 1); assert.ok(g.finestraBolla().caricati[0].startsWith(BASE));
  assert.equal(g.finestraBolla().visibile, false, 'la barra appare quando il compito lo dice, come prima');
  assert.deepEqual(server.mandati, [{ tipo: 'cu-disegni-pronti', segno: true, barra: null }], 'le finestre finte non hanno un numero di Windows');
  assert.equal(g.menu(), 1, 'il vassoio si rifà');
  for (const w of g.finestreSegno()) { w.carica(200); w.batti(); }
  assert.equal(g.segno.acceso(), true, 'il segno si vede');
  g.disegni.messaggio(server, finisce);
  assert.equal(g.sulloSchermo().finestre, 3, 'il risultato resta un momento');
  await aspetta(90);
  assert.deepEqual(g.sulloSchermo(), NIENTE);
  assert.equal(g.segno.acceso(), false);
  assert.equal(g.menu(), 2);
});

test('DISEGNI-03 un secondo compito subito dopo riusa le finestre; dopo il riposo ne nascono di nuove', async (t) => {
  const g = guscio(t, { graziaMs: 60 }); const server = figlio();
  g.disegni.aggiorna(BASE, 1);
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  g.disegni.messaggio(server, finisce); g.disegni.messaggio(server, comincia);
  await aspetta(130);
  assert.equal(g.nate(), 3, 'niente ricariche');
  assert.equal(g.finestraBolla().caricati.length, 1);
  assert.equal(server.mandati.length, 2, 'ogni compito ha la sua risposta');
  g.disegni.messaggio(server, finisce); await aspetta(160);
  assert.deepEqual(g.sulloSchermo(), NIENTE);
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  assert.equal(g.sulloSchermo().finestre, 3); assert.equal(g.nate(), 6);
});

test('DISEGNI-04 spenti dalla persona (`subito`) o con il server uscito spariscono all istante, anche dentro l attesa di fine compito', async (t) => {
  const g = guscio(t, { graziaMs: 60_000 }); const server = figlio();
  g.disegni.aggiorna(BASE, 1);
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  g.disegni.messaggio(server, { ...finisce, subito: true });
  assert.deepEqual(g.sulloSchermo(), NIENTE);
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  g.disegni.messaggio(server, finisce);
  g.disegni.messaggio(server, { ...finisce, subito: true });
  assert.deepEqual(g.sulloSchermo(), NIENTE, 'spenti durante l attesa');
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  assert.equal(g.sulloSchermo().finestre, 3);
  g.disegni.figlioUscito(server, true);
  assert.deepEqual(g.sulloSchermo(), NIENTE, 'un server caduto non lascia una barra orfana');
});

test('DISEGNI-05 due server: finché uno lavora restano; l uscita dell altro non li tocca', async (t) => {
  const g = guscio(t); const uno = figlio(); const due = figlio();
  g.disegni.aggiorna(BASE, 1);
  g.disegni.messaggio(uno, comincia); g.disegni.messaggio(due, comincia); await prossimoGiro();
  assert.equal(g.nate(), 3, 'un caricamento solo');
  g.disegni.figlioUscito(uno, false); await aspetta(60);
  assert.equal(g.sulloSchermo().finestre, 3);
  g.disegni.messaggio(due, finisce); await aspetta(90);
  assert.deepEqual(g.sulloSchermo(), NIENTE);
});

test('DISEGNI-06 mentre la persona scrive nella barra non gliela si toglie; oltre il tetto sì', async (t) => {
  const g = guscio(t, { graziaMs: 40, giriFuoco: 3 }); const server = figlio();
  g.disegni.aggiorna(BASE, 1);
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  g.finestraBolla().isFocused = () => true;
  g.disegni.messaggio(server, finisce);
  await aspetta(60);
  assert.equal(g.sulloSchermo().finestre, 3);
  await aspetta(260);
  assert.deepEqual(g.sulloSchermo(), NIENTE);
});

test('DISEGNI-07 dove il segno non può vedersi il server lo sa e non lo aspetta; la barra con «Ferma» c è lo stesso', async (t) => {
  const g = guscio(t, { vecchio: true }); const server = figlio();
  g.disegni.aggiorna(BASE, 1);
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  assert.deepEqual(server.mandati, [{ tipo: 'cu-disegni-pronti', segno: false, barra: null }]);
  assert.deepEqual(g.sulloSchermo(), { finestre: 1, scorciatoia: true, voce: true });
});

test('DISEGNI-08 prima che la pagina abbia un indirizzo non nasce niente e il server non resta ad aspettare; un server uscito non riceve risposta', async (t) => {
  const g = guscio(t); const server = figlio();
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  assert.deepEqual(server.mandati, [{ tipo: 'cu-disegni-pronti', segno: false, barra: null }]);
  assert.equal(g.nate(), 0);
  const uscito = figlio(); uscito.connected = false;
  g.disegni.messaggio(uscito, comincia); await prossimoGiro();
  assert.deepEqual(uscito.mandati, []);
});

test('DISEGNI-09 `--talos-bolla` resta una forzatura: finestre e scorciatoia ci sono a riposo e dopo un compito', async (t) => {
  const g = guscio(t, { forzata: true }); const server = figlio();
  g.disegni.aggiorna(BASE, 1);
  await g.bolla.aggiorna(BASE, 1); await g.segno.aggiorna(BASE, 1); g.bolla.registraScorciatoia();
  assert.deepEqual(g.sulloSchermo(), { finestre: 3, scorciatoia: true, voce: true });
  g.disegni.messaggio(server, comincia); await prossimoGiro();
  g.disegni.messaggio(server, { ...finisce, subito: true });
  assert.deepEqual(g.sulloSchermo(), { finestre: 3, scorciatoia: true, voce: true });
  assert.equal(g.nate(), 3, 'il compito non le ricarica');
});

test('DISEGNI-10 AL CONTRARIO: messaggi strani e app chiusa non aprono niente', async (t) => {
  const g = guscio(t); const server = figlio();
  g.disegni.aggiorna(BASE, 1);
  for (const m of [null, 'cu-disegni', {}, { tipo: 'cu-disegni' }, { tipo: 'cu-disegni', attivi: 1 }, { tipo: 'cu-disegni', attivi: 'true' }, { tipo: 'segno', attivi: true }]) {
    assert.equal(g.disegni.messaggio(server, m), false, JSON.stringify(m));
  }
  assert.equal(g.disegni.messaggio(null, comincia), false);
  g.disegni.chiudi();
  assert.equal(g.disegni.messaggio(server, comincia), false);
  await prossimoGiro();
  assert.equal(g.nate(), 0);
});

test('DISEGNI-11 il guscio usa il modulo (messaggi, uscita del server, indirizzo, chiusura) e il pacchetto lo porta', () => {
  const main = readFileSync(new URL('../main.mjs', import.meta.url), 'utf8');
  assert.match(main, /const disegni = creaDisegniComputerUse\(\{ bolla, segno,/u);
  assert.match(main, /disegni\.messaggio\(proc, messaggio\)/u);
  assert.match(main, /disegni\.figlioUscito\(proc, ciclo\.handle\(\) === handle\)/u);
  assert.match(main, /disegni\.aggiorna\(base, generazione\)/u);
  assert.match(main, /disegni\.chiudi\(\)/u);
  const pacchetto = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(pacchetto.build.files.includes('disegni-computer-use.mjs'), 'senza, il programma installato non parte');
});
