// Cura 029 (VERIFICA-4 §2): titolo e descrizione scritti dal MODELLO (strumento report_problem) non partono finche la persona
// non li rilegge: la riga IT/EN lo dice, «Apri» e «Copia» restano spenti finche la persona non cambia il testo o spunta «L ho riletta».
// La bozza del modello passa lo STESSO blocco duro della descrizione scritta a mano.
import test from 'node:test';
import assert from 'node:assert/strict';
import { impostaLingua } from '../../src/components/lingua.js';
import { documento, clic } from './aiuto-dom-blocchi.mjs';
import { creaSegnalaProblema } from '../../src/components/segnala-problema.js';
import { preparaPerLaFinestra } from '../../../src/segnalazione-prepara.mjs';

const CHIAVE = 'Pizza-Margherita-2026';
const pausa = () => new Promise((r) => setTimeout(r, 0));

function finestra() {
  const doc = documento();
  const aperti = []; const copiati = []; const risposte = [];
  const f = creaSegnalaProblema({
    leggiDiagnostica: async () => ({ versione: '0.2.8' }),
    apriIndirizzo: (u) => aperti.push(u),
    copia: async (x) => { copiati.push(x); },
    salvaFile: () => {},
    preparaSulServer: async (ingresso) => { const r = preparaPerLaFinestra(ingresso, { segretiNoti: [CHIAVE], leggiSessione: () => null }); risposte.push(r); return r; },
    document: doc,
  });
  const q = (sel) => doc.body.querySelector(sel);
  return { f, q, aperti, copiati, risposte };
}
const BOZZA = { kind: 'bug', title: 'La chat si blocca', description: 'Quando allego un file la chat non risponde piu.' };

test('SEGN-C029-F1 bozza del modello: riga IT/EN sopra la descrizione, invio spento finche non e riletta (spunta)', async () => {
  for (const [lingua, frase] of [['it', 'Bozza scritta dal modello'], ['en', 'Draft written by the model']]) {
    impostaLingua(lingua);
    const w = finestra();
    await w.f.apri({ bozza: BOZZA });
    await pausa(); await pausa();
    const riga = w.q('[data-segnala-bozza-modello]');
    assert.ok(riga && !riga.hidden, 'la riga si vede');
    assert.ok(riga.textContent.startsWith(frase), riga.textContent);
    assert.equal(w.q('[data-segnala-apri]').disabled, true, 'Apri spento');
    assert.equal(w.q('[data-segnala-copia]').disabled, true, 'Copia spento');
    clic(w.q('[data-segnala-apri]')); clic(w.q('[data-segnala-copia]'));
    await pausa();
    assert.deepEqual(w.aperti, []); assert.deepEqual(w.copiati, []);
    const spunta = w.q('[data-segnala-riletta]');
    spunta.checked = true; spunta.dispatchEvent(new Event('change'));
    await pausa();
    assert.equal(riga.hidden, true, 'dopo la spunta la riga sparisce');
    assert.equal(w.q('[data-segnala-apri]').disabled, false, 'Apri acceso');
    clic(w.q('[data-segnala-apri]'));
    await pausa();
    assert.equal(w.aperti.length, 1, 'ora si apre');
  }
});

test('SEGN-C029-F2 bozza del modello: modificare il testo vale come rilettura; senza bozza la riga non c e', async () => {
  impostaLingua('it');
  const w = finestra();
  await w.f.apri({ bozza: BOZZA });
  await pausa();
  const d = w.q('[data-segnala-descrizione]');
  d.value = `${d.value} Succede sempre.`; d.dispatchEvent(new Event('input'));
  await pausa();
  assert.equal(w.q('[data-segnala-bozza-modello]').hidden, true);
  assert.equal(w.q('[data-segnala-apri]').disabled, false);
  const v = finestra();
  await v.f.apri({});
  await pausa();
  assert.equal(v.q('[data-segnala-bozza-modello]').hidden, true, 'dal menu nessuna riga');
});

test('SEGN-C029-F3 la bozza del modello passa lo stesso blocco duro della descrizione', async () => {
  impostaLingua('it');
  const w = finestra();
  await w.f.apri({ bozza: { ...BOZZA, description: `la chiave e ${CHIAVE}` } });
  await pausa(); await pausa();
  assert.equal(w.risposte.at(-1).stato, 'bloccata');
  const spunta = w.q('[data-segnala-riletta]');
  spunta.checked = true; spunta.dispatchEvent(new Event('change'));
  clic(w.q('[data-segnala-apri]')); clic(w.q('[data-segnala-copia]'));
  await pausa();
  assert.deepEqual(w.aperti, []); assert.deepEqual(w.copiati, []);
});
