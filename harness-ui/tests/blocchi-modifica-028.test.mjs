import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHttpApp } from '../src/http-app.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const table = readFileSync(new URL('./fixtures/blocchi/01-tabella.txt', import.meta.url), 'utf8');
async function scene(t) {
  const folder = mkdtempSync(join(tmpdir(), 'talos-block-edit-'));
  const runs = [];
  const registry = createSessionRegistry({
    cartellaStore: folder, modello: 'm', chiave: 'k', guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true,
    preparaEsecuzioneFn: () => ({ cartella: folder, comandoProva: 'npm test', task: { id: 'task', consegna: 'Hello' } }),
    avviaSessioneFn: async input => {
      runs.push(input);
      const event = { threadId: 't', runId: 'r' + runs.length };
      await input.onEvento({ ...event, type: 'RunStarted', input: input.task });
      await input.onEvento({ type: 'CUSTOM', name: 'talos.blocco.versione',
        value: { blocco: 'b1', versione: 1, origine: 'modello', messaggio: 'm1', sorgente: table } });
      await input.onEvento({ ...event, type: 'RunFinished' });
      return { comeFinita: 'concluso' };
    },
  });
  const app = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, listaTaskDisponibili: () => [],
    elencaCartelleProgetto: () => [], sessionRegistry: registry });
  const server = createServer(app);
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await registry.chiudi();
    rimuoviCartellaDiProva(folder);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const open = async () => {
    const { sessionId } = registry.avvia('task');
    await registry.attendiAssestamento(sessionId);
    return sessionId;
  };
  const post = (id, path, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/v1/sessions/' + id + '/' + path,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { runs, registry, post, open };
}

test('EDIT-TRUST-01 HTTP resume keeps model context separate through policy and history', async t => {
  const { open, runs, post, registry } = await scene(t);
  const id = await open();
  const bolla = { testo: 'Sort', allegati: [], blocco: { tipo: 'modifica', idBlocco: 'b1', chiave: 'modifica:b1#b1', titolo: 'private.txt' } };
  const payload = { messaggio: 'Sort', bolla, contestoModifica: { azione: 'blocco_aggiorna', testo: 'Edit private.txt' } };
  assert.equal((await post(id, 'resume', { ...payload, contestoModifica: {} })).status, 400);
  const res = await post(id, 'resume', payload);
  assert.equal(res.status, 200);
  await registry.attendiAssestamento(id);
  const input = runs[1];
  assert.equal(input.testoDellaPersona, 'Sort');
  assert.equal(input.task.consegna, 'Sort');
  assert.equal(input.messaggiIniziali.at(-1).content, 'Sort');
  assert.equal(input.messaggiIniziali.at(-2).talosOrigin, 'block-edit');
  assert.match(input.messaggiIniziali.at(-2).content, /blocco_aggiorna/u);
});

test('EDIT-UNDO-409-01 HTTP and registry reject a different conversation without changing B', async t => {
  const { open, registry, post } = await scene(t);
  const a = await open(), b = await open();
  assert.notEqual(a, b);
  const before = JSON.stringify(registry.esporta(b).eventi);
  const value = { conversazione: a, blocco: 'b1', versione: 2, origine: 'ritorno', aVersione: 1, sorgente: table };
  assert.equal((await post(b, 'blocchi/versione', value)).status, 404);
  assert.equal((await post(b, 'blocchi/versione', { ...value, conversazione: undefined })).status, 400);
  assert.equal((await registry.salvaVersioneDelBlocco(b, value)).ok, false);
  assert.equal(JSON.stringify(registry.esporta(b).eventi), before);
  assert.equal((await post(a, 'blocchi/versione', value)).status, 200);
});
