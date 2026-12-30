import { strict as assert } from 'node:assert';
import test from 'node:test';
import { iscriviConRigiocata } from '../src/iscrizione-sessione.mjs';

for (const revisione of [0, 17, undefined]) {
  test(`Coda alla riapertura, revisione ${revisione ?? 'assente'} come nella diretta`, () => {
    const voci = [{ id: 'm1', testo: 'Primo' }, { id: 'm2', testo: 'Secondo' }];
    const eventi = [];
    const sessionRegistry = {
      iscriviti() { return () => {}; },
      statoCoda(id) {
        assert.equal(id, 'origine');
        return { ok: true, voci, inPausa: true, revisione };
      },
    };
    const chiudi = iscriviConRigiocata({ sessionRegistry, sessionId: 'origine', manda: e => eventi.push(e) });
    chiudi();
    assert.deepEqual(eventi.map(e => e.name), ['talos.fine-rigiocata', 'talos.coda']);
    const prima = { voci, inPausa: true };
    if (revisione !== undefined) prima.revisione = revisione;
    assert.deepEqual(eventi[1].value, prima);
  });
}

test('Coda alla riapertura: la carta che trattiene un messaggio pronto si dice come nella diretta', () => {
  const eventi = [];
  const voci = [{ id: 'm1', testo: 'Primo' }];
  const sessionRegistry = { iscriviti: () => () => {}, statoCoda: () => ({ ok: true, voci, inPausa: false, aspettaLaCarta: 'computer', revisione: 3 }) };
  iscriviConRigiocata({ sessionRegistry, sessionId: 'origine', manda: e => eventi.push(e) })();
  assert.deepEqual(eventi.at(-1).value, { voci, inPausa: false, aspettaLaCarta: 'computer', revisione: 3 });
});
