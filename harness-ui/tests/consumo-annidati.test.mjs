// 0.2.11: the usage of a conversation counts its sub-agents at EVERY depth, each one once (before: only the direct children).
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as rapporto from '../src/rapporto-consumo.mjs';
import { createSessionRegistry } from '../src/session-registry.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const usage = (ingresso, usciti) => ({ type: 'CUSTOM', name: 'consumo-fornitore', value: { tipo: 'consumo-fornitore', provider: 'anthropic', model: 'claude',
  usage: { prompt_tokens: ingresso, completion_tokens: usciti }, esito: 'completato' } });
const servizio = (ingresso, usciti) => ({ type: 'CUSTOM', name: 'consumo-di-servizio', value: { tipo: 'consumo-di-servizio', motivo: 'sommario', provider: 'anthropic', model: 'claude',
  usage: { prompt_tokens: ingresso, completion_tokens: usciti } } });

/** One saved session, in the shape `ripristina()` reads (same bench as bc03-delega-visibile.test.mjs). */
function salva(cartellaStore, sessionId, { padreId = null, livello = 0, minuto = 0, eventi = [], conclusa = true } = {}) {
  let sequenza = 0;
  const evento = (e) => ({ ...e, _sequenza: ++sequenza });
  const righe = [
    { tipo: 'intestazione', schema: 1, sessionId, taskId: padreId ? `delega:${padreId}` : 'libero:consumo', cartella: cartellaStore,
      task: { consegna: `Compito ${sessionId}`, consegnaCorta: sessionId }, comandoProva: null, forkDa: null,
      avviataAlle: new Date(Date.UTC(2026, 0, 1, 9, minuto)).toISOString(), modello: 'm', modelloPlanner: null, reasoning: 'medium', mobile: false,
      permessi: 'Full access', permessiPerAttrezzo: null, padreId, profonditaDelega: livello, provider: 'cloud', runtimeId: null, modelId: 'm',
      fallbackConsent: false, cartellaGiaScelta: true },
    evento({ type: 'RunStarted', threadId: sessionId, runId: 'r1' }),
    ...eventi.map(evento),
    ...(conclusa ? [evento({ type: 'RunFinished', threadId: sessionId, runId: 'r1', result: { detto: 'fatto' } })] : []),
  ];
  writeFileSync(join(cartellaStore, `${sessionId}.jsonl`), righe.map((r) => `${JSON.stringify(r)}\n`).join(''), 'utf8');
}

async function registroDaDisco(t, famiglia, opzioni) {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-consumo-annidati-'));
  t.after(() => rimuoviCartellaDiProva(cartellaStore));
  for (const [id, dati] of Object.entries(famiglia)) salva(cartellaStore, id, dati);
  const registro = createSessionRegistry({ cartellaStore, avviaSessioneFn: async () => ({ ok: true }), guardaWorkspaceFn: () => () => {},
    cartellaEsisteFn: () => true, modello: 'm', chiave: 'k' });
  await registro.ripristina(opzioni);
  return registro;
}

const idDi = (r) => r.sottoAgenti.elenco.map((f) => f.id);
const token = (r) => r.totali.ingresso + r.totali.usciti;

test('ANNIDATI-1: parent, child and grandchild after a restart, each counted once', async (t) => {
  const reg = await registroDaDisco(t, {
    padre: { eventi: [usage(1000, 10)] },
    figlio: { padreId: 'padre', livello: 1, minuto: 1, eventi: [usage(200, 20)] },
    nipote: { padreId: 'figlio', livello: 2, minuto: 2, eventi: [usage(30, 3), servizio(5, 1)] },
    estranea: { minuto: 3, eventi: [usage(900_000, 9)] },
  });
  const r = reg.rapportoConsumo('padre');
  assert.equal(token(r), 1263, 'padre 1010 + figlio 220 + nipote 33');
  assert.equal(r.chiamate, 3);
  assert.deepEqual(idDi(r), ['figlio', 'nipote']);
  assert.deepEqual({ numero: r.sottoAgenti.numero, chiamate: r.sottoAgenti.chiamate }, { numero: 2, chiamate: 2 });
  assert.equal(r.servizio.chiamate, 1, 'the service usage of the grandchild too');
  assert.ok(r.righe.some((riga) => riga.startsWith('Subagents: 2, 2 calls')), JSON.stringify(r.righe));
  assert.equal(token(reg.rapportoConsumo('figlio')), 253, 'from the child: itself and its own child, never the parent');
  assert.equal(token(reg.rapportoConsumo('nipote')), 33);
  assert.deepEqual(reg.elencaFigli('padre').figli.map((f) => f.sessionId), ['figlio'], 'elencaFigli keeps its first level');
});

test('ANNIDATI-2: three levels, two branches, an agent without usage data; direct children first, in start order', async (t) => {
  const reg = await registroDaDisco(t, {
    padre: { eventi: [usage(1, 0)] },
    ramoA: { padreId: 'padre', livello: 1, minuto: 5, eventi: [usage(100, 0)] },
    ramoB: { padreId: 'padre', livello: 1, minuto: 1, eventi: [usage(10, 0)] },
    nipoteA: { padreId: 'ramoA', livello: 2, minuto: 6, eventi: [usage(1000, 0)] },
    nipoteB: { padreId: 'ramoB', livello: 2, minuto: 7, eventi: [] },
    pronipote: { padreId: 'nipoteB', livello: 3, minuto: 8, eventi: [usage(10_000, 0)] },
  });
  const r = reg.rapportoConsumo('padre');
  assert.equal(token(r), 11_111);
  assert.deepEqual(idDi(r), ['ramoB', 'ramoA', 'nipoteB', 'nipoteA', 'pronipote']);
  assert.equal(r.sottoAgenti.elenco.find((f) => f.id === 'nipoteB').chiamate, 0, 'no usage data: listed without requests, as a direct child today');
  assert.equal(r.chiamate, 5, 'no request is invented for the agent without data');
  assert.equal(r.modelli.reduce((s, m) => s + m.chiamate, 0), 5);
});

test('ANNIDATI-3: a grandchild still working is counted live, up to its last request', async (t) => {
  const cartellaStore = mkdtempSync(join(tmpdir(), 'talos-consumo-annidati-'));
  const giri = [];
  const reg = createSessionRegistry({ cartellaStore, guardaWorkspaceFn: () => () => {}, cartellaEsisteFn: () => true, modello: 'm', chiave: 'k',
    preparaEsecuzioneFn: () => ({ cartella: cartellaStore, task: { id: 'task', consegna: 'c' } }),
    avviaSessioneFn: (input) => new Promise((fine) => { giri.push({ input, fine }); input.onEvento({ type: 'RunStarted' }); }) });
  t.after(async () => {
    for (const g of giri) { g.input.onEvento({ type: 'RunFinished' }); g.fine({ ok: true, esito: { messaggiFinali: [], detto: 'Fine', comeFinita: 'concluso' } }); }
    await new Promise((r) => setTimeout(r, 200));
    await reg.chiudi({ attesaMassimaMs: 5_000 }); // the queue of the store is empty: nothing writes in the folder any more
    rimuoviCartellaDiProva(cartellaStore);
  });
  const { sessionId } = reg.avvia('task');
  const figlio = await giri[0].input.onDelega('Controlla sorgenti');
  const nipote = await giri[1].input.onDelega('Controlla nomi');
  giri[0].input.onEvento(usage(1000, 0));
  giri[1].input.onEvento(usage(200, 0));
  assert.equal(token(reg.rapportoConsumo(sessionId)), 1200, 'the grandchild has not asked anything yet');
  giri[2].input.onEvento(usage(30, 0));
  const uno = reg.rapportoConsumo(sessionId);
  assert.equal(token(uno), 1230);
  assert.deepEqual(idDi(uno), [figlio.childId, nipote.childId]);
  assert.equal(uno.serie.senzaIstante, 0, 'the requests of every level carry their time');
  giri[2].input.onEvento(usage(4, 0));
  assert.equal(token(reg.rapportoConsumo(sessionId)), 1234);
});

test('ANNIDATI-4: saved data with a loop (a parent that points to its descendant) end, each session once', async (t) => {
  const reg = await registroDaDisco(t, {
    a: { padreId: 'c', livello: 1, eventi: [usage(100, 0)] },
    b: { padreId: 'a', livello: 1, minuto: 1, eventi: [usage(20, 0)] },
    c: { padreId: 'b', livello: 2, minuto: 2, eventi: [usage(3, 0)] },
    sola: { padreId: 'sola', livello: 1, minuto: 3, eventi: [usage(7, 0)] },
  });
  for (const id of ['a', 'b', 'c']) {
    const r = reg.rapportoConsumo(id);
    assert.equal(token(r), 123, id);
    assert.equal(r.sottoAgenti.numero, 2, `${id}: never its own child`);
  }
  assert.equal(token(reg.rapportoConsumo('sola')), 7);
});

test('ANNIDATI-5: a partial restore of the parent alone brings the whole family, grandchild included', async (t) => {
  const reg = await registroDaDisco(t, {
    padre: { eventi: [usage(1000, 0)] },
    figlio: { padreId: 'padre', livello: 1, minuto: 1, eventi: [usage(200, 0)] },
    nipote: { padreId: 'figlio', livello: 2, minuto: 2, eventi: [usage(30, 0)], conclusa: false },
    estranea: { minuto: 3, eventi: [usage(5, 0)] },
  }, { soloSessioni: ['padre'] });
  assert.equal(token(reg.rapportoConsumo('padre')), 1230);
});

test('ANNIDATI-6: 200 sessions in memory are read in ONE pass, whatever the number of agents', () => {
  const voci = new Map([['radice', { eventi: [] }]]);
  for (let i = 1; i < 200; i += 1) {
    voci.set(`s${i}`, { padreId: i <= 20 ? 'radice' : `s${i - 20}`, avviataAlle: new Date(i * 1000).toISOString(), ...(i === 199 ? {} : { eventi: [usage(1, 0)] }) });
  }
  let passate = 0; let lette = 0;
  const contate = { * [Symbol.iterator]() { passate += 1; for (const voce of voci) { lette += 1; yield voce; } } };
  const elenco = rapporto.discendentiPerConsumo(contate, 'radice');
  assert.equal(elenco.length, 199);
  assert.equal(new Set(elenco.map((f) => f.id)).size, 199);
  assert.deepEqual({ passate, lette }, { passate: 1, lette: 200 });
  assert.deepEqual(elenco.find((f) => f.id === 's199'), { id: 's199', eventi: [], istanti: null }, 'events not in memory: an empty list, nothing read');
});
