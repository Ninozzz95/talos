/* Riga 196, giro 17. LISTE CHIUSE IN POSITIVO (ambiente, git, python -m, programma dallo stdin): passa senza domanda solo un comando che
 * combacia per intero con un modello ancorato; tutto il resto chiede. I casi sono DATI in fixtures/pavimento-196-casi.json:
 * il classificatore li legge come testo, nessun comando viene eseguito. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as p from '../src/kernel/pavimento-comandi.mjs'

const CASI = JSON.parse(readFileSync(new URL('./fixtures/pavimento-196-casi.json', import.meta.url), 'utf8')).giro17
const chiede = (c) => assert.notEqual(p.bloccoDelPavimento(c), null, JSON.stringify(c))
const passa = (c) => assert.equal(p.bloccoDelPavimento(c), null, JSON.stringify(c))

for (const [chiave, g] of Object.entries(CASI)) {
    test(`196 ${chiave} ${g._nota ?? ''}`.trim(), () => {
        assert.ok(g.chiede.length > 0 && g.passa.length > 0, chiave)
        for (const c of g.chiede) chiede(c)
        for (const t of g.rifiuto ?? []) assert.equal(p.bloccoDelPavimento(t)?.tipo, 'senza-recupero', JSON.stringify(t))
        for (const c of g.passa) passa(c)
        // Coerenza fra shell: il comando PowerShell e il suo gemello delle altre shell hanno la stessa risposta.
        for (const [a, b] of g.uguali ?? []) assert.equal(p.bloccoDelPavimento(a)?.tipo ?? null, p.bloccoDelPavimento(b)?.tipo ?? null, JSON.stringify(a))
    })
}
