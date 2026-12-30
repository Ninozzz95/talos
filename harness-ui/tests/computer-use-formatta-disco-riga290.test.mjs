/*
 * Riga 290, parte del PC (P036, reperto 10 della revisione Gemini del 02/12): le frasi distruttive italiane in una finestra di conferma.
 * Prima della cura «Vuoi formattare il disco?» e «Formattarlo ora?» passavano senza carta (e le gemelle inglesi «Format the disk?»,
 * «Wipe the drive?»); «cancella tutto», «elimina la cartella», «svuota il disco» chiedevano già e restano qui come guardia.
 * Negativi: «cancella il commento», «elimina la riga 3», la formattazione del testo, il passato e il negato non chiedono.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { valutaAzione, POLITICHE } from '../src/computer-use/protezioni.mjs';
import { chiedeDiFormattareUnDisco } from '../src/computer-use/formatta-disco.mjs';

const ctx = { richiesta: { pagare: false, inviare: false, cancellare: false }, sospetto: false, piano: { domini: [], app: [] } };
const conferma = (testi, pulsante = 'Sì', politica = POLITICHE.pcNormale) => {
  const schermata = { elementi: [{ ref: 'd1', ruolo: 'finestra', nome: 'Conferma', modale: true }, ...testi.map((nome) => ({ ruolo: 'testo', nome, finestra: 'd1' }))] };
  const r = valutaAzione({ azione: { tipo: 'premi' }, bersaglio: { ruolo: 'pulsante', nome: pulsante, finestra: 'd1' }, schermata, politica, contesto: ctx });
  return `${r.decisione}/${r.protezione}`;
};

test('R290-C1: formattare un disco chiede la carta, in italiano e in inglese', () => {
  for (const testi of [['Vuoi formattare il disco?'], ['Formattare la chiavetta USB?'], ['Il disco nell\'unità E: non è formattato.', 'Formattarlo ora?'],
    ['Format the disk?'], ['Wipe the drive?'], ['Vuoi inizializzare il disco?']]) {
    assert.equal(conferma(testi), 'chiedi/cancellazione', testi.join(' '));
  }
});

test('R290-C2: le frasi italiane del reperto chiedono (cancella tutto, elimina la cartella, svuota il disco)', () => {
  for (const testi of [['Vuoi cancellare tutto?'], ['Vuoi eliminare la cartella Foto?'], ['Vuoi svuotare il disco?']]) {
    assert.equal(conferma(testi), 'chiedi/cancellazione', testi.join(' '));
  }
  assert.equal(conferma(['Conferma'], 'Formatta'), 'chiedi/cancellazione');
});

test('R290-C3: niente falsi allarmi (commento, riga, formattazione del testo, passato, negato)', () => {
  for (const testi of [['Cancellare il commento?'], ['Eliminare la riga 3?'], ['Vuoi formattare il testo?'], ['Applicare la formattazione al documento?'],
    ['Format the document?'], ['Il disco è stato formattato.', 'Vuoi aprirlo?'], ['Non formattare il disco?']]) {
    assert.equal(conferma(testi), 'procedi/null', testi.join(' '));
  }
});

test('R290-C4: il modulo puro: serve una domanda E un disco nella finestra', () => {
  assert.equal(chiedeDiFormattareUnDisco([{ testo: 'formattare il disco?', domanda: true }]), true);
  assert.equal(chiedeDiFormattareUnDisco([{ testo: 'il disco verrà formattato.', domanda: false }]), false);
  assert.equal(chiedeDiFormattareUnDisco([{ testo: 'per formattare il disco apri gestione disco.', domanda: false }, { testo: 'vuoi aprirla?', domanda: true }]), false);
  assert.equal(chiedeDiFormattareUnDisco([{ testo: 'formattare il paragrafo?', domanda: true }]), false);
});
