/*
 * C09 (owner 10/10/2026, «Come Hermes, completo») — la bolla della persona dopo una ricarica: quella conservata se c'è, altrimenti
 *   ricostruita dal testo per il modello delle sessioni salvate prima (intestazioni IT ed EN che l'interfaccia ha scritto).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { TESTI } from '../../src/i18n/testi/index.js';
import { allegatiPerBolla, bollaDaConsegna, bollaDaInviare, bollaPerLaRigiocata } from '../../src/components/bolla-della-persona.js';

const LINGUE = {
  intestazioni: [TESTI.en['app.attachments.promptHeader'], TESTI.it['app.attachments.promptHeader']],
  prefissiFile: [TESTI.en['app.attachments.promptFileLine'], TESTI.it['app.attachments.promptFileLine']].map((t) => t.replace('{percorso}', '')),
};
const VECCHIA_IT = 'guarda questo\n\nAllegati di questo messaggio:\n- nota.txt (C:\\p\\allegati\\nota.txt)\n- file allegato: C:\\p\\src\\app.js\n\n--- nota.txt (C:\\p\\allegati\\nota.txt) ---\nRIGA-DEL-FILE';
const NUOVA_EN = 'look at this\n\nAttachments of this message:\n- attached file: C:\\p\\README.md';

test('BOLLA-FE-01 an old session (Italian header) loses the model block and gets its chips back', () => {
  assert.deepEqual(bollaDaConsegna(VECCHIA_IT, LINGUE), { testo: 'guarda questo', allegati: [
    { tipo: 'file', nome: 'nota.txt', percorso: 'C:\\p\\allegati\\nota.txt' },
    { tipo: 'file', nome: 'app.js', percorso: 'C:\\p\\src\\app.js' },
  ] });
  assert.deepEqual(bollaDaConsegna(NUOVA_EN, LINGUE), { testo: 'look at this', allegati: [{ tipo: 'file', nome: 'README.md', percorso: 'C:\\p\\README.md' }] });
});

test('BOLLA-FE-02 AL CONTRARIO: plain text, a header without «- » lines, or the header word inside a sentence stay whole (null)', () => {
  for (const testo of ['ciao', '', 'parlo di Allegati di questo messaggio: niente', 'nota: Allegati di questo messaggio:\n- una mia lista\n- seconda voce','x\n\nAllegati di questo messaggio:\nniente', `x\n\n${TESTI.en['app.attachments.promptHeader']}`]) {
    assert.equal(bollaDaConsegna(testo, LINGUE), null, JSON.stringify(testo));
  }
  assert.equal(bollaDaConsegna(VECCHIA_IT, { intestazioni: [], prefissiFile: [] }), null, 'no known header, nothing to strip');
});

test('BOLLA-FE-02b (review N2) the FIRST header is the real one: an attached file that contains the same header comes after it', () => {
  const fileCheLoContiene = 'riassumi\n\nAttachments of this message:\n- vecchia-chat.md (C:\\p\\vecchia-chat.md)\n\n--- vecchia-chat.md (C:\\p\\vecchia-chat.md) ---\nciao\n\nAttachments of this message:\n- dentro-il-file.txt (C:\\x\\dentro.txt)';
  assert.deepEqual(bollaDaConsegna(fileCheLoContiene, LINGUE), { testo: 'riassumi', allegati: [{ tipo: 'file', nome: 'vecchia-chat.md', percorso: 'C:\\p\\vecchia-chat.md' }] });
});

test('BOLLA-FE-03 the kept display copy wins over the model text, and the turn images join the chips', () => {
  const bolla = { testo: 'la mia frase', allegati: [{ tipo: 'testo', nome: 'a.txt', percorso: 'C:\\a.txt' }] };
  const immagine = { tipo: 'immagine', id: 'img1', url: '/x' };
  assert.deepEqual(bollaPerLaRigiocata({ bolla, consegna: VECCHIA_IT, immagini: [immagine], lingue: LINGUE }), { testo: 'la mia frase', allegati: [...bolla.allegati, immagine] });
  assert.equal(bollaPerLaRigiocata({ consegna: 'solo testo', lingue: LINGUE }), null, 'no copy and nothing to strip: the text as it is');
  assert.equal(bollaPerLaRigiocata({ consegna: VECCHIA_IT, lingue: LINGUE }).testo, 'guarda questo');
});

test('BOLLA-FE-04 what is sent: only when the person sees something else; images and file bytes never travel in it', () => {
  const allegati = [{ tipo: 'testo', nome: 'a.txt', assoluto: 'C:\\a.txt', contenuto: 'BYTE', caratteri: 4 }, { tipo: 'immagine', id: 'i', url: '/i' }];
  assert.deepEqual(bollaDaInviare('ciao', 'ciao\n\nAttachments…', allegati), { testo: 'ciao', allegati: [{ tipo: 'testo', nome: 'a.txt', percorso: 'C:\\a.txt', caratteri: 4 }] });
  assert.equal(bollaDaInviare(null, 'ciao', allegati), null);
  assert.equal(bollaDaInviare('ciao', 'ciao', allegati), null, 'same text: nothing to keep');
  assert.deepEqual(allegatiPerBolla([{ tipo: 'immagine' }, null, { tipo: 'file' }]), [], 'nothing to name, nothing to show');
});

test('BOLLA-FE-05 the waiting row shows the person\'s sentence, never the files pasted for the model; a plain message as before', async () => {
  const { descriviVoceDiCoda, normalizzaStatoCoda } = await import('../../src/components/coda-messaggi.js');
  const [conBolla, senza] = normalizzaStatoCoda({ voci: [
    { id: 'a', testo: VECCHIA_IT, immagini: 0, bolla: { testo: 'guarda questo', allegati: [{ tipo: 'testo', nome: 'nota.txt', percorso: 'C:\\p\\nota.txt' }] } },
    { id: 'b', testo: 'solo testo', immagini: 0 },
  ] }).voci.map((voce) => descriviVoceDiCoda(voce));
  assert.equal(conBolla.testo, 'guarda questo');
  assert.deepEqual(conBolla.allegati, ['nota.txt'], 'the attachment stays visible by name');
  assert.equal(senza.testo, 'solo testo');
});

/*
 * FE-065 (owner 02/11/2026, «refactor bolla allegati e immagini»): con un solo FILE e nessun testo la bolla restava, vuota
 *   (una striscia color sabbia sul 4174, chat ciao-3): si nascondeva solo per le immagini. Regola unica per tutti gli allegati.
 */
test('FE-065: solo allegati, nessuna bolla; la frase «descrivi l’immagine» vale solo con un’immagine', async () => {
  const { bollaSoloAllegati } = await import('../../src/components/bolla-della-persona.js');
  const frasi = new Set([TESTI.it['app.attachments.promptDescribeImage'], TESTI.en['app.attachments.promptDescribeImage']]);
  const file = { tipo: 'file', nome: 'nota-di-prova.txt' };
  const immagine = { tipo: 'immagine', nome: 'punto.png', url: '/x.png' };
  assert.equal(bollaSoloAllegati('', [file], frasi), true, 'un solo file: niente bolla vuota');
  assert.equal(bollaSoloAllegati('   ', [file, file], frasi), true);
  assert.equal(bollaSoloAllegati('', [immagine], frasi), true);
  assert.equal(bollaSoloAllegati(TESTI.it['app.attachments.promptDescribeImage'], [immagine], frasi), true);
  assert.equal(bollaSoloAllegati(TESTI.it['app.attachments.promptDescribeImage'], [file], frasi), false, 'senza immagine la frase è testo vero');
  assert.equal(bollaSoloAllegati('Riassumi questa nota', [file], frasi), false);
  assert.equal(bollaSoloAllegati('', [], frasi), false, 'senza allegati la bolla resta quella di sempre');
  assert.equal(bollaSoloAllegati('', null), false);
});

test('FE-065: la bolla porta il peso misurato del file, per la riga «tipo · peso · token» della scheda', () => {
  const [uno] = allegatiPerBolla([{ tipo: 'file', nome: 'relazione.pdf', byte: 1_258_291 }]);
  assert.equal(uno.byte, 1_258_291);
  const [senza] = allegatiPerBolla([{ tipo: 'file', nome: 'a.txt', byte: -3 }, { tipo: 'file', nome: 'b.txt', byte: 1.5 }, { tipo: 'file', nome: 'c.txt', byte: '9' }].slice(0, 1));
  assert.equal('byte' in senza, false, 'un peso non valido non viaggia');
  assert.equal('byte' in allegatiPerBolla([{ tipo: 'file', nome: 'c.txt', byte: '9' }])[0], false, 'nemmeno come testo');
});

test('BOLLA-ALLEGATO-ID (decisioni 43 e 47): il riferimento opaco viaggia nella bolla: da lì nasce il legame con la chat', () => {
  const id = 'a'.repeat(24);
  assert.deepEqual(allegatiPerBolla([{ tipo: 'file', nome: 'x', percorso: `attachments/${id}/x`, allegatoId: id }])[0].allegatoId, id);
  assert.equal(allegatiPerBolla([{ tipo: 'file', nome: 'x', percorso: 'allegati/x' }])[0].allegatoId, undefined);
});
