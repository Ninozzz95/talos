// Cura 029 (giudice 16/12): la cache persa con «Sono cambiati gli strumenti» dice QUALI attrezzi (solo nomi e impronte brevi), e il
// rapporto non dice più «strumenti» quando il corpo inviato aveva gli stessi strumenti o quando il nucleo ha solo caricato un attrezzo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { differenzaDegliAttrezzi, improntaDellaRichiesta, talosLavora } from '../src/kernel/talosHarness.mjs';
import { avviaSessione } from '../src/agent-service.mjs';
import { rapportoConsumo } from '../src/rapporto-consumo.mjs';
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs';

const attrezzo = (name, description = 'd') => ({ type: 'function', function: { name, description, parameters: { type: 'object' } } });
const imp = (attrezzi) => improntaDellaRichiesta({ modello: 'm', messaggi: [{ role: 'user', content: 'ciao' }], attrezzi });

test('CACHE-STRUMENTI-029-01 — la differenza: nomi tolti e aggiunti, primo attrezzo col testo cambiato con le impronte brevi', () => {
  const prima = imp([attrezzo('leggi'), attrezzo('view_image'), attrezzo('cerca')]);
  assert.equal(prima.impronteAttrezzi.length, 3);
  assert.match(prima.impronteAttrezzi[0], /^[0-9a-f]{12}$/u);
  assert.equal(differenzaDegliAttrezzi(prima, imp([attrezzo('leggi'), attrezzo('view_image'), attrezzo('cerca')])), null, 'stesso elenco: niente');
  assert.deepEqual(differenzaDegliAttrezzi(prima, imp([attrezzo('leggi'), attrezzo('cerca'), attrezzo('aiuto')])),
    { tolti: ['view_image'], aggiunti: ['aiuto'], cambiato: null });
  const d = differenzaDegliAttrezzi(prima, imp([attrezzo('leggi'), attrezzo('view_image', 'altro'), attrezzo('cerca', 'altro')]));
  assert.deepEqual(d.tolti, []);
  assert.equal(d.cambiato.nome, 'view_image', 'il PRIMO cambiato, nell ordine inviato');
  assert.equal(d.cambiato.prima, prima.impronteAttrezzi[1]);
  assert.notEqual(d.cambiato.dopo, d.cambiato.prima);
  assert.doesNotMatch(JSON.stringify(d), /altro/u, 'mai il testo degli attrezzi');
  assert.deepEqual(differenzaDegliAttrezzi(prima, imp([attrezzo('cerca'), attrezzo('leggi'), attrezzo('view_image')])),
    { tolti: [], aggiunti: [], cambiato: null, ordineCambiato: true });
  const vecchio = { ...prima }; delete vecchio.impronteAttrezzi;
  assert.deepEqual(differenzaDegliAttrezzi(vecchio, imp([attrezzo('leggi', 'x')])), { tolti: ['view_image', 'cerca'], aggiunti: [], cambiato: null }, 'stato senza impronte');
});

function fornitore() {
  return async () => Response.json({ choices: [{ message: { role: 'assistant', content: 'fatto' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 5_000, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 0 } } });
}
async function giro(t, opzioni) {
  const cartella = mkdtempSync(join(tmpdir(), 'talos-cache-029-'));
  t.after(() => rimuoviCartellaDiProva(cartella));
  const eventi = [];
  const esito = await talosLavora({ cartella, task: { consegna: 'ciao' }, modello: 'z-ai/glm-5.3-flash', chiave: 'k',
    onGiro: (e) => { if (e?.tipo === 'cache-ricominciata') eventi.push(e); }, fetchDiRete: fornitore(), ...opzioni });
  return { esito, eventi };
}

test('CACHE-STRUMENTI-029-02 — dal giro vero: l evento «attrezzi» del giro dopo porta il nome tolto e quello cambiato', async (t) => {
  const primo = await giro(t, {});
  const stato = primo.esito.statoCache;
  assert.ok(Array.isArray(stato?.impronteAttrezzi) && stato.impronteAttrezzi.length === stato.nomiAttrezzi.length, 'le impronte escono col giro');
  const finto = { ...stato, attrezzi: 'diverso', nomiAttrezzi: [...stato.nomiAttrezzi, 'view_image'], impronteAttrezzi: ['000000000000', ...stato.impronteAttrezzi.slice(1), 'aaaaaaaaaaaa'] };
  const secondo = await giro(t, { statoCachePrecedente: finto, messaggiIniziali: [...primo.esito.messaggiFinali, { role: 'user', content: 'ancora' }] });
  assert.equal(secondo.eventi[0]?.motivo, 'attrezzi');
  assert.deepEqual(secondo.eventi[0]?.attrezziCambiati?.tolti, ['view_image']);
  assert.deepEqual(secondo.eventi[0]?.attrezziCambiati?.cambiato, { nome: stato.nomiAttrezzi[0], prima: '000000000000', dopo: stato.impronteAttrezzi[0] });
});

test('CACHE-STRUMENTI-029-03 — il servizio inoltra `attrezziCambiati` nel CUSTOM talos.cache-ricominciata', async () => {
  const eventi = [];
  const diff = { tolti: ['view_image'], aggiunti: [], cambiato: null };
  await avviaSessione({ cartella: '/tmp/x', task: { consegna: 'prova' }, modello: 'm', chiave: 'k', onEvento: (e) => { eventi.push(e); },
    talosLavoraFn: async (input) => {
      input.onGiro?.({ giro: 1, tipo: 'cache-ricominciata', motivo: 'attrezzi', tokenDaRileggere: 7_000, attrezziCambiati: diff, at: '2026-12-16T20:00:00.000Z' });
      return { comeFinita: 'concluso', detto: 'fatto', messaggiFinali: [] };
    } });
  const custom = eventi.find((e) => e.type === 'CUSTOM' && e.name === 'talos.cache-ricominciata');
  assert.deepEqual(custom?.value?.attrezziCambiati, diff);
});

let seq = 0;
const T0 = 1_800_000_000_000;
const corpo = (diversi = {}) => ({ sistema: 'aaa', strumenti: 'ddd', abilita: 'eee', modello: 'fff', ...diversi });
const chiamata = (letti, impronte, alle) => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++seq,
  value: { tipo: 'consumo-fornitore', provider: 'anthropic', model: 'm', costoDichiarato: null, esito: 'completato', impronte, alle,
    usage: { prompt_tokens: 10_000, completion_tokens: 1, cache_read_input_tokens: letti, cache_creation_input_tokens: letti ? 0 : 10_000 } } });
const nucleo = (motivo, attrezziCambiati) => ({ type: 'CUSTOM', name: 'talos.cache-ricominciata', _sequenza: ++seq,
  value: { schema: 'talos.cache-ricominciata.v1', motivo, ...(attrezziCambiati ? { attrezziCambiati } : {}) } });
const rottura = (impAdesso, ...dopo) => rapportoConsumo([chiamata(9_000, corpo(), T0), chiamata(0, impAdesso, T0 + 60_000), ...dopo]).rotture;

test('CACHE-STRUMENTI-029-04 — falso allarme: corpo con gli stessi strumenti, o attrezzo solo caricato, non è «strumenti»', () => {
  assert.deepEqual(rottura(corpo(), nucleo('attrezzi')).map((r) => r.causa), [['persa-dal-fornitore']], 'corpo uguale: si stima dal corpo');
  assert.deepEqual(rottura(corpo({ sistema: 'X' }), nucleo('attrezzi')).map((r) => r.causa), [['sistema']], 'corpo uguale negli strumenti: il pezzo vero');
  assert.deepEqual(rottura(corpo({ strumenti: 'X' }), nucleo('attrezzi-caricati')).map((r) => r.causa), [['strumenti-caricati']]);
  assert.deepEqual(rottura(corpo(), nucleo('attrezzi-caricati')).map((r) => r.causa), [['strumenti-caricati']]);
  assert.deepEqual(rottura(corpo({ strumenti: 'X' }), nucleo('attrezzi')).map((r) => r.causa), [['strumenti']], 'cambiati davvero: resta «strumenti»');
  assert.deepEqual(rottura(undefined, nucleo('attrezzi')).map((r) => r.causa), [['strumenti']], 'senza impronte del corpo vale il nucleo');
});

test('CACHE-STRUMENTI-029-05 — la rottura porta i nomi del nucleo (solo nomi e impronte), fino all API del consumo', () => {
  const diff = { tolti: ['view_image'], aggiunti: ['aiuto', 7], cambiato: { nome: 'leggi', prima: 'aaaaaaaaaaaa', dopo: 'bbbbbbbbbbbb', testo: 'segreto' }, extra: 'x' };
  const [r] = rottura(corpo({ strumenti: 'X' }), nucleo('attrezzi', diff));
  assert.deepEqual(r.attrezziCambiati, { tolti: ['view_image'], aggiunti: ['aiuto'], cambiato: { nome: 'leggi', prima: 'aaaaaaaaaaaa', dopo: 'bbbbbbbbbbbb' } });
  const [s] = rottura(corpo({ strumenti: 'X' }), nucleo('attrezzi'));
  assert.equal('attrezziCambiati' in s, false, 'senza dati niente campo');
});
