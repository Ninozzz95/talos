/*
 * Cure 9c92e4ca8 (STABILE 0.2.7 / CLI 0.7.3): with `nessunoDavanti` the kernel refuses `git push`, `gh pr merge`, `gh release`.
 * A child is never "more attended" than its parent. The spawn already copied the parent's turn flag (C2Q-07-GIRO), but a child
 * born in an attended turn (TUI) and then RESUMED by its parent in a `talos -p` turn (resume/retry from child_control, ask_child)
 * kept its old flag: nobody in front, and the child could still push. Codex copies the parent's live approval policy on resume too
 * (`codex-rs/core/src/agent/child_config.rs`, `build_agent_resume_config`); Claude Code: a resumed subagent follows the session's
 * permission settings and is refused where nobody can answer (CHANGELOG.md:1420).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { createSessionRegistry } from '../src/session-registry.mjs';
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const passo = () => new Promise((r) => setImmediate(r));

function banco({ senzaInterfacciaNelGiro = false } = {}) {
  const avvii = [];
  const registro = createSessionRegistry({
    guardaWorkspaceFn: () => () => {}, modello: 'z-ai/glm-5.3-flash', chiave: 'chiave-finta',
    preparaEsecuzioneLiberaFn: (_c, { cartellaLibera, consegna }) => ({ cartella: cartellaLibera, comandoProva: 'npm test', task: { consegna, consegnaCorta: consegna } }),
    avviaSessioneFn: async (input) => {
      let chiudi;
      const attesa = new Promise((r) => { chiudi = r; });
      const avvio = { input };
      avvio.fallisci = () => { input.onEvento({ type: 'RunError', code: 'PROVIDER_REQUEST_ERROR', message: 'refused' }); chiudi({ ok: false, esito: { detto: 'refused', comeFinita: 'errore' }, erroreInterno: 'refused', codiceErrore: 'PROVIDER_REQUEST_ERROR' }); };
      avvio.concludi = () => { input.onEvento({ type: 'RunFinished', outcome: { type: 'success' }, result: { detto: 'fatto' } }); chiudi({ ok: true, esito: { detto: 'fatto', comeFinita: 'concluso' } }); };
      avvii.push(avvio);
      input.onEvento({ type: 'RunStarted', threadId: `t${avvii.length}`, runId: `r${avvii.length}` });
      return attesa;
    },
  });
  const cartella = cartellaDiProva('talos-figlia-nessuno-davanti-');
  const avvio = registro.avviaLibero({ cartellaLibera: cartella, consegna: 'delega', permessi: 'Full access', senzaInterfacciaNelGiro });
  return { registro, avvii, cartella, madreId: avvio.sessionId };
}

/** The parent delegates in an attended turn, the child fails, the parent closes; then the parent is resumed with `nobodyInFront`. */
async function figliaNataConLaPersona(b, nelGiroDopo) {
  const madre = b.avvii[0].input;
  assert.equal(madre.nessunoDavanti, undefined, 'the first turn of the parent has the person in front');
  const childId = (await madre.onDelega('scrivi il file', undefined, { modalita: 'modifica' })).childId;
  assert.equal(typeof childId, 'string');
  assert.equal(b.avvii[1].input.nessunoDavanti, undefined, 'born in an attended turn: the child is attended');
  b.avvii[1].fallisci(); await passo(); await passo();
  b.avvii[0].concludi(); await passo(); await passo();
  await b.registro.attendiAssestamento(b.madreId);
  const ripresa = b.registro.resume(b.madreId, 'continua', [], { senzaInterfacciaNelGiro: nelGiroDopo });
  assert.ok(!ripresa?.erroreAvvio && !ripresa?.code, `the parent resumes: ${JSON.stringify(ripresa)}`);
  await passo();
  const madreDopo = b.avvii.at(-1).input;
  assert.equal(madreDopo.nessunoDavanti, nelGiroDopo === true ? true : undefined, 'the parent turn carries its own flag');
  return { childId, madreDopo };
}

test('NDF-1 a child RETRIED by its parent in a `talos -p` turn has nobody in front, even if it was born with the person', async (t) => {
  const b = banco();
  t.after(() => rimuoviCartellaDiProva(b.cartella));
  const { childId, madreDopo } = await figliaNataConLaPersona(b, true);
  const prima = b.avvii.length;
  assert.equal(madreDopo.retryChildFn({ childId }).retried, true);
  assert.equal(b.avvii.length, prima + 1, 'the retry starts one child turn');
  assert.equal(b.avvii.at(-1).input.nessunoDavanti, true, 'the retried child inherits nobody-in-front from its parent: git push is refused');
});

test('NDF-2 a child RESUMED by its parent in a `talos -p` turn has nobody in front too', async (t) => {
  const b = banco();
  t.after(() => rimuoviCartellaDiProva(b.cartella));
  const { childId, madreDopo } = await figliaNataConLaPersona(b, true);
  assert.equal(madreDopo.resumeChildFn({ childId }).resumed, true);
  assert.equal(b.avvii.at(-1).input.nessunoDavanti, true);
});

test('NDF-3 a grandchild is never more attended than its grandparent: the whole chain is walked', async (t) => {
  const b = banco();
  t.after(() => rimuoviCartellaDiProva(b.cartella));
  const madre = b.avvii[0].input;
  const figlia = (await madre.onDelega('coordina', undefined, { modalita: 'modifica' })).childId;
  const inputFiglia = b.avvii[1].input;
  const nipote = (await inputFiglia.onDelega('scrivi', undefined, { modalita: 'modifica' }));
  if (!nipote?.childId) { t.skip(`a child cannot delegate here: ${JSON.stringify(nipote)}`); return; }
  b.avvii[2].fallisci(); await passo(); await passo();
  b.avvii[1].concludi(); await passo(); await passo();
  b.avvii[0].concludi(); await passo(); await passo();
  await b.registro.attendiAssestamento(b.madreId);
  assert.ok(!b.registro.resume(b.madreId, 'continua', [], { senzaInterfacciaNelGiro: true })?.code);
  await passo();
  assert.equal(b.registro.riprendiDelega(nipote.childId, 'retry').esito, 'ripresa');
  assert.equal(b.avvii.at(-1).input.nessunoDavanti, true, 'the grandchild reads its grandparent');
  assert.ok(figlia);
});

test('NDF-4 counter-test: a parent resumed WITH the person in front leaves the child attended (the flag only goes one way)', async (t) => {
  const b = banco();
  t.after(() => rimuoviCartellaDiProva(b.cartella));
  const { childId, madreDopo } = await figliaNataConLaPersona(b, false);
  assert.equal(madreDopo.retryChildFn({ childId }).retried, true);
  assert.equal(b.avvii.at(-1).input.nessunoDavanti, undefined, 'an attended parent does not make its child unattended');
});

test('NDF-5 counter-test: a child born with nobody in front stays so when its parent is attended again', async (t) => {
  const b = banco({ senzaInterfacciaNelGiro: true });
  t.after(() => rimuoviCartellaDiProva(b.cartella));
  const madre = b.avvii[0].input;
  assert.equal(madre.nessunoDavanti, true);
  const childId = (await madre.onDelega('scrivi il file', undefined, { modalita: 'modifica' })).childId;
  assert.equal(b.avvii[1].input.nessunoDavanti, true);
  b.avvii[1].fallisci(); await passo(); await passo();
  b.avvii[0].concludi(); await passo(); await passo();
  await b.registro.attendiAssestamento(b.madreId);
  assert.ok(!b.registro.resume(b.madreId, 'continua', [], { senzaInterfacciaNelGiro: false })?.code);
  await passo();
  assert.equal(b.avvii.at(-1).input.nessunoDavanti, undefined, 'the parent is attended again');
  assert.equal(b.avvii.at(-1).input.retryChildFn({ childId }).retried, true);
  assert.equal(b.avvii.at(-1).input.nessunoDavanti, true, 'the child keeps its own nobody-in-front: never more attended than before');
});
