import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { azioniDiReplay, completaAzioni, pesoAzioniRinviate } from '../../src/components/azioni-di-replay.js';

function banco() {
  const presenti = [];
  let costruzioni = 0;
  const colonna = { querySelectorAll: () => presenti.filter(n => n.dataset.azioniRinviate !== undefined) };
  const documento = { createElement: () => ({
    dataset: {},
    replaceWith(altro) { presenti[presenti.indexOf(this)] = altro; },
  }) };
  const messaggio = { ownerDocument: documento, closest: () => colonna };
  const aggiungi = (tipo, peso = 9) => {
    const nodo = azioniDiReplay(messaggio, tipo, () => {
      costruzioni++;
      return { dataset: {}, tipo, querySelectorAll: () => ({ length: peso }) };
    });
    presenti.push(nodo);
    return nodo;
  };
  return { messaggio, aggiungi, colonna, presenti, quante: () => costruzioni };
}

test('P2-AZIONI-01 · misura una sola barra per forma. Il segnaposto ha il peso finale e nessuna azione', () => {
  const b = banco();
  for (let i = 0; i < 500; i++) b.aggiungi('richiesta');
  assert.equal(b.quante(), 1);
  assert.equal(pesoAzioniRinviate(b.colonna), 499 * 9);
  const fuori = b.presenti.splice(0, 490);
  completaAzioni(b.colonna);
  completaAzioni(b.colonna);
  assert.equal(b.quante(), 11);
  assert.equal(pesoAzioniRinviate(b.colonna), 0);
  assert.ok(b.presenti.every(n => n.tipo === 'richiesta'));
  b.presenti.unshift(fuori.at(-1));
  completaAzioni(b.colonna);
  assert.equal(b.presenti[0].tipo, 'richiesta');
  assert.equal(b.quante(), 12);
});

test('P2-AZIONI-02 · forme diverse, slot sostituito e messaggi dal vivo', () => {
  const b = banco();
  b.aggiungi('risposta', 6); b.aggiungi('risposta', 6);
  b.aggiungi('con-voce', 9); b.aggiungi('con-voce', 9);
  assert.equal(b.quante(), 2);
  assert.equal(pesoAzioniRinviate(b.colonna), 15);
  b.presenti.splice(1, 1);
  b.messaggio.closest = () => null;
  assert.equal(b.aggiungi('risposta', 6).tipo, 'risposta');
  completaAzioni(b.colonna);
  assert.equal(b.quante(), 4);
  assert.deepEqual(b.presenti.map(n => n.tipo), ['risposta','con-voce','con-voce','risposta']);
});

test('P2-AZIONI-03 · entrambe le barre sono pronte anche allo scoprimento anticipato e al rimontaggio', () => {
  const app = readFileSync(new URL('../../src/legacy/app.js', import.meta.url), 'utf8');
  assert.equal(app.match(/azioniDiReplay\(messaggio,/g)?.length, 2);
  const custode = app.match(/^  function mantieniFondoDuranteRipristino\([^]*?^  }/m)[0];
  assert.equal(custode.match(/completaAzioni\(conversation\);\s*conversation.classList.remove\('is-restoring'\)/g)?.length, 2);
  assert.match(app, /function aggiornaSegmentiRinviati\(radice\) \{\s*completaAzioni\(radice\)/);
  assert.match(app, /function pesoTurnoReplay\(turno\) \{[^}]*pesoAzioniRinviate\(turno\)/);
});
