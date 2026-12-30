// Cura 029 (chat «ciao-27», righe 2-3 della segnalazione): il nucleo diceva «compattazione» 26 volte, i riassunti veri erano 2.
// Una storia gia inviata riscritta SENZA un riassunto nuovo (uscite accorciate, giri tolti) ha un motivo suo: «storia-riscritta».
// Il rapporto di consumo la conta come causa a parte, con la sua frase inglese per la CLI.
import test from 'node:test'
import assert from 'node:assert/strict'
import { motivoDellaCacheRicominciata } from '../src/kernel/talosHarness.mjs'
import { rapportoConsumo, NOMI_DELLE_CAUSE, righeRapportoConsumo } from '../src/rapporto-consumo.mjs'

const imp = (messaggi, { sistema = 's1', riassunti = [] } = {}) => ({ modello: 'm', attrezzi: 'a', nomiAttrezzi: [], sistema, messaggi, riassunti })

test('STORIA-RISCRITTA-01 — storia riscritta, testa uguale, nessun riassunto nuovo: «storia-riscritta», mai «compattazione»', () => {
  assert.equal(motivoDellaCacheRicominciata(imp(['u1', 't1', 'r1']), imp(['u1', 't1', 'r1-accorciata', 'u2'])), 'storia-riscritta')
  assert.equal(motivoDellaCacheRicominciata(imp(['u1', 'a1', 'u2']), imp(['u1', 'u3'])), 'storia-riscritta', 'un giro tolto')
})

test('STORIA-RISCRITTA-02 — con un riassunto NUOVO resta «compattazione»; un riassunto vecchio non basta', () => {
  assert.equal(motivoDellaCacheRicominciata(imp(['u1', 'a1', 'u2']), imp(['R', 'u2'], { riassunti: ['R'] })), 'compattazione')
  assert.equal(motivoDellaCacheRicominciata(imp(['u1', 'a1', 'u2']), imp(['R', 'u2'], { sistema: 's2', riassunti: ['R'] })), 'compattazione', 'testa cambiata col riassunto')
  assert.equal(motivoDellaCacheRicominciata(imp(['R', 'u1', 't1']), imp(['R', 'u1', 't1c'], { riassunti: ['R'] })), 'storia-riscritta', 'il riassunto c era gia')
  assert.equal(motivoDellaCacheRicominciata(imp(['u1', 't1']), imp(['u1', 't1c'], { sistema: 's2' })), 'sistema', 'testa cambiata senza riassunto: come prima')
})

let seq = 0
const T0 = 1_800_000_000_000
const improntePrefisso = { sistema: 'aaa', istruzioni: 'bbb', memoria: 'ccc', strumenti: 'ddd', abilita: 'eee', modello: 'fff' }
const consumo = (letti, scritti, alle) => ({ type: 'CUSTOM', name: 'consumo-fornitore', _sequenza: ++seq,
  value: { tipo: 'consumo-fornitore', provider: 'anthropic', model: 'm', costoDichiarato: null, esito: 'completato', impronte: improntePrefisso, alle,
    usage: { prompt_tokens: 10_000, completion_tokens: 10, cache_read_input_tokens: letti, cache_creation_input_tokens: scritti } } })
const nucleo = (motivo) => ({ type: 'CUSTOM', name: 'talos.cache-ricominciata', _sequenza: ++seq, value: { schema: 'talos.cache-ricominciata.v1', motivo } })

test('STORIA-RISCRITTA-03 — il rapporto di consumo la conta a parte, col suo nome e la sua frase inglese', () => {
  const r = rapportoConsumo([consumo(0, 9_000, T0), consumo(9_000, 0, T0 + 1_000), consumo(0, 9_500, T0 + 2_000), nucleo('storia-riscritta')])
  assert.deepEqual(r.rotture.map((x) => x.causa), [['storia-riscritta']])
  assert.equal(NOMI_DELLE_CAUSE['storia-riscritta'], 'history rewritten without a summary')
  const righe = righeRapportoConsumo(r).join('\n')
  assert.doesNotMatch(righe, /storia-riscritta|compaction/u, righe)
})
