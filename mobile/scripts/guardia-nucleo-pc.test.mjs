import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { RIFERIMENTO, guardia, leggiRiferimento } from './guardia-nucleo-pc.mjs'

/**
 * ⛔ Riga 28: l'uscita del telefono si ferma se il suo nucleo non ha gli stessi byte del PC uscito (impronte, non commit).
 * Rossa con un nucleo diverso (un file cambiato in una COPIA) e con un riferimento finto; verde sulla testa.
 */
const DEPOSITO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ELENCO = JSON.parse(readFileSync(join(DEPOSITO, 'harness-ui/scripts/cancello/nucleo-condiviso.json'), 'utf8'))
const commit = leggiRiferimento(readFileSync(RIFERIMENTO, 'utf8')).commit
const { pubblico } = leggiRiferimento(readFileSync(RIFERIMENTO, 'utf8'))
const presente = [commit, pubblico].some((c) => c && spawnSync('git', ['-C', DEPOSITO, 'cat-file', '-e', `${c}^{commit}`]).status === 0)
const privato = spawnSync('git', ['-C', DEPOSITO, 'cat-file', '-e', `${commit}^{commit}`]).status === 0
const WORKFLOW = join(DEPOSITO, '.github/workflows/release.yml')
const senzaPc = presente ? false : `né il commit del PC uscito ${commit.slice(0, 9)} né quello pubblico sono in questo deposito (checkout corto?)`
const senzaPrivato = privato ? false : `il commit privato ${commit.slice(0, 9)} non è qui (deposito pubblico)`

function copiaDelNucleo(t) {
    const radice = mkdtempSync(join(tmpdir(), 'nucleo-telefono-'))
    t.after(() => rmSync(radice, { recursive: true, force: true }))
    for (const p of [...ELENCO.cartelle, ...ELENCO.file]) {
        mkdirSync(dirname(join(radice, p)), { recursive: true })
        cpSync(join(DEPOSITO, p), join(radice, p), { recursive: true, filter: (s) => !s.split(/[\\/]/u).includes('node_modules') })
    }
    return radice
}

/*
 * GN-09a/b della 0.1.52 tolte col passaggio al nucleo del PC 0.2.6 uscito (telefono 0.1.52, giudice v3112 e v3238): le 6 righe con
 *   fonte git:4d41edc14 in nucleo-eccezioni.json sono scadute e tolte, e con loro la prova che le fissava.
 * GN-09 qui sotto è un'altra prova (linea 0.1.53, riga 281): fissa l'UNICA eccezione rimasta al telefono, il registro dei fornitori
 *   scusato a impronta (decisione owner 08/12 16:40). Finché quella riga c'è, la prova serve: un byte diverso o un altro file rosso.
 */

describe('guardia del nucleo del PC uscito (riga 28)', () => {
    it('GN-01 il riferimento è uno solo, versionato, col commit intero del PC 0.2.6', () => {
        assert.equal(commit, 'dcf38bf9b0502fb5918f69c4e167367d18be4ae6')
        assert.throws(() => leggiRiferimento(JSON.stringify({ schema: 'talos.nucleo-del-pc-uscito.v1', commit: '4cc08aa10' })), /commit/u)
    })

    it('GN-02 verde: la testa ha il nucleo del PC uscito', { skip: senzaPc }, () => {
        const e = guardia()
        assert.equal(e.codice, 0, e.testo)
        assert.match(e.testo, /0 diversi · 0 assenti/u)
    })

    it('GN-03 rossa: un file del nucleo cambiato in una copia ferma l\'uscita', { skip: senzaPc }, (t) => {
        const copia = copiaDelNucleo(t)
        assert.equal(guardia({ telefono: copia }).codice, 0, 'la copia intatta deve passare, altrimenti la prova non prova niente')
        appendFileSync(join(copia, 'harness-ui/server.mjs'), '\n// un byte in più\n')
        const e = guardia({ telefono: copia })
        assert.equal(e.codice, 1, e.testo)
        assert.match(e.testo, /DIVERSO {2}harness-ui\/server\.mjs/u)
    })

    it('GN-09 rossa: l\'eccezione del registro (decisione owner 08/12 16:40) scusa solo quei byte; un altro file o un altro byte del registro ferma l\'uscita', { skip: senzaPc }, (t) => {
        const copia = copiaDelNucleo(t)
        assert.equal(guardia({ telefono: copia }).codice, 0, 'la copia intatta deve passare, altrimenti la prova non prova niente')
        appendFileSync(join(copia, 'harness-ui', 'src', 'provider-registry.mjs'), '\n// un byte in più\n')
        const e = guardia({ telefono: copia })
        assert.equal(e.codice, 1, e.testo)
        assert.match(e.testo, /DIVERSO {2}harness-ui\/src\/provider-registry\.mjs/u)
        const altra = copiaDelNucleo(t)
        appendFileSync(join(altra, 'harness-ui', 'src', 'agent-service.mjs'), '\n// un byte in più\n')
        const d = guardia({ telefono: altra })
        assert.equal(d.codice, 1, d.testo)
        assert.match(d.testo, /DIVERSO {2}harness-ui\/src\/agent-service\.mjs/u)
        assert.doesNotMatch(d.testo, /provider-registry/u)
    })

    it('GN-04 rossa: un riferimento finto o rotto ferma l\'uscita', (t) => {
        const cartella = mkdtempSync(join(tmpdir(), 'riferimento-pc-'))
        t.after(() => rmSync(cartella, { recursive: true, force: true }))
        const finto = join(cartella, 'finto.json')
        writeFileSync(finto, JSON.stringify({ schema: 'talos.nucleo-del-pc-uscito.v1', commit: '0'.repeat(40) }))
        assert.equal(guardia({ riferimento: finto }).codice, 2)
        writeFileSync(finto, '{"commit": "4cc08aa10"}')
        assert.match(guardia({ riferimento: finto }).testo, /riferimento non valido/u)
    })

    it('GN-05 la release chiama la guardia accanto a r4, col deposito intero (il commit del PC deve esserci)', { skip: !existsSync(WORKFLOW) && 'release.yml non c\'è in questa cartella' }, () => {
        const testo = readFileSync(WORKFLOW, 'utf8')
        const r4 = testo.indexOf('node scripts/r4-mobile/verifica-r4-nell-apk.mjs')
        const passo = testo.indexOf('node scripts/guardia-nucleo-pc.mjs')
        const manifesto = testo.indexOf("name: ⛔ manifesto firmato dell'aggiornamento automatico")
        assert.ok(r4 > 0 && passo > r4 && passo < manifesto, 'il passo della guardia sta subito dopo verifica-r4-nell-apk e prima del manifesto')
        const checkout = testo.lastIndexOf('uses: actions/checkout@', r4)
        assert.match(testo.slice(checkout, checkout + 300), /fetch-depth: 0/u, 'senza fetch-depth: 0 il commit del PC non c\'è e la guardia esce 2')
    })

    it('GN-07 il commit pubblico del PC 0.2.6 ha lo stesso nucleo del commit privato (così vale come riferimento nel deposito pubblico)', { skip: senzaPrivato }, () => {
        const r = leggiRiferimento(readFileSync(RIFERIMENTO, 'utf8'))
        assert.equal(r.pubblico, '9347c1f6ad51bb2c8d91d86d88ea437d654f15fe')
        if (spawnSync('git', ['-C', DEPOSITO, 'cat-file', '-e', `${r.pubblico}^{commit}`]).status !== 0) return
        const e = spawnSync(process.execPath, [join(DEPOSITO, 'harness-ui/scripts/cancello/impronte-nucleo.mjs'), '--pc', `git:${r.commit}`, '--cli', `git:${r.commit}`, '--telefono', `git:${r.pubblico}`, '--deposito', DEPOSITO], { encoding: 'utf8' })
        assert.equal(e.status, 0, e.stdout + e.stderr)
    })

    it('GN-08 nel deposito pubblico il commit privato non c\'è: vale il commit pubblico, non «riferimento sbagliato»', { skip: senzaPrivato || (spawnSync('git', ['-C', DEPOSITO, 'cat-file', '-e', `${pubblico}^{commit}`]).status !== 0 && 'commit pubblico assente') }, (t) => {
        const cartella = mkdtempSync(join(tmpdir(), 'riferimento-pc-'))
        t.after(() => rmSync(cartella, { recursive: true, force: true }))
        const solo = join(cartella, 'pubblico.json')
        const { pubblico } = leggiRiferimento(readFileSync(RIFERIMENTO, 'utf8'))
        writeFileSync(solo, JSON.stringify({ schema: 'talos.nucleo-del-pc-uscito.v1', commit: '0'.repeat(40), pubblico }))
        const e = guardia({ riferimento: solo })
        assert.equal(e.codice, 0, e.testo)
        writeFileSync(solo, JSON.stringify({ schema: 'talos.nucleo-del-pc-uscito.v1', commit: '0'.repeat(40), pubblico: '1'.repeat(40) }))
        const d = guardia({ riferimento: solo })
        assert.equal(d.codice, 2, d.testo)
        assert.match(d.testo, /0000000|1111111/u, 'il messaggio nomina i commit cercati')
        assert.throws(() => leggiRiferimento(JSON.stringify({ schema: 'talos.nucleo-del-pc-uscito.v1', commit: '0'.repeat(40), pubblico: '16b736f9' })), /pubblico/u)
    })

    it('GN-06 rossa dalla riga di comando, come la lancia la release: nucleo diverso ⇒ uscita 1', { skip: senzaPc }, (t) => {
        const copia = copiaDelNucleo(t)
        appendFileSync(join(copia, 'harness-ui/server.mjs'), '\n// un byte in più\n')
        const e = spawnSync(process.execPath, [join(DEPOSITO, 'mobile/scripts/guardia-nucleo-pc.mjs'), '--telefono', copia], { encoding: 'utf8' })
        assert.equal(e.status, 1, e.stderr)
        assert.match(e.stderr, /niente uscita/u)
    })
})
