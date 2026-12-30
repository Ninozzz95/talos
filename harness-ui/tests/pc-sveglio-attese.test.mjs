/*
 * Row 256 (owner, 11/11/2026): a turn that waits for the person keeps the PC awake. A permission, a question, a plan and an MCP request
 * are all a turn still open: the count of `pc-sveglio.mjs` holds until the turn ends or is stopped.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as ms } from 'node:timers/promises';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { attendiScritture } from '../src/session-store.mjs';

const DOMANDE = [{
  id: 'scelta', question: 'Quale strada?', why: 'Decide quale file cambia per primo.',
  options: [{ label: 'B', description: 'Seconda', recommended: true }, { label: 'A', description: 'Prima' }],
}];
const MODULO = { mode: 'form', message: 'Details', requestedSchema: { type: 'object', required: ['title'], properties: { title: { type: 'string' } } } };

function giro(t) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-sveglio-attese-'));
  const giri = [];
  const registry = createSessionRegistry({ cartellaStore, modello: 'local:a', chiave: 'k', cartellaEsisteFn: () => true, guardaWorkspaceFn: () => () => {},
    avviaSessioneFn(input) {
      input.onEvento({ type: 'RunStarted', threadId: 't', runId: 'r' });
      return new Promise((fine) => {
        const giroAperto = { input, fine, attesa: null };
        /* Like the kernel: on Stop the turn ends, but only once the wait it hangs on has settled. A wait that Stop leaves open keeps
           this turn open too, and the count stays at 1. */
        input.segnaleStop.addEventListener('abort', () => {
          Promise.resolve(giroAperto.attesa).catch(() => {}).then(() => fine({ ok: false, esito: 'fermato' }));
        }, { once: true });
        giri.push(giroAperto);
      });
    },
    preparaEsecuzioneFn: () => ({ cartella: cartellaStore, comandoProva: 'npm test', task: { id: 'task', consegna: 'leggi' } }) });
  t.after(async () => {
    for (const g of giri) g.fine({});
    await registry.chiudi?.();
    try { await attendiScritture({ cartellaStore }); } catch { /* the folder goes anyway */ }
    rimuoviCartellaDiProva(cartellaStore);
  });
  const { sessionId } = registry.avvia('task', { permessiScelto: 'Workspace write', modalitaOperativaScelta: 'normale', modello: 'local:a' });
  return { registry, giri, sessionId };
}

async function finche(vero) {
  for (let i = 0; i < 200 && !vero(); i += 1) await ms(10);
  return vero();
}
const idRichiesta = (registry, sessionId) => {
  const e = registry.esporta(sessionId).eventi.find((x) => x.requestId || x.value?.requestId);
  return e?.requestId ?? e?.value?.requestId ?? null;
};

const ATTESE = {
  permission: (input) => input.chiediApprovazioneFn({ tipo: 'shell', comando: 'npm test' }),
  question: (input) => input.chiediDomandaFn(DOMANDE, { toolCallId: 'call_ask' }),
  plan: (input) => input.presentaPianoFn({ plan: '## Piano\n1. Leggo `a.txt`.', toolCallId: 'call_piano', messaggi: [{ role: 'user', content: 'pianifica' }] }),
  elicitation: (input) => input.onElicitazioneMcp({ server: 'github', parametri: MODULO }),
};

/* what the kernel receives from each wait when the person presses Stop */
const SCIOLTE = {
  permission: false,
  question: { status: 'cancelled', reason: 'run-cancelled' },
  plan: { reason: 'run-cancelled' },
  elicitation: { action: 'cancel' },
};

for (const [nome, chiedi] of Object.entries(ATTESE)) {
  test(`PSS-6 a turn waiting for the person counts as at work (${nome}), and Stop lets the PC sleep`, async (t) => {
    const { registry, giri, sessionId } = giro(t);
    assert.ok(await finche(() => giri.length === 1), 'premise: the turn started');
    let sciolta;
    giri[0].attesa = Promise.resolve(chiedi(giri[0].input)).then((esito) => { sciolta = esito; });
    assert.ok(await finche(() => idRichiesta(registry, sessionId)), 'premise: the request reached the person');
    assert.equal(registry.giriAlLavoro(), 1, 'the turn is open: the PC stays awake');
    assert.equal(sciolta, undefined, 'premise: it is still waiting');
    registry.ferma(sessionId);
    assert.ok(await finche(() => sciolta !== undefined), 'Stop settles the wait');
    assert.deepEqual(sciolta, SCIOLTE[nome], 'settled as stopped, never as a yes');
    assert.ok(await finche(() => registry.giriAlLavoro() === 0), 'stopped: it keeps nobody awake');
  });
}

test('PSS-7 the count holds through the answer and drops when the turn ends', async (t) => {
  const { registry, giri, sessionId } = giro(t);
  assert.ok(await finche(() => giri.length === 1), 'premise: the turn started');
  const attesa = ATTESE.question(giri[0].input);
  const requestId = idRichiesta(registry, sessionId);
  assert.equal(registry.giriAlLavoro(), 1, 'waiting for the answer');
  assert.deepEqual(await registry.rispondiDomanda(sessionId, requestId, { requestId, status: 'answered', answers: { scelta: 'A' } }), { ok: true });
  await attesa;
  assert.equal(registry.giriAlLavoro(), 1, 'answered: the turn goes on');
  giri[0].fine({ esito: 'successo' });
  assert.ok(await finche(() => registry.giriAlLavoro() === 0), 'ended: it keeps nobody awake');
});
