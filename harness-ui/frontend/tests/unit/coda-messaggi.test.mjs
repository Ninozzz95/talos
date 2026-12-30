import assert from 'node:assert/strict';
import test from 'node:test';

import { descriviVoceDiCoda, normalizzaStatoCoda } from '../../src/components/coda-messaggi.js';
import { testataAttesa } from '../../src/components/messaggi-in-attesa.js';

/* ───────────── ⭐⭐ 14/09 — le parole della coda (vedi le fonti nel modulo); dal 24/12/2026 (riga 316) una bolla per voce e una testata sola ───────────── */

test('CODA — a giro vivo: la testata dice quanti e quando, la bolla il messaggio com’è, senza virgolette', () => {
  assert.equal(descriviVoceDiCoda({ id: 'a', testo: 'poi aggiorna il README', immagini: 0 }).testo, 'poi aggiorna il README');
  assert.deepEqual(testataAttesa(1, false), { titolo: 'In attesa', nota: 'TALOS lo legge appena finisce il passo in corso' });
  assert.deepEqual(testataAttesa(3, false), { titolo: '3 in attesa', nota: 'TALOS li legge appena finisce il passo in corso' });
});

test('CODA — dopo uno stop: in pausa, e non promette più una partenza che non avverrà', () => {
  assert.deepEqual(testataAttesa(1, true), { titolo: 'In pausa dallo stop', nota: 'Parte solo se lo invii tu' });
  assert.deepEqual(testataAttesa(2, true), { titolo: 'In pausa dallo stop', nota: 'Partono solo se li invii tu' });
  assert.doesNotMatch(Object.values(testataAttesa(2, true)).join(' '), /legge appena|passo in corso/, '⛔ la frase del giro vivo non sopravvive a uno stop');
});

test('CODA AL CONTRARIO — niente in coda, niente testata; una pausa senza voci non è una pausa', () => {
  assert.equal(testataAttesa(0, false), null);
  assert.equal(testataAttesa(0, true), null);
  assert.deepEqual(normalizzaStatoCoda({ voci: [], inPausa: true }), { voci: [], inPausa: false });
  assert.deepEqual(normalizzaStatoCoda({ voci: [{ id: 'x', testo: '   ' }, 7, null], inPausa: true }), { voci: [], inPausa: false }, 'voci senza testo non contano');
});

test('CODA — un testo lunghissimo resta INTERO nella sua bolla: niente tagli, niente puntini', () => {
  const lungo = 'Controlla ogni file della cartella dei test uno per uno fino in fondo e poi scrivi il resoconto '.repeat(3).trim();
  assert.equal(descriviVoceDiCoda({ id: 'a', testo: lungo }).testo, lungo);
});

test('RIPRESA-CODA-ORIGINE — risultato agente distinto da input persona',()=>{
 const c=normalizzaStatoCoda({voci:[{id:'q',testo:'risultato',origine:'delega',childId:'f'}]});
 assert.equal(c.voci[0].origine,'delega');assert.equal(c.voci[0].childId,'f');assert.match(descriviVoceDiCoda(c.voci[0]).testo,/Risultato di un agente/);
});

test('RIPRESA-CODA-RISULTATO — schema valido, sorgente e testo ostile restano dati',async()=>{
 const m=await import('../../src/components/coda-messaggi.js');assert.equal(typeof m.descriviRisultatoDelega,'function');
 const testo='Avviso\n'+JSON.stringify({schema:'talos.subagent-result.v1',childId:'a',stato:'concluso',compito:'Test',risultatoNonFidato:'<script>mai()</script>'});
 assert.deepEqual(m.descriviRisultatoDelega(testo,'a'),{titolo:'Test',testo:'<script>mai()</script>',errore:false});
 assert.equal(m.descriviRisultatoDelega(testo,'b'),null);assert.equal(m.descriviRisultatoDelega('rotto','a'),null);
});

/* ⛔ TACCUINO (09/10/2026, bugfixer): la figlia fermata consegna la frase del kernel, in inglese; la nota «sotto-agente non
   concluso» la mostrava così anche in italiano (misurato sulla 4176). Si scrive dal dizionario, col punto tradotto. */
test('TACCUINO-FERMATA — la fermata di una figlia si legge nella lingua dell’interfaccia, il resto passa com’è', async () => {
  const { impostaLingua } = await import('../../src/components/lingua.js');
  const m = await import('../../src/components/coda-messaggi.js');
  const contratto = (risultatoNonFidato) => 'Avviso\n' + JSON.stringify({ schema: 'talos.subagent-result.v1', childId: 'f', stato: 'non concluso', compito: 'Crea il file', risultatoNonFidato });
  try {
    impostaLingua('it');
    assert.equal(m.descriviRisultatoDelega(contratto('⛔ stopped on request: while the model was answering, at round 1.'), 'f').testo,
      '⛔ Fermata su richiesta: mentre il modello stava rispondendo, al giro 1.');
    assert.equal(m.fermataNellaLingua('⛔ stopped on request.'), '⛔ Fermata su richiesta.');
    assert.equal(m.fermataNellaLingua('⛔ stopped on request: a point nobody declared.\nseconda riga'), '⛔ Fermata su richiesta: a point nobody declared.\nseconda riga',
      'un punto che il dizionario non conosce passa com’è, la riga dopo resta');
    impostaLingua('en');
    assert.equal(m.fermataNellaLingua('⛔ stopped on request: while the model was answering, at round 3.'), '⛔ Stopped on request: while the model was answering, at round 3.');
    impostaLingua('it');
    assert.equal(m.fermataNellaLingua('Il file non esiste.'), 'Il file non esiste.', 'un altro errore non si tocca');
    const concluso = 'Avviso\n' + JSON.stringify({ schema: 'talos.subagent-result.v1', childId: 'f', stato: 'concluso', compito: 'X', risultatoNonFidato: '⛔ stopped on request.' });
    assert.equal(m.descriviRisultatoDelega(concluso, 'f').testo, '⛔ stopped on request.', 'un risultato CONCLUSO è testo del modello: non si riscrive');
  } finally { impostaLingua('it'); }
});

// C3 tappa 4 (09/10/2026): la frase di PAUSA del kernel («⏸ paused on request: before round 3.») nella lingua dell'interfaccia,
// col punto tradotto dalla stessa tabella; al contrario, una frase di fermata resta di fermata e un testo qualunque non si tocca.
test('C3-PAUSA-NELLA-LINGUA — the kernel pause sentence is written in the interface language', async () => {
  const { impostaLingua } = await import('../../src/components/lingua.js');
  const m = await import('../../src/components/coda-messaggi.js');
  try {
    impostaLingua('en');
    assert.equal(m.fermataNellaLingua('⏸ paused on request: before round 3.'), '⏸ Paused on request: before round 3.');
    impostaLingua('it');
    const it = m.fermataNellaLingua('⏸ paused on request: before round 3.');
    assert.match(it, /^⏸ In pausa su richiesta: /u);
    assert.doesNotMatch(it, /paused|before round/u, 'no English left on screen');
    assert.equal(m.fermataNellaLingua('⏸ paused on request.'), '⏸ In pausa su richiesta.');
    assert.match(m.fermataNellaLingua('⛔ stopped on request.'), /^⛔ Fermata su richiesta\.$/u, 'a stop stays a stop');
    assert.equal(m.fermataNellaLingua('Ho messo in pausa il lavoro.'), 'Ho messo in pausa il lavoro.', 'free text is untouched');
  } finally { impostaLingua('it'); }
});
