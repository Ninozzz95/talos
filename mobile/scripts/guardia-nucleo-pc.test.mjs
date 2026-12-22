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
 * GN-09 (linea 0.1.53, riga 281) fissava l'eccezione a impronta del registro dei fornitori, con scadenza «uscita del PC 0.2.7».
 *   Scaduta e tolta col nucleo della 0.2.9: ora GN-09 prova il contrario, cioè che un registro rimasto a quei byte ferma la guardia.
 *   Il PC di confronto è HEAD, non mobile/nucleo-del-pc-uscito.json: la prova riguarda l'eccezione e non dipende dal riferimento.
 */
const REGISTRO = 'harness-ui/src/provider-registry.mjs'
const PC_027 = '1c492be874a0cdefc5e0f708a5e30ca3891c1aad'
const git = (...argomenti) => spawnSync('git', ['-C', DEPOSITO, ...argomenti], { maxBuffer: 64 * 1024 * 1024 })
const senzaRegistroVecchio = git('cat-file', '-e', `${PC_027}^{commit}`).status === 0 ? false : `il commit ${PC_027.slice(0, 9)} coi byte che l'eccezione scusava non è in questo deposito`

describe('guardia del nucleo del PC uscito (riga 28)', () => {
    // Niente commit né versione scritti a mano: il riferimento cambia a ogni uscita del PC e la prova diventerebbe rossa per forza.
    // Si controlla che la versione dichiarata sia quella scritta nel sorgente dei commit indicati.
    it('GN-01 il riferimento è uno solo, versionato, col commit intero del PC uscito, e la versione dichiarata è quella dei suoi commit', (t) => {
        const { pc } = leggiRiferimento(readFileSync(RIFERIMENTO, 'utf8'))
        assert.match(commit, /^[0-9a-f]{40}$/u)
        assert.match(pc, /^\d+\.\d+\.\d+$/u)
        for (const [nome, c] of Object.entries({ commit, pubblico })) {
            if (c === undefined) {
                t.diagnostic(`«${nome}» non è scritto nel riferimento: versione non confrontata`)
                continue
            }
            if (git('cat-file', '-e', `${c}^{commit}`).status !== 0) {
                t.diagnostic(`«${nome}» ${c.slice(0, 9)} non è in questo deposito: versione non confrontata`)
                continue
            }
            const pacchetto = git('show', `${c}:harness-ui/desktop/package.json`)
            assert.equal(pacchetto.status, 0, `«${nome}» ${c.slice(0, 9)}: ${pacchetto.stderr}`)
            assert.equal(JSON.parse(pacchetto.stdout.toString()).version, pc, `«${nome}» ${c.slice(0, 9)} non è il PC ${pc}`)
        }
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

    it('GN-09 rossa: nessuna eccezione scusa più il registro dei fornitori; coi byte che l\'eccezione scusava, o con un byte in più, la guardia si ferma', { skip: senzaRegistroVecchio }, (t) => {
        const cartella = mkdtempSync(join(tmpdir(), 'riferimento-testa-'))
        t.after(() => rmSync(cartella, { recursive: true, force: true }))
        const riferimento = join(cartella, 'testa.json')
        writeFileSync(riferimento, JSON.stringify({ schema: 'talos.nucleo-del-pc-uscito.v1', commit: git('rev-parse', 'HEAD').stdout.toString().trim(), pubblicoInAttesa: 'prova GN-09: il PC di confronto è HEAD' }))
        const copia = copiaDelNucleo(t)
        const intatta = guardia({ telefono: copia, riferimento })
        assert.equal(intatta.codice, 0, `la copia intatta deve passare, altrimenti la prova non prova niente: ${intatta.testo}`)
        const registro = readFileSync(join(copia, REGISTRO))
        const vecchio = git('show', `${PC_027}:${REGISTRO}`).stdout
        assert.ok(vecchio.length > 0 && !vecchio.equals(registro), 'i byte vecchi devono essere diversi da quelli di oggi')
        for (const byte of [vecchio, Buffer.concat([registro, Buffer.from('\n// un byte in più\n')])]) {
            writeFileSync(join(copia, REGISTRO), byte)
            const e = guardia({ telefono: copia, riferimento })
            assert.equal(e.codice, 1, e.testo)
            assert.match(e.testo, /DIVERSO {2}harness-ui\/src\/provider-registry\.mjs/u)
        }
    })

    it('GN-04 rossa: un riferimento finto o rotto ferma l\'uscita', (t) => {
        const cartella = mkdtempSync(join(tmpdir(), 'riferimento-pc-'))
        t.after(() => rmSync(cartella, { recursive: true, force: true }))
        const finto = join(cartella, 'finto.json')
        writeFileSync(finto, JSON.stringify({ schema: 'talos.nucleo-del-pc-uscito.v1', commit: '0'.repeat(40), pubblico: '1'.repeat(40) }))
        assert.equal(guardia({ riferimento: finto }).codice, 2)
        assert.match(guardia({ riferimento: finto }).testo, /non è in questo deposito/u)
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

    it('GN-07 il commit pubblico del PC uscito, se scritto, ha lo stesso nucleo del commit privato (così vale come riferimento nel deposito pubblico)', { skip: senzaPrivato }, () => {
        const r = leggiRiferimento(readFileSync(RIFERIMENTO, 'utf8'))
        if (r.pubblico === undefined) {
            assert.ok(r.pubblicoInAttesa.includes(r.pc), `senza «pubblico» il riferimento dice in chiaro che il commit pubblico del PC ${r.pc} è in attesa`)
            return
        }
        if (spawnSync('git', ['-C', DEPOSITO, 'cat-file', '-e', `${r.pubblico}^{commit}`]).status !== 0) return
        const e = spawnSync(process.execPath, [join(DEPOSITO, 'harness-ui/scripts/cancello/impronte-nucleo.mjs'), '--pc', `git:${r.commit}`, '--cli', `git:${r.commit}`, '--telefono', `git:${r.pubblico}`, '--deposito', DEPOSITO], { encoding: 'utf8' })
        assert.equal(e.status, 0, e.stdout + e.stderr)
    })

    it('GN-08 nel deposito pubblico il commit privato non c\'è: vale il commit pubblico, non «riferimento sbagliato»', { skip: senzaPrivato || (!pubblico && 'commit pubblico in attesa (pubblicoInAttesa)') || (spawnSync('git', ['-C', DEPOSITO, 'cat-file', '-e', `${pubblico}^{commit}`]).status !== 0 && 'commit pubblico assente') }, (t) => {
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

    it('GN-10 commit pubblico in attesa: dichiarato in chiaro, mai finto; senza il commit privato la guardia esce 2 e lo dice', (t) => {
        const cartella = mkdtempSync(join(tmpdir(), 'riferimento-pc-'))
        t.after(() => rmSync(cartella, { recursive: true, force: true }))
        const base = { schema: 'talos.nucleo-del-pc-uscito.v1', pc: '0.2.7', commit: '0'.repeat(40) }
        const attesa = join(cartella, 'attesa.json')
        writeFileSync(attesa, JSON.stringify({ ...base, pubblicoInAttesa: 'il PC 0.2.7 non è ancora nel deposito pubblico' }))
        const e = guardia({ riferimento: attesa })
        assert.equal(e.codice, 2, e.testo)
        assert.match(e.testo, /0000000.*commit pubblico del PC 0\.2\.7 ancora in attesa/u)
        assert.throws(() => leggiRiferimento(JSON.stringify(base)), /uno solo/u, 'né «pubblico» né «pubblicoInAttesa»: riferimento rotto')
        assert.throws(() => leggiRiferimento(JSON.stringify({ ...base, pubblico: '1'.repeat(40), pubblicoInAttesa: 'x' })), /uno solo/u, 'entrambi: riferimento rotto')
        assert.throws(() => leggiRiferimento(JSON.stringify({ ...base, pubblicoInAttesa: '  ' })), /pubblicoInAttesa/u)
        assert.throws(() => leggiRiferimento(JSON.stringify({ ...base, pubblicoInAttesa: true })), /pubblicoInAttesa/u)
    })

    it('GN-06 rossa dalla riga di comando, come la lancia la release: nucleo diverso ⇒ uscita 1', { skip: senzaPc }, (t) => {
        const copia = copiaDelNucleo(t)
        appendFileSync(join(copia, 'harness-ui/server.mjs'), '\n// un byte in più\n')
        const e = spawnSync(process.execPath, [join(DEPOSITO, 'mobile/scripts/guardia-nucleo-pc.mjs'), '--telefono', copia], { encoding: 'utf8' })
        assert.equal(e.status, 1, e.stderr)
        assert.match(e.stderr, /niente uscita/u)
    })
})
