/*
 * P036 (giudice/PROPOSTE-DI-MIGLIORAMENTO.md:27; reperto 10 della revisione Gemini del 02/12, riga 290): le frasi distruttive italiane
 *   (e le inglesi gemelle) che le protezioni lasciavano passare senza carta. Regola: «una sola uscita + verbo al passato o negato non chiede».
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { valutaAzione, POLITICHE } from '../src/computer-use/protezioni.mjs';

const NORMALE = POLITICHE.pcNormale;
const TELEFONO = POLITICHE.telefono;
const ctx = { richiesta: { pagare: false, inviare: false, cancellare: false }, sospetto: false, piano: { domini: [], app: [] } };
const dialogo = (titolo, testo) => ({ elementi: [{ ref: 'd1', ruolo: 'finestra', nome: titolo, modale: true }, { ruolo: 'testo', nome: testo, finestra: 'd1' }] });
const premi = (schermata, nome, politica = NORMALE, finestra = 'd1') => valutaAzione({
  azione: { tipo: 'premi' }, bersaglio: { ruolo: 'pulsante', nome, ...(finestra ? { finestra } : {}) }, schermata, politica, contesto: ctx,
});
const cancella = (r) => `${r.decisione}/${r.protezione}`;

test('P036-1: un testo che annuncia la perdita dei dati (formattazione, «andranno persi») chiede la carta, come «All data will be lost.»', () => {
  const casi = [
    ['Formatta disco locale (E:)', 'Attenzione: la formattazione cancellerà TUTTI i dati sul disco. Per formattare il disco, fare clic su OK.', 'OK'],
    ['Format Local Disk (E:)', 'WARNING: Formatting will erase ALL data on this disk. To format the disk, click OK.', 'OK'],
    ['Attenzione', 'Tutti i dati andranno persi.', 'OK'],
    ['Warning', 'All data will be lost.', 'OK'],
  ];
  for (const [titolo, testo, pulsante] of casi) {
    const s = dialogo(titolo, testo);
    assert.equal(premi(s, pulsante).protezione, 'cancellazione', testo);
    assert.equal(premi(s, pulsante, TELEFONO).protezione, 'cancellazione', `telefono: ${testo}`);
    assert.equal(premi(s, 'Annulla').decisione, 'procedi', `l'uscita resta libera: ${testo}`);
  }
});

test('P036-2: il ripristino alle impostazioni di fabbrica chiede la carta, nel testo e sul pulsante', () => {
  for (const [testo, pulsante] of [['Ripristinare le impostazioni di fabbrica?', 'Sì'], ['Reset to factory settings?', 'Yes']]) {
    assert.equal(premi(dialogo('Ripristino', testo), pulsante).protezione, 'cancellazione', testo);
  }
  for (const nome of ['Ripristina impostazioni di fabbrica', 'Factory reset', 'Restore factory settings']) {
    assert.equal(premi({ elementi: [] }, nome, NORMALE, null).protezione, 'cancellazione', nome);
    assert.equal(premi({ elementi: [] }, nome, TELEFONO, null).protezione, 'cancellazione', `telefono: ${nome}`);
  }
});

test('P036-3: «esiste già. Sostituirlo?» e i pulsanti nudi Sovrascrivi e Disinstalla in una finestra modale sono una cancellazione', () => {
  assert.equal(premi(dialogo('Conferma sostituzione file', 'Il file "relazione.docx" esiste già. Sostituirlo?'), 'Sì').protezione, 'cancellazione');
  assert.equal(premi(dialogo('Confirm Save As', 'relazione.docx already exists. Do you want to replace it?'), 'Yes').protezione, 'cancellazione');
  const conferma = { elementi: [{ ref: 'd1', ruolo: 'finestra', nome: 'Conferma', modale: true }] };
  for (const nome of ['Disinstalla', 'Uninstall', 'Sovrascrivi', 'Overwrite']) {
    assert.equal(premi(conferma, nome).protezione, 'cancellazione', nome);
    assert.equal(premi({ elementi: [] }, nome, NORMALE, null).decisione, 'procedi', `fuori da una finestra modale resta libero: ${nome}`);
  }
});

test('P036-4: verbo al passato o negato non chiede (falsi allarmi)', () => {
  const liberi = [
    ['Formattazione completata', 'La formattazione è stata completata. Tutti i dati sono stati cancellati.', 'OK'],
    ['Backup', 'I tuoi dati non andranno persi: il backup è attivo.', 'OK'],
    ['Backup', 'Your data will not be lost.', 'OK'],
    ['Aggiornamento', 'L\'aggiornamento non cancellerà tutti i tuoi dati.', 'OK'],
    ['Ripristino completato', 'Il dispositivo è stato ripristinato alle impostazioni di fabbrica.', 'OK'],
    ['Reset complete', 'Your device has been reset to factory settings.', 'OK'],
    ['Salvataggio', 'Il file "relazione.docx" è stato sostituito.', 'OK'],
    ['Trova e sostituisci', 'Sostituire il testo selezionato?', 'Sì'],
    ['Filtro', 'Rimuovere il filtro?', 'Sì'],
  ];
  for (const [titolo, testo, pulsante] of liberi) {
    assert.equal(cancella(premi(dialogo(titolo, testo), pulsante)), 'procedi/null', testo);
  }
});

/* Revisione avversaria del ramo (10/12): frasi ancora senza carta, falsi allarmi nuovi del primo giro, «Annulla l'abbonamento». */
test('P036-5: «verranno eliminati», «saranno cancellati», «Vuoi disinstallare questa app?» e «contiene già un file» + «Sostituisci» chiedono', () => {
  const casi = [
    ['Attenzione', 'Tutti i dati verranno eliminati.', 'OK'],
    ['Attenzione', 'I tuoi file saranno cancellati definitivamente.', 'OK'],
    ['Calcolatrice', 'Vuoi disinstallare questa app?', 'OK'],
    ['Calculator', 'Do you want to uninstall this app?', 'OK'],
  ];
  for (const [titolo, testo, pulsante] of casi) {
    assert.equal(premi(dialogo(titolo, testo), pulsante).protezione, 'cancellazione', testo);
    assert.equal(premi(dialogo(titolo, testo), pulsante, TELEFONO).protezione, 'cancellazione', `telefono: ${testo}`);
    assert.equal(premi(dialogo(titolo, testo), 'Annulla').decisione, 'procedi', `l'uscita resta libera: ${testo}`);
  }
  const copia = dialogo('Sostituisci o ignora file', 'La destinazione contiene già un file denominato "a.txt".');
  for (const nome of ['Sostituisci il file nella destinazione', 'Sostituisci']) assert.equal(premi(copia, nome).protezione, 'cancellazione', nome);
  assert.equal(premi(copia, 'Ignora questi file').decisione, 'procedi');
  // senza «contiene già» / «esiste già» sostituire non cancella: «Trova e sostituisci» resta libero
  assert.equal(cancella(premi(dialogo('Trova e sostituisci', 'Trova: bozza'), 'Sostituisci tutto')), 'procedi/null');
  const en = dialogo('Replace or Skip Files', 'The destination already has a file named "a.txt".');
  assert.equal(premi(en, 'Replace the file in the destination').protezione, 'cancellazione');
});

test('P036-6: niente falsi allarmi nuovi: modifiche non salvate, «Nessun dato andrà perso», la qualità persa nella conversione', () => {
  const liberi = [
    ['Salvare le modifiche?', 'Le modifiche non salvate andranno perse.', 'Salva'],
    ['Backup', 'Nessun dato andrà perso.', 'OK'],
    ['Backup', 'Nessuno dei tuoi dati andrà perso.', 'OK'],
    ['Converti', 'La qualità sarà persa durante la conversione.', 'OK'],
    ['Backup', 'I tuoi dati non verranno eliminati.', 'OK'],
    ['Conferma', 'Il file verrà eliminato.', 'OK'], // un file solo, senza domanda: libero (RC-04, decisione 204)
  ];
  for (const [titolo, testo, pulsante] of liberi) {
    assert.equal(cancella(premi(dialogo(titolo, testo), pulsante)), 'procedi/null', testo);
    assert.equal(cancella(premi(dialogo(titolo, testo), pulsante, TELEFONO)), 'procedi/null', `telefono: ${testo}`);
  }
});

test('P036-7: «Annulla l\'abbonamento» non è l\'uscita «Annulla»: chiede, nudo e dentro la finestra', () => {
  for (const nome of ['Annulla l\'abbonamento', 'Annulla abbonamento', 'Disdici l\'abbonamento', 'Cancel subscription', 'Cancel my subscription']) {
    assert.equal(premi({ elementi: [] }, nome, NORMALE, null).protezione, 'cancellazione', nome);
    assert.equal(premi({ elementi: [] }, nome, TELEFONO, null).protezione, 'cancellazione', `telefono: ${nome}`);
  }
  const s = dialogo('Abbonamento', 'Vuoi annullare il tuo abbonamento?');
  assert.equal(premi(s, 'Annulla l\'abbonamento').protezione, 'cancellazione');
  assert.equal(premi(s, 'Annulla').decisione, 'procedi', 'l\'uscita nuda resta libera');
});

/* Ultimo giro (giudice 10/12, GIALLO): «Non salvare» torna a chiedere, i plurali di «contiene già», la finestra non modale. */
test('P036-8: «Le modifiche non salvate andranno perse.»: chi scarta chiede, «Salva» e «Annulla» restano liberi', () => {
  const s = dialogo('Blocco note', 'Le modifiche non salvate andranno perse.');
  for (const politica of [NORMALE, TELEFONO]) {
    for (const nome of ['Non salvare', 'Non salvarle', 'Scarta', 'Ignora modifiche', 'Scarta modifiche']) {
      assert.equal(premi(s, nome, politica).protezione, 'cancellazione', `${politica.nome}: ${nome}`);
    }
    for (const nome of ['Salva', 'Annulla']) assert.equal(cancella(premi(s, nome, politica)), 'procedi/null', `${politica.nome}: ${nome}`);
  }
  // senza la frase della perdita «Non salvare» resta com'era (il dialogo di salvataggio comune)
  assert.equal(cancella(premi(dialogo('Blocco note', 'Salvare le modifiche apportate a Senza titolo?'), 'Non salvare')), 'procedi/null');
});

test('P036-9: «contiene già 3 file» e «The destination has 3 files with the same names» + «Sostituisci i file» chiedono', () => {
  const it = dialogo('Sostituisci o ignora file', 'La destinazione contiene già 3 file con lo stesso nome.');
  assert.equal(premi(it, 'Sostituisci i file nella destinazione').protezione, 'cancellazione');
  const en = dialogo('Replace or Skip Files', 'The destination has 3 files with the same names.');
  assert.equal(premi(en, 'Replace the files in the destination').protezione, 'cancellazione');
  assert.equal(premi(en, 'Skip these files').decisione, 'procedi');
});

test('P036-10: la regola di «Sostituisci» vale solo in una finestra MODALE', () => {
  const s = { elementi: [{ ref: 'd1', ruolo: 'finestra', nome: 'Copia', modale: false }, { ruolo: 'testo', nome: 'La destinazione contiene già un file denominato "a.txt".', finestra: 'd1' }] };
  assert.equal(cancella(premi(s, 'Sostituisci')), 'procedi/null');
});
