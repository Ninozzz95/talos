import assert from 'node:assert/strict';
import test from 'node:test';
import { createHttpApp } from '../src/http-app.mjs';
import { iscriviConRigiocata } from '../src/iscrizione-sessione.mjs';
import { createOpenAiCompatibleRuntime } from '../src/openai-compatible-runtime.mjs';
import * as registro from '../src/provider-registry.mjs';
import { creaChiamataInterna } from '../src/remoto/chiamata-interna.mjs';
import { creaOperazioni } from '../src/remoto/operazioni.mjs';

/*
 * 0.2.10 (dal Pad, 21/12/2026): con un PC che ha solo Ollama il telefono non leggeva l'elenco dei modelli del PC. L'operazione
 * remota accettava solo chi ha una scheda nel selettore del PC, e Ollama non ce l'ha. Qui si passa dall'operazione alla rotta vera,
 * col lettore vero di `/api/tags` (https://docs.ollama.com/api/tags) e una risposta finta di Ollama.
 */
const TAGS = { models: [{ name: 'qwen3:8b', model: 'qwen3:8b', modified_at: '2026-12-20T10:00:00Z', size: 5_200_000_000, details: { family: 'qwen3', quantization_level: 'Q4_K_M' } }] };

function banco(fetchImpl) {
  const runtime = createOpenAiCompatibleRuntime({ fetchImpl });
  const localRuntimes = Object.fromEntries(['ollama', 'lmstudio'].map((id) => [id, { listModels: () => runtime.listModels(id) }]));
  const sessionRegistry = { elenca: () => [], esiste: () => false };
  const httpApp = createHttpApp({ senzaGettone: 'prove', staticHandler: async () => null, sessionRegistry, localRuntimes });
  const chiama = creaChiamataInterna({ httpApp, porta: 4999 });
  const operazioni = creaOperazioni({ chiama, sessionRegistry, iscriviConRigiocata });
  const contesto = { dispositivo: { id: 'd', nome: 'Pad' }, iscrizioni: new Map(), iscrivi: () => async () => {} };
  return Object.assign((provider) => operazioni.esegui('provider.models', { provider }, contesto), { rotta: (id) => chiama({ metodo: 'GET', percorso: `/api/v1/providers/${id}/models` }) });
}

test('RML-01 un PC con solo Ollama: provider.models arriva alla rotta vera e porta i suoi modelli', async () => {
  const chiesti = [];
  const chiedi = banco(async (url) => { chiesti.push(String(url)); return Response.json(TAGS); });
  const r = await chiedi('ollama');
  assert.equal(r.provider, 'ollama');
  assert.deepEqual(r.modelli.map((m) => [m.id, m.provider]), [['ollama:qwen3:8b', 'ollama']]);
  assert.equal(Object.hasOwn(r, 'raggiungibile'), false, 'acceso: il campo non c\'è');
  assert.ok(chiesti.some((u) => u.endsWith('/api/tags')), chiesti.join(' '));
});

test('RML-02 motore spento: elenco vuoto con `raggiungibile: false`, non un errore (Ollama e LM Studio)', async () => {
  const chiedi = banco(async () => { throw new Error('ECONNREFUSED'); });
  for (const id of ['ollama', 'lmstudio']) assert.deepEqual(await chiedi(id), { provider: id, modelli: [], raggiungibile: false }, id);
});

test('RML-03 AL CONTRARIO: un id inventato, o un motore senza un elenco da chiedere, resta BAD_MESSAGE', async () => {
  const chiedi = banco(async () => Response.json(TAGS));
  for (const id of ['inventato', 'ollama/..', 'local', 'constructor', undefined]) await assert.rejects(chiedi(id), { code: 'BAD_MESSAGE' }, String(id));
});

test('RML-04 l\'elenco di chi si può interrogare: il selettore del PC più i motori locali con un catalogo, e il selettore non cambia', () => {
  const { ID_CATALOGO_IN_UI, ID_MOTORI_LOCALI_OPENAI, ID_MODELLI_INTERROGABILI, REGISTRO_FORNITORI } = registro;
  assert.equal(ID_CATALOGO_IN_UI.includes('ollama'), false, 'Ollama non prende una scheda nel selettore del PC');
  assert.deepEqual([...ID_MODELLI_INTERROGABILI].sort(), [...new Set([...ID_CATALOGO_IN_UI, ...ID_MOTORI_LOCALI_OPENAI])].sort());
  for (const [id, r] of Object.entries(REGISTRO_FORNITORI)) {
    if (r.catalogo?.fonte === 'fornitore' && r.catalogo.inUI !== true) assert.equal(ID_MODELLI_INTERROGABILI.includes(id), false, `${id}: un catalogo cloud fuori dalla UI resta fuori`);
  }
});

test('RML-05 AL CONTRARIO, sulla rotta HTTP: un id sconosciuto e i motori locali senza un elenco prendono 404', async () => {
  const chiesti = [];
  const { rotta } = banco(async (url) => { chiesti.push(String(url)); return Response.json(TAGS); });
  const senzaElenco = Object.entries(registro.REGISTRO_FORNITORI).filter(([, r]) => r.catalogo?.fonte === 'runtime-locale' && !r.catalogo.percorso).map(([id]) => id);
  assert.equal(senzaElenco.length, 2, senzaElenco.join(' '));
  for (const id of ['inventato', ...senzaElenco]) await assert.rejects(rotta(id), { code: 'NOT_FOUND', stato: 404 }, id);
  assert.deepEqual(chiesti, [], 'nessuna richiesta parte');
  assert.equal((await rotta('ollama')).stato, 200, 'la stessa rotta risponde per Ollama');
});
