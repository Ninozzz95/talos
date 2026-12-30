/* Cura 029 (rilettura del giudice 19/12): con TALOS_OFFLINE acceso il catalogo models.dev del PC non va in rete.
   Prima il primo turno di un modello diretto con chiave faceva una GET a models.dev, rifatta ogni 4 ore (ogni 5 minuti se falliva).
   Spento: risponde la copia su disco o la lista di riserva, zero richieste. Acceso il collegamento: la lista si legge come prima. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createModelsDevCatalog, createProviderModelCatalog } from '../src/model-catalog-models-dev.mjs';
import { loadConfig } from '../src/config.mjs';
import { rimuoviCartellaDiProvaAttesa } from './aiuto/rimuovi-cartella-di-prova.mjs';

const MODELLO = { id: 'modello-prova', name: 'Modello di prova', limit: { context: 128000, output: 8000 } };
const FIXTURE = { deepseek: { id: 'deepseek', name: 'deepseek', models: { [MODELLO.id]: MODELLO } } };
const ORA = Date.parse('2026-12-19T10:00:00Z');

async function banco(t) {
  const cartellaStore = await mkdtemp(join(tmpdir(), 'talos-029-fuori-linea-'));
  t.after(() => rimuoviCartellaDiProvaAttesa(cartellaStore));
  const conteggio = { richieste: 0 };
  const fetchFn = async () => { conteggio.richieste += 1; return Response.json(FIXTURE, { headers: { ETag: 'W/"uno"' } }); };
  const crea = (extra = {}) => createModelsDevCatalog({ cartellaStore, clock: () => new Date(ORA), fetchFn, ...extra });
  return { conteggio, crea, cartellaStore };
}

test('029 — TALOS_OFFLINE acceso, senza copia: lista di riserva e zero richieste, anche forzando', async t => {
  const { conteggio, crea } = await banco(t);
  const rotta = createProviderModelCatalog({ catalogo: crea({ fuoriLinea: true }), chiaveConfigurata: () => true });
  const r = await rotta.ottieni('deepseek');
  assert.equal(r.fonte, 'riserva');
  await rotta.ottieni('deepseek', { forzaAggiornamento: true });
  assert.equal(conteggio.richieste, 0);
});

test('029 — TALOS_OFFLINE acceso, con copia salvata: risponde la copia, zero richieste anche scaduta', async t => {
  const { conteggio, crea, cartellaStore } = await banco(t);
  await crea().ottieni('deepseek');
  assert.equal(conteggio.richieste, 1);
  const tardi = createModelsDevCatalog({ cartellaStore, clock: () => new Date(ORA + 30 * 24 * 3600 * 1000),
    fetchFn: async () => { conteggio.richieste += 1; throw new Error('rete'); }, fuoriLinea: true });
  const dati = await tardi.ottieni('deepseek', { forzaAggiornamento: true });
  assert.equal(dati.disponibile, true);
  assert.deepEqual(dati.modelli.map(m => m.id), ['deepseek:modello-prova']);
  assert.equal(conteggio.richieste, 1);
});

test('029 — senza TALOS_OFFLINE la lista si legge dalla rete', async t => {
  const { conteggio, crea } = await banco(t);
  const dati = await crea({ fuoriLinea: false }).ottieni('deepseek');
  assert.equal(dati.disponibile, true);
  assert.equal(conteggio.richieste, 1);
});

test('029 — la configurazione legge TALOS_OFFLINE e il server la passa al catalogo models.dev', async () => {
  assert.equal(loadConfig({ TALOS_OFFLINE: '1' }).fuoriLinea, true);
  assert.equal(loadConfig({ TALOS_OFFLINE: 'off' }).fuoriLinea, false);
  assert.equal(loadConfig({}).fuoriLinea, false);
  const server = await readFile(new URL('../server.mjs', import.meta.url), 'utf8');
  assert.match(server, /createModelsDevCatalog\(\{[^}]*fuoriLinea: config\.fuoriLinea[^}]*\}\)/u);
});
