import assert from 'node:assert/strict';
import test from 'node:test';
import { PACCHETTO_PER_FILO, scaldaSdkDopoLAvvio } from '../src/preriscaldo-sdk.mjs';
import { ID_NATIVI_SDK, fornitore } from '../src/provider-registry.mjs';

const finti = (visti, rotto = null) => ({
  comuni: [async () => { visti.push('ai'); }],
  pacchetti: Object.fromEntries(Object.keys(PACCHETTO_PER_FILO).map((filo) => [filo, async () => {
    if (filo === rotto) throw new Error('package missing');
    visti.push(filo);
  }])),
});

test('SDK-1 every wire served by a provider SDK has its package here, and no other', () => {
  assert.deepEqual(Object.keys(PACCHETTO_PER_FILO).sort(), [...new Set(ID_NATIVI_SDK.map((id) => fornitore(id).wire))].sort());
});

test('SDK-2 only the packages of the providers in use are loaded, and nothing without one', async () => {
  const visti = [];
  assert.equal(await scaldaSdkDopoLAvvio({ configurato: () => false, attesaMs: 0, ...finti(visti) }), 0);
  assert.deepEqual(visti, []);
  assert.equal(await scaldaSdkDopoLAvvio({ configurato: (id) => id === 'anthropic', attesaMs: 0, ...finti(visti) }), 2);
  assert.deepEqual(visti, ['ai', 'anthropic-messages']);
});

test('SDK-3 the ChatGPT plan and the OpenAI key share one package, loaded once', async () => {
  const visti = [];
  await scaldaSdkDopoLAvvio({ configurato: (id) => id === 'openai' || id === 'chatgpt', attesaMs: 0, ...finti(visti) });
  assert.deepEqual(visti, ['ai', 'openai-responses']);
});

test('SDK-4 a package that does not load stops neither the others nor TALOS', async () => {
  const visti = [];
  assert.equal(await scaldaSdkDopoLAvvio({ configurato: () => true, attesaMs: 0, ...finti(visti, 'openai-responses') }), 3);
  assert.deepEqual(visti.sort(), ['ai', 'anthropic-messages', 'gemini']);
});

test('SDK-5 nothing is loaded before the wait is over, and the real packages load', async () => {
  const visti = [];
  const corsa = scaldaSdkDopoLAvvio({ configurato: () => true, attesaMs: 40, ...finti(visti) });
  assert.deepEqual(visti, []);
  await corsa;
  assert.equal(visti.length, 4);
  assert.equal(await scaldaSdkDopoLAvvio({ configurato: () => true, attesaMs: 0 }), 5);
});
