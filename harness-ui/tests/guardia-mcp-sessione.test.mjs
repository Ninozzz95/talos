/**
 * The MCP turn of a session (`src/guardia-mcp-sessione.mjs`): it is closed once, whoever has to close it.
 * The same facts through the whole session, with real processes, are in `velocita-mcp-vivi.test.mjs` (m) and (n).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { conGuardiaMcp, preparaMcpDelTurno } from '../src/guardia-mcp-sessione.mjs';

function banco({ esiti = [{ serverId: 'one', esito: 'collegato' }], onEvento } = {}) {
  const fatti = [];
  const guardia = { chiudi: null, affidata: false };
  const chiudiTutti = async () => { fatti.push('turn closed'); };
  const cacheMcp = { chiudiTutti: async () => { fatti.push('cache closed'); } };
  const opzioni = {
    cartella: '/p', cartellaTrustMcp: '/trust', solaLetturaDelega: false, cacheMcp, runId: 'run-guard', guardia,
    preparaFn: async (richiesta) => { fatti.push(['prepared', Object.keys(richiesta)]); return { toolMcp: ['t'], chiamaToolMcpFn: () => 'ok', esiti, chiudiTutti }; },
    onEvento: onEvento ?? (async (evento, opts) => { fatti.push([evento.name, opts, guardia.chiudi === chiudiTutti]); }),
  };
  return { fatti, guardia, opzioni, chiudiTutti };
}

test('GUARD-MCP-01: an exception before the hand-over closes the turn once and is rethrown as it is', async () => {
  const { fatti, chiudiTutti } = banco();
  const vera = new Error('broken event');
  await assert.rejects(conGuardiaMcp(async (opzioni, guardia) => {
    assert.deepEqual(opzioni, { a: 1 });
    guardia.chiudi = chiudiTutti;
    throw vera;
  }, { a: 1 }), (errore) => errore === vera);
  assert.deepEqual(fatti, ['turn closed']);
});

test('GUARD-MCP-02: after the hand-over the guard never closes: the `finally` of the session already did', async () => {
  const { fatti, chiudiTutti } = banco();
  await assert.rejects(conGuardiaMcp(async (_opzioni, guardia) => {
    guardia.chiudi = chiudiTutti;
    guardia.affidata = true;
    try { throw new Error('late'); } finally { await chiudiTutti(); }
  }, {}), /late/);
  assert.deepEqual(fatti, ['turn closed']);
});

test('GUARD-MCP-03: a normal end returns the value and closes nothing; a failing close never hides the real error', async () => {
  const { fatti, chiudiTutti } = banco();
  assert.equal(await conGuardiaMcp(async (_opzioni, guardia) => { guardia.chiudi = chiudiTutti; return 7; }, {}), 7);
  assert.deepEqual(fatti, []);
  await assert.rejects(conGuardiaMcp(async (_opzioni, guardia) => {
    guardia.chiudi = async () => { throw new Error('close failed'); };
    throw new Error('the real cause');
  }, {}), /the real cause/);
});

test('GUARD-MCP-04: with a trust folder the servers are prepared, then the durable event, with the closer already in the guard', async () => {
  const { fatti, guardia, opzioni, chiudiTutti } = banco();
  const mcp = await preparaMcpDelTurno({ ...opzioni, segnaleStop: new AbortController().signal, onElicitazioneMcp: () => {} });
  assert.deepEqual(fatti, [
    ['prepared', ['cartella', 'cartellaTrust', 'onElicitazione', 'cacheMcp', 'segnaleStop']],
    ['talos.mcp-avvio', { durable: true }, true],
  ]);
  assert.deepEqual(mcp.toolMcp, ['t']);
  assert.equal(mcp.chiamaToolMcpFn(), 'ok');
  assert.equal(mcp.chiudiMcp, chiudiTutti);
  assert.equal(guardia.affidata, false, 'the session hands over, not the preparation');
});

test('GUARD-MCP-05: no trust folder or a read-only delegation: nothing is prepared and the cached clients close', async () => {
  for (const caso of [{ cartellaTrustMcp: undefined }, { solaLetturaDelega: true }]) {
    const { fatti, guardia, opzioni } = banco();
    const mcp = await preparaMcpDelTurno({ ...opzioni, ...caso });
    assert.deepEqual(fatti, ['cache closed'], JSON.stringify(caso));
    assert.equal(mcp.toolMcp, undefined);
    assert.equal(mcp.chiamaToolMcpFn, undefined);
    assert.equal(guardia.chiudi, null);
    await mcp.chiudiMcp();
    assert.deepEqual(fatti, ['cache closed']);
  }
  const { fatti, opzioni } = banco();
  await preparaMcpDelTurno({ ...opzioni, cartellaTrustMcp: undefined, cacheMcp: null });
  assert.deepEqual(fatti, [], 'without a cache there is nothing to close');
});
