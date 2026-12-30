import assert from 'node:assert/strict';
import test from 'node:test';
import {
  durateRagionamentoDaEventi, metricheDaEventi, ordinaPerSequenza,
  processiDaEventi, ragionamentiInCorsoDaEventi, usageSessioneDaEventi,
} from '../src/session-registry.mjs';

const fine = Object.freeze({ type: 'RunFinished', _sequenza: 3 });
const stop = Object.freeze({ type: 'RunError', code: 'fermato', _sequenza: 1 });
const esito = (eventi) => metricheDaEventi(eventi).chiusura.motivo;

test('P7-SEQUENZE · una lettura per numero e per aggiornamento se gli eventi sono già in ordine', () => {
  let letture = 0;
  const numeri = [Number.MIN_SAFE_INTEGER, -1, 0, 7, Number.MAX_SAFE_INTEGER];
  const eventi = Object.freeze(numeri.map((n) => Object.freeze({
    type: 'TextMessageContent',
    get _sequenza() { letture += 1; return n; },
  })));
  assert.equal(usageSessioneDaEventi(eventi), null);
  assert.equal(usageSessioneDaEventi(eventi), null);
  assert.equal(letture, 2 * eventi.length);
});

test('P7-SEQUENZE · l’ordinatore pubblico restituisce ancora una copia, anche a vuoto', () => {
  for (const eventi of [[], [stop, fine]]) {
    const copia = ordinaPerSequenza(Object.freeze(eventi));
    assert.notEqual(copia, eventi);
    assert.deepEqual(copia, eventi);
  }
  assert.equal(usageSessioneDaEventi([]), null);
  assert.equal(usageSessioneDaEventi(null), null);
});

test('P7-SEQUENZE · un doppio tardivo resta dopo il giro precedente', () => {
  const avvio = { type: 'RunStarted', _sequenza: 1 };
  assert.equal(esito(Object.freeze([avvio, fine, stop])), 'fermata');
});

test('P7-SEQUENZE · un numero non valido anche dopo un’inversione conserva l’ordine fisico', () => {
  assert.equal(esito([fine, stop]), 'fine-lavoro');
  for (const coda of [{}, undefined, null, ...['2', 2.5, NaN, Number.MAX_SAFE_INTEGER + 1].map((_sequenza) => ({ _sequenza }))]) {
    assert.equal(esito([fine, stop, coda]), 'fermata');
  }
});

test('P7-SEQUENZE · gli indici assenti non sono eventi espliciti senza numero', () => {
  const sparso = [stop, , fine];
  assert.throws(() => usageSessioneDaEventi(sparso), TypeError);
  assert.equal(usageSessioneDaEventi([stop, undefined, fine]), null);
  assert.equal(esito([fine, , stop, {}]), 'fermata');
});

test('P7-SEQUENZE · lo stesso array può essere rinumerato senza cambiare lunghezza', () => {
  const eventi = [{ ...stop }, fine];
  assert.equal(esito(eventi), 'fine-lavoro');
  eventi[0]._sequenza = 4;
  assert.equal(esito(eventi), 'fermata');
  assert.equal(eventi[1], fine);
});

test('P7-SEQUENZE · processi, durate, ragionamenti, metriche e consumo concordano dopo un riordino', () => {
  const eventi = Object.freeze([
    { type: 'RunStarted' },
    { type: 'ReasoningMessageStart', messageId: 'p' },
    { type: 'ToolCallStart', toolCallId: 'c', toolCallName: 'shell' },
    { type: 'ToolCallArgs', toolCallId: 'c', delta: '{"comando":' },
    { type: 'ToolCallArgs', toolCallId: 'c', delta: '"eco"}' },
    { type: 'ToolCallEnd', toolCallId: 'c' },
    { type: 'StateDelta', delta: [{ path: '/usage', value: { prompt_tokens: 4 } }] },
    { type: 'StateDelta', delta: [{ path: '/usage', value: { prompt_tokens: 8 } }] },
    { type: 'ReasoningMessageStart', messageId: 'q' },
  ].map((e, i) => Object.freeze({ ...e, _sequenza: i + 1 })));
  const tempi = { istanti: new Map(eventi.map((e, i) => [e._sequenza, i * 10])), adesso: 100 };
  const invertiti = Object.freeze([...eventi].reverse());
  for (const leggi of [processiDaEventi, durateRagionamentoDaEventi, ragionamentiInCorsoDaEventi, metricheDaEventi, usageSessioneDaEventi]) {
    assert.deepEqual(leggi(invertiti, tempi), leggi(eventi, tempi), leggi.name);
  }
});

test('P7-SEQUENZE · un consumo arrivato prima del proprio avvio resta nel secondo turno', () => {
  const consumo = (_sequenza, prompt_tokens) => ({
    type: 'StateDelta', _sequenza, delta: [{ path: '/usage', value: { prompt_tokens } }],
  });
  const uso = usageSessioneDaEventi([
    { type: 'RunStarted', _sequenza: 1 }, consumo(2, 4),
    consumo(4, 8), { type: 'RunStarted', _sequenza: 3 },
  ]);
  assert.equal(uso.esecuzioni, 2);
  assert.equal(uso.prompt_tokens, 12);
  assert.equal(uso.ultimaEsecuzione.prompt_tokens, 8);
});
