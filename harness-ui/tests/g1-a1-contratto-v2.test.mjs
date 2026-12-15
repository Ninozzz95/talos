/*
 * ⭐ G1 A1-nucleo (13/12/2026) — il contratto della delega v2. La v1 di una sessione vecchia si legge IDENTICA; una v2 malformata
 *   chiude (fail closed), come la v1 che rifiuta le chiavi in più. Prova 7 del progetto G1 §5.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { modalitaDelega, delegaLimitata, consenteAttrezzoDelega, leggiContrattoDelega, creaContrattoDelega, SFORZI_DELEGA } from '../src/delegation-contract.mjs';

/* La v1 vera, copiata dalle prove esistenti (subagent-orchestrator.test.mjs:323, delegation-readonly.test.mjs:16, aiuto-talos.test.mjs:312) */
const V1_MODIFICA = { schema: 'talos.delegation.v1', modalita: 'modifica' };
const V1_LETTURA = { schema: 'talos.delegation.v1', modalita: 'lettura' };

test('G1-7a — a v1 contract of an old session is read exactly as before', () => {
  assert.equal(modalitaDelega({ consegna: 'x', contrattoDelega: V1_MODIFICA }), 'modifica');
  assert.equal(modalitaDelega({ consegna: 'x', contrattoDelega: V1_LETTURA }), 'lettura');
  assert.equal(delegaLimitata({ contrattoDelega: V1_LETTURA }), true);
  assert.equal(consenteAttrezzoDelega({ contrattoDelega: V1_LETTURA }, 'scrivi'), false);
  assert.equal(consenteAttrezzoDelega({ contrattoDelega: V1_LETTURA }, 'leggi'), true);
  assert.deepEqual(leggiContrattoDelega({ contrattoDelega: V1_MODIFICA }), { schema: 'talos.delegation.v1', modalita: 'modifica' });
  assert.equal(leggiContrattoDelega({ consegna: 'senza contratto' }), null, 'no contract: not a delegation');
  /* la v1 resta chiusa sulle chiavi in più, come prima */
  assert.equal(modalitaDelega({ contrattoDelega: { ...V1_LETTURA, agente: 'talos' } }), 'invalida');
  /* scrivere senza campi v2 dà la v1 byte per byte: le sessioni nuove senza agente restano leggibili da un TALOS di prima */
  assert.deepEqual(creaContrattoDelega({ modalita: 'modifica' }), V1_MODIFICA);
  assert.equal(JSON.stringify(creaContrattoDelega({ modalita: 'lettura' })), JSON.stringify(V1_LETTURA));
});

test('G1-7b — a well-formed v2 contract carries agent, group, context, result shape and effort', () => {
  const v2 = { schema: 'talos.delegation.v2', modalita: 'lettura', agente: 'ollama:qwen3', gruppo: 'g-1', contesto: 'the parent saw X', forma_risultato: 'a bullet list', sforzo: 'high' };
  assert.equal(modalitaDelega({ contrattoDelega: v2 }), 'lettura');
  assert.equal(delegaLimitata({ contrattoDelega: v2 }), true);
  assert.equal(consenteAttrezzoDelega({ contrattoDelega: v2 }, 'scrivi'), false);
  assert.deepEqual(leggiContrattoDelega({ contrattoDelega: v2 }), v2);
  assert.equal(modalitaDelega({ contrattoDelega: { schema: 'talos.delegation.v2', modalita: 'modifica' } }), 'modifica', 'every v2 field is optional except the mode');
  assert.deepEqual(creaContrattoDelega({ modalita: 'lettura', agente: 'ollama:qwen3', gruppo: 'g-1', contesto: 'the parent saw X', formaRisultato: 'a bullet list', sforzo: 'high' }), v2);
  assert.deepEqual(creaContrattoDelega({ modalita: 'modifica', agente: 'talos' }), { schema: 'talos.delegation.v2', modalita: 'modifica', agente: 'talos' });
  assert.ok(SFORZI_DELEGA.includes('medium') && SFORZI_DELEGA.includes('max'));
});

test('G1-7c — a malformed v2 contract fails CLOSED: no tool for the child, not a single read', () => {
  const base = { schema: 'talos.delegation.v2', modalita: 'modifica' };
  const malformati = [
    { ...base, extra: 1 },
    { ...base, acp_command: 'claude' },
    { ...base, modalita: 'scrittura' },
    { schema: 'talos.delegation.v2' },
    { ...base, agente: '' },
    { ...base, agente: 7 },
    { ...base, agente: ' talos' },
    { ...base, agente: 'x'.repeat(201) },
    { ...base, gruppo: '' },
    { ...base, gruppo: ['a'] },
    { ...base, contesto: 5 },
    { ...base, contesto: '' },
    { ...base, contesto: 'x'.repeat(20_001) },
    { ...base, forma_risultato: { type: 'object' } },
    { ...base, forma_risultato: 'x'.repeat(4_001) },
    { ...base, sforzo: 'turbo' },
    { ...base, sforzo: null },
    { ...base, agente: null },
    { schema: 'talos.delegation.v3', modalita: 'modifica' },
  ];
  for (const c of malformati) {
    const task = { contrattoDelega: c };
    assert.equal(modalitaDelega(task), 'invalida', JSON.stringify(c).slice(0, 80));
    assert.equal(leggiContrattoDelega(task), 'invalida');
    assert.equal(delegaLimitata(task), true);
    assert.equal(consenteAttrezzoDelega(task, 'leggi'), false, 'fail closed: not even a read');
  }
  assert.equal(modalitaDelega({ contrattoDelega: [base] }), 'invalida');
  assert.equal(modalitaDelega({ contrattoDelega: null }), 'invalida');
  /* chi scrive non produce mai una v2 malformata: un campo sbagliato lancia, non si scrive */
  assert.throws(() => creaContrattoDelega({ modalita: 'modifica', sforzo: 'turbo' }), /DELEGATION_CONTRACT_INVALID/u);
  assert.throws(() => creaContrattoDelega({ modalita: 'scrittura' }), /DELEGATION_CONTRACT_INVALID/u);
});
