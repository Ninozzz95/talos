// Cura 029 (vivo sul 4174, 16/12): dietro una rottura per «strumenti» si dicono i NOMI (quelli che vede il modello), mai le impronte.
// Forma vera presa da C:/T/cu-sb/ag-4174-vivo/consumo.json (rotture[].attrezziCambiati).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as modulo from '../src/rapporto-consumo.mjs';

const { righeRapportoConsumo } = modulo;
const rottura = (attrezziCambiati) => ({ causa: ['strumenti'], tokenPersi: 11_008, ...(attrezziCambiati ? { attrezziCambiati } : {}) });
const VIVO = [
  rottura({ tolti: [], aggiunti: [], cambiato: { nome: 'delega_sottotask', prima: 'b95da4652c64', dopo: 'f25b35426c28' } }),
  rottura({ tolti: [], aggiunti: [], cambiato: { nome: 'delega_sottotask', prima: 'f25b35426c28', dopo: 'ab5fda33ee78' } }),
  rottura({ tolti: [], aggiunti: ['scrivi', 'prova', 'shell', 'document_create', 'memory_write', 'research_start', 'file_edit'], cambiato: { nome: 'delega_sottotask', prima: 'ab5fda33ee78', dopo: '13e3bd89d55f' } }),
];
const rapporto = (rotture) => ({ chiamate: 8, totali: { nonInCache: 1, cacheLetta: 1, cacheScritta: 0, usciti: 1 }, tassoCache: 0.4, peso: { totale: 1, fonte: 'stima' }, rotture, consigli: [] });

test('ATTREZZI-NOMI: le rotture del vivo dicono lo strumento cambiato e i primi aggiunti, poi il conto; mai le impronte', () => {
  assert.equal(typeof modulo.attrezziDelleRotture, 'function', 'manca attrezziDelleRotture');
  const a = modulo.attrezziDelleRotture(VIVO);
  assert.deepEqual(a.cambiati, { nomi: ['delega_sottotask'], altri: 0 }, 'un nome solo anche se cambia tre volte');
  assert.deepEqual(a.aggiunti, { nomi: ['scrivi', 'prova', 'shell'], altri: 4 });
  assert.deepEqual(a.tolti, { nomi: [], altri: 0 });
  const righe = righeRapportoConsumo(rapporto(VIVO));
  const riga = righe.find((x) => x.startsWith('Tools behind the breaks:'));
  assert.equal(riga, 'Tools behind the breaks: changed delega_sottotask; added scrivi, prova, shell and 4 more', righe.join('\n'));
  for (const impronta of ['b95da4652c64', 'f25b35426c28', 'ab5fda33ee78', '13e3bd89d55f']) assert.ok(!righe.join('\n').includes(impronta), impronta);
  // la riga delle rotture resta com era (la CLI la legge per inizio)
  assert.ok(righe.includes('Cache breaks: 3 (tools)'), righe.join('\n'));
});

test('ATTREZZI-NOMI AL CONTRARIO: senza nomi nessuna riga; i tolti e due nomi si dicono interi; robusto alla forma sporca', () => {
  assert.ok(!righeRapportoConsumo(rapporto([rottura(null)])).some((x) => x.startsWith('Tools behind')));
  assert.ok(!righeRapportoConsumo(rapporto([rottura({ tolti: [], aggiunti: [], cambiato: null, ordineCambiato: true })])).some((x) => x.startsWith('Tools behind')));
  const righe = righeRapportoConsumo(rapporto([rottura({ tolti: ['web_fetch', 'shell'], aggiunti: [7, null, 'x'], cambiato: { nome: 42 } })]));
  assert.ok(righe.includes('Tools behind the breaks: added x; removed web_fetch and shell'), righe.join('\n'));
  const a = modulo.attrezziDelleRotture([rottura({ tolti: ['a', 'b', 'c'], aggiunti: [], cambiato: null })]);
  assert.deepEqual(a.tolti, { nomi: ['a', 'b', 'c'], altri: 0 }, 'tre nomi stanno interi, nessun «and 0 more»');
  assert.deepEqual(modulo.attrezziDelleRotture(undefined).cambiati, { nomi: [], altri: 0 });
});
