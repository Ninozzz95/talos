/* Riga 196, giro 15. La regola ROVESCIATA: sed, awk, vim, git -c, start e iex passano senza domanda solo dentro un
 * sottoinsieme letterale stretto; tutto il resto chiede. G16: i testi di shell sono DATI in fixtures/pavimento-196-casi.json
 * (nessun comando viene eseguito); dal giro 16 sed e awk seguono la lista chiusa dei modelli ancorati. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as p from '../src/kernel/pavimento-comandi.mjs'

const CASI = JSON.parse(readFileSync(new URL('./fixtures/pavimento-196-casi.json', import.meta.url), 'utf8')).giro15
const chiede = (c) => assert.notEqual(p.bloccoDelPavimento(c), null, JSON.stringify(c))
const passa = (c) => assert.equal(p.bloccoDelPavimento(c), null, JSON.stringify(c))
const tipo = (c) => p.bloccoDelPavimento(c)?.tipo ?? null
const TITOLI = {
    'G15-1': '196 G15-1 vim: le 6 forme del padre chiedono, il sottoinsieme passa',
    'G15-2': '196 G15-2 PowerShell: Remove-Item come rm, dischi ovunque nella riga, nome di modulo e dot-sourcing',
    'G15-3': '196 G15-3 interpreti: codice non fisso fuori dalla testa chiede',
    'G15-4': '196 G15-4 sed, awk, git: il sottoinsieme rovesciato',
    'G15-5': '196 G15-5 mutanti vivi del giro 14: M06, M09, M11, M13, M15, M17',
}
for (const [chiave, titolo] of Object.entries(TITOLI)) {
    test(titolo, () => {
        const g = CASI[chiave]
        assert.ok(g && g.chiede.length > 0, chiave)
        for (const c of g.chiede) chiede(c)
        for (const c of g.chiede_dal_giro16 ?? []) chiede(c)
        // Stessa risposta di rm: la cartella del progetto passa, la radice è un rifiuto.
        for (const [a, b] of g.uguali ?? []) assert.equal(tipo(a), tipo(b), a)
        for (const c of g.passa) passa(c)
    })
}
