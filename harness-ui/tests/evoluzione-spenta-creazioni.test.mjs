/*
 * Revisione della fusione 029, punto 4 (16/12/2026): a Evolution spenta (nessun ospite `onCreazioniFn`) una chiamata a `creations`
 * che arriva dalla storia o dalla memoria del modello deve avere la risposta di prima della fusione, la stessa di ogni nome che
 * il nucleo non conosce. Il messaggio nuovo («is not available in this session») vale solo a Evolution accesa (sotto-agente).
 * Nucleo vero (`talosLavora`) con una rete finta, come `browser-201-nucleo.test.mjs`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { talosLavora } from '../src/kernel/talosHarness.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const chiama = (id, nome, argomenti = {}) => ({ id, type: 'function', function: { name: nome, arguments: JSON.stringify(argomenti) } })

async function giro(t, risposte, extra = {}) {
    const c = mkdtempSync(join(tmpdir(), 'talos-evo-spenta-cr-'))
    t.after(() => rimuoviCartellaDiProva(c))
    let n = 0
    const r = await talosLavora({
        cartella: c, task: { consegna: 'list my creations' }, modello: 'x', chiave: 'y',
        fetchDiRete: async () => {
            const prossima = risposte[n++]
            const message = prossima ? { role: 'assistant', content: null, tool_calls: [prossima] } : { role: 'assistant', content: 'fatto' }
            return { ok: true, status: 200, text: async () => '', json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }
        },
        chiediApprovazioneFn: async () => true,
        ...extra,
    })
    return (id) => r.messaggiFinali.find((m) => m.tool_call_id === id)?.content ?? ''
}

test('EVV-CR-01 Evolution off: a creations call gets the pre-merge answer for an unknown name, never the new message', async (t) => {
    const esito = await giro(t, [chiama('c1', 'creations', { action: 'list' }), chiama('c2', 'nome_che_non_esiste', { action: 'list' })])
    assert.equal(esito('c2'), 'unknown tool: nome_che_non_esiste', 'the reference: an unknown name')
    assert.equal(esito('c1'), 'unknown tool: creations')
})

test('EVV-CR-02 Evolution on: the host answers, a sub-agent gets «not available»', async (t) => {
    const viste = []
    const onCreazioniFn = async (dati) => { viste.push(dati.action); return { ok: true, testo: 'no creations yet' } }
    const esito = await giro(t, [chiama('c1', 'creations', { action: 'list' })], { onCreazioniFn })
    assert.deepEqual(viste, ['list'])
    assert.equal(esito('c1'), 'no creations yet')
    const figlio = await giro(t, [chiama('c2', 'creations', { action: 'list' })], { onCreazioniFn, agentRole: 'child' })
    assert.equal(figlio('c2'), 'creations is not available in this session.')
    assert.deepEqual(viste, ['list'], 'the sub-agent never reaches the host')
})
