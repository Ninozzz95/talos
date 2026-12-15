/*
 * ⛔⛔ M8 — le cartelle `uscite/<id>` nello store: se ne vanno con la chat (M8-04), le orfane si potano all'avvio (M8-05), il fork le
 *   copia e la figlia le legge anche dopo che la madre è stata eliminata (M8-13, risposta D1 del giudice: anche pagine-web e incollati).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, linkSync, mkdirSync, readFileSync, readdirSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createSessionRegistry } from '../src/session-registry.mjs'
import {
    attendiScritture, cartellaUsciteDi, cartellaPagineWebDi, cartellaIncollatiDi, eliminaSessionePersistita, potaUsciteOrfane,
} from '../src/session-store.mjs'
import { cartellaDiProva } from './aiuto/cartelle-di-prova.mjs'
import { rimuoviCartellaDiProva } from './aiuto/rimuovi-cartella-di-prova.mjs'

const store = (t, nome) => {
    const c = cartellaDiProva(nome)
    t.after(async () => { await attendiScritture({ cartellaStore: c }).catch(() => {}); rimuoviCartellaDiProva(c) })
    return c
}

test('M8-04: eliminaSessionePersistita toglie uscite/<id> insieme alla chat', async (t) => {
    const s = store(t, 'talos-m8-elimina-')
    writeFileSync(join(s, 'uno.jsonl'), '{}\n')
    mkdirSync(cartellaUsciteDi(s, 'uno'), { recursive: true })
    writeFileSync(join(cartellaUsciteDi(s, 'uno'), 'shell-000000000000.txt'), 'uscita')
    await eliminaSessionePersistita({ cartellaStore: s, sessionId: 'uno' })
    assert.equal(existsSync(cartellaUsciteDi(s, 'uno')), false)
    assert.equal(existsSync(join(s, 'uno.jsonl')), false)
})

test('M8-04-bis: se uscite/<id> non si può togliere, il giornale RESTA e l errore è quello della cancellazione', async (t) => {
    const s = store(t, 'talos-m8-elimina-rm-')
    writeFileSync(join(s, 'uno.jsonl'), '{}\n')
    const rmFn = async (percorso, opzioni) => {
        if (percorso === cartellaUsciteDi(s, 'uno')) throw Object.assign(new Error('occupato'), { code: 'EBUSY' })
        const { rm } = await import('node:fs/promises')
        return rm(percorso, opzioni)
    }
    await assert.rejects(eliminaSessionePersistita({ cartellaStore: s, sessionId: 'uno' }, { rmFn }), (e) => e.code === 'SESSION_STORE_DELETE_FAILED')
    assert.equal(existsSync(join(s, 'uno.jsonl')), true)
})

test('M8-05: orfane — senza .jsonl si tolgono, con .jsonl restano, una giunzione non si segue', async (t) => {
    const s = store(t, 'talos-m8-orfane-')
    const fuori = store(t, 'talos-m8-orfane-fuori-')
    writeFileSync(join(fuori, 'prezioso.txt'), 'resta')
    writeFileSync(join(s, 'viva.jsonl'), '{}\n')
    for (const id of ['viva', 'orfana', 'orfana-con-giunzione', 'non.un.id di chat']) mkdirSync(cartellaUsciteDi(s, id), { recursive: true })
    writeFileSync(join(cartellaUsciteDi(s, 'viva'), 'a.txt'), 'a')
    writeFileSync(join(cartellaUsciteDi(s, 'orfana'), 'b.txt'), 'b')
    symlinkSync(fuori, join(cartellaUsciteDi(s, 'orfana-con-giunzione'), 'dentro'), 'junction')
    symlinkSync(fuori, join(s, 'uscite', 'giunzione-al-posto-della-cartella'), 'junction')
    const tolte = await potaUsciteOrfane(s)
    assert.deepEqual([...tolte].sort(), ['orfana', 'orfana-con-giunzione'])
    assert.equal(existsSync(join(cartellaUsciteDi(s, 'viva'), 'a.txt')), true, 'la chat viva tiene le sue uscite')
    assert.equal(existsSync(cartellaUsciteDi(s, 'orfana')), false)
    assert.equal(existsSync(cartellaUsciteDi(s, 'non.un.id di chat')), true, 'una cartella che non ha il nome di una chat non è nostra: resta')
    assert.equal(readFileSync(join(fuori, 'prezioso.txt'), 'utf8'), 'resta', 'la cartella a cui punta la giunzione non si svuota')
    assert.equal(existsSync(join(s, 'uscite', 'giunzione-al-posto-della-cartella')), true, 'una giunzione al posto della cartella non si segue né si toglie')
    assert.deepEqual(await potaUsciteOrfane(join(s, 'non-esiste')), [], 'store senza uscite: niente da fare, nessun errore')
})

/* ── il registro: la potatura all'avvio e il fork ───────────────────────────────────────────────────────────── */

const SYS = { role: 'system', content: 's' }
const u = (t) => ({ role: 'user', content: t })
const a = (t) => ({ role: 'assistant', content: t })
const passo = () => new Promise((r) => setImmediate(r))
/* Il primo giro della figlia parte DOPO la copia delle cartelle salvate (cura 1, punto 2): si aspetta che compaia, con un tetto */
const attendi = async (condizione, messaggio) => {
    for (let i = 0; i < 400 && !condizione(); i += 1) await new Promise((r) => setTimeout(r, 5))
    assert.ok(condizione(), messaggio)
}

function registroAGiri(cartellaStore, altro = {}) {
    const giri = []
    const registro = createSessionRegistry({
        guardaWorkspaceFn: () => () => {}, cartellaStore, modello: 'm', chiave: 'k', cartellaEsisteFn: () => true,
        preparaEsecuzioneFn: () => ({ cartella: '/tmp/x', comandoProva: 'npm test', task: { id: 'task-vero', consegna: 'c' } }),
        avviaSessioneFn: (input) => {
            let risolvi
            const attesa = new Promise((r) => { risolvi = r })
            const n = giri.length + 1
            giri.push({ input, concludi: (messaggiFinali) => { input.onEvento({ type: 'RunFinished', threadId: 't', runId: `r${n}` }); risolvi({ ok: true, esito: { comeFinita: 'concluso', messaggiFinali } }) } })
            input.onEvento({ type: 'RunStarted', threadId: 't', runId: `r${n}`, input: input.task })
            return attesa
        },
        ...altro,
    })
    return { registro, giri }
}

test('M8-05-registro: il primo ripristino pota le orfane una volta sola', async (t) => {
    const s = store(t, 'talos-m8-pota-avvio-')
    const chiamate = []
    const { registro } = registroAGiri(s, { potaUsciteOrfaneFn: async (c) => { chiamate.push(c) } })
    await registro.ripristina()
    await registro.ripristina()
    assert.deepEqual(chiamate, [s])
})

test('M8-13: il fork copia uscite, pagine web e incollati; la figlia legge il file anche dopo che la madre è eliminata', async (t) => {
    const s = store(t, 'talos-m8-fork-')
    const { registro, giri } = registroAGiri(s)
    const { sessionId: madre } = registro.avvia('task-vero')
    assert.equal(giri[0].input.cartellaUscite, cartellaUsciteDi(s, madre), 'il registro dà alla chat la sua cartella delle uscite')
    mkdirSync(cartellaUsciteDi(s, madre), { recursive: true })
    mkdirSync(cartellaPagineWebDi(s, madre), { recursive: true })
    mkdirSync(cartellaIncollatiDi(s, madre), { recursive: true })
    const fileMadre = join(cartellaUsciteDi(s, madre), 'shell-0123456789ab.txt')
    writeFileSync(fileMadre, 'uscita intera della madre')
    writeFileSync(join(cartellaPagineWebDi(s, madre), 'esempio.com-0123456789.txt'), 'pagina')
    writeFileSync(join(cartellaIncollatiDi(s, madre), 'richiesta-0123456789abcdef.txt'), 'incollato')
    const esito = { role: 'tool', tool_call_id: 'c1', content: `exit 0\n[TALOS saved this output: 1 characters, 1 lines. Shown here: x. Full output: "${fileMadre}". Read …]\n` }
    giri[0].concludi([SYS, u('c'), { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'shell', arguments: '{}' } }] }, esito, a('r1')])
    await passo()
    const fork = registro.forka(madre)
    assert.equal(fork.code, undefined, fork.erroreAvvio)
    const figlia = fork.sessionId
    const fileFiglia = join(cartellaUsciteDi(s, figlia), 'shell-0123456789ab.txt')
    await attendi(() => giri.length === 2, 'il primo giro della figlia parte dopo la copia')
    const ingresso = giri.at(-1).input
    assert.equal(ingresso.cartellaUscite, cartellaUsciteDi(s, figlia))
    const testoDellaStoria = JSON.stringify(ingresso.messaggiIniziali)
    assert.ok(testoDellaStoria.includes(JSON.stringify(fileFiglia).slice(1, -1)), 'la storia della figlia nomina il SUO file')
    assert.ok(!testoDellaStoria.includes(JSON.stringify(fileMadre).slice(1, -1)), 'e non più quello della madre')
    giri.at(-1).concludi([SYS, u('c'), a('r1')])
    await passo()
    await registro.elimina(madre)
    assert.equal(existsSync(cartellaUsciteDi(s, madre)), false, 'la madre se ne va con le sue uscite')
    assert.equal(readFileSync(fileFiglia, 'utf8'), 'uscita intera della madre', 'la figlia legge la sua copia')
    assert.equal(readFileSync(join(cartellaPagineWebDi(s, figlia), 'esempio.com-0123456789.txt'), 'utf8'), 'pagina')
    assert.equal(readFileSync(join(cartellaIncollatiDi(s, figlia), 'richiesta-0123456789abcdef.txt'), 'utf8'), 'incollato')
})

/* ── cura 1, punto 2: la copia del fork copia SOLO file regolari, coi nomi della forma, nei tetti; un guasto si dice e la figlia
   funziona; il primo giro della figlia parte dopo la copia ───────────────────────────────────────────────────────────── */

async function madreConUnGiro(t, nome, altro = {}) {
    const s = store(t, nome)
    const { registro, giri } = registroAGiri(s, altro)
    const { sessionId: madre } = registro.avvia('task-vero')
    for (const c of [cartellaUsciteDi(s, madre), cartellaPagineWebDi(s, madre), cartellaIncollatiDi(s, madre)]) mkdirSync(c, { recursive: true })
    giri[0].concludi([SYS, u('c'), a('r1')])
    await passo()
    return { s, registro, giri, madre }
}

test('M8-13-bis: il fork NON copia collegamenti fissi, giunzioni, sottocartelle, nomi fuori forma né temporanei', async (t) => {
    const { s, registro, giri, madre } = await madreConUnGiro(t, 'talos-m8-fork-filtro-')
    const fuori = store(t, 'talos-m8-fork-filtro-fuori-')
    writeFileSync(join(fuori, 'segreto.txt'), 'segreto di fuori')
    mkdirSync(join(fuori, 'cartella'))
    writeFileSync(join(fuori, 'cartella', 'dentro.txt'), 'dentro')
    const usciteMadre = cartellaUsciteDi(s, madre)
    writeFileSync(join(usciteMadre, 'shell-0123456789ab.txt'), 'buona')
    linkSync(join(fuori, 'segreto.txt'), join(usciteMadre, 'shell-aaaaaaaaaaaa.txt')) // collegamento fisso: nlink 2
    symlinkSync(join(fuori, 'cartella'), join(usciteMadre, 'shell-bbbbbbbbbbbb.txt'), 'junction')
    let simbolico = true // un collegamento simbolico a un file: copyFile lo seguirebbe (serve il privilegio di Windows per crearlo)
    try { symlinkSync(join(fuori, 'segreto.txt'), join(usciteMadre, 'shell-dddddddddddd.txt'), 'file') } catch { simbolico = false }
    if (!simbolico) t.diagnostic('collegamento simbolico a un file non creabile su questa macchina: quella parte non si prova')
    mkdirSync(join(usciteMadre, 'shell-cccccccccccc.txt'))
    writeFileSync(join(usciteMadre, 'shell-cccccccccccc.txt', 'x.txt'), 'sotto')
    writeFileSync(join(usciteMadre, 'ciao.txt'), 'nome fuori forma')
    writeFileSync(join(usciteMadre, '.0b3c5a1e-1111-2222-3333-444455556666.tmp'), 'temporaneo')
    writeFileSync(join(cartellaPagineWebDi(s, madre), 'pagina.txt'), 'nome fuori forma')
    writeFileSync(join(cartellaPagineWebDi(s, madre), 'esempio.com-0123456789.txt'), 'pagina buona')
    writeFileSync(join(cartellaIncollatiDi(s, madre), 'shell-0123456789ab.txt'), 'forma di un altra cartella')
    writeFileSync(join(cartellaIncollatiDi(s, madre), 'richiesta-0123456789abcdef.txt'), 'incollato buono')
    const fork = registro.forka(madre)
    assert.equal(fork.code, undefined, fork.erroreAvvio)
    await attendi(() => giri.length === 2, 'la figlia parte')
    const figlia = fork.sessionId
    assert.deepEqual(readdirSync(cartellaUsciteDi(s, figlia)), ['shell-0123456789ab.txt'], 'solo il file regolare con la forma del kernel')
    assert.deepEqual(readdirSync(cartellaPagineWebDi(s, figlia)), ['esempio.com-0123456789.txt'])
    assert.deepEqual(readdirSync(cartellaIncollatiDi(s, figlia)), ['richiesta-0123456789abcdef.txt'])
    assert.equal(readFileSync(join(fuori, 'segreto.txt'), 'utf8'), 'segreto di fuori')
})

test('M8-13-bis-2: una giunzione AL POSTO di uscite/<madre> non si segue: niente si copia da lì, e lo si dice', async (t) => {
    const avvisi = []
    const originale = console.warn
    console.warn = (...x) => { avvisi.push(x.join(' ')) }
    t.after(() => { console.warn = originale })
    const { s, registro, giri, madre } = await madreConUnGiro(t, 'talos-m8-fork-giunzione-')
    const fuori = store(t, 'talos-m8-fork-giunzione-fuori-')
    writeFileSync(join(fuori, 'shell-0123456789ab.txt'), 'di fuori')
    rimuoviCartellaDiProva(cartellaUsciteDi(s, madre))
    symlinkSync(fuori, cartellaUsciteDi(s, madre), 'junction')
    writeFileSync(join(cartellaIncollatiDi(s, madre), 'richiesta-0123456789abcdef.txt'), 'incollato buono')
    const fork = registro.forka(madre)
    assert.equal(fork.code, undefined, fork.erroreAvvio)
    await attendi(() => giri.length === 2, 'la figlia parte')
    assert.equal(existsSync(cartellaUsciteDi(s, fork.sessionId)), false, 'dalla giunzione non si copia niente')
    assert.deepEqual(readdirSync(cartellaIncollatiDi(s, fork.sessionId)), ['richiesta-0123456789abcdef.txt'])
    assert.ok(avvisi.some((r) => /partial/u.test(r) && /not a plain folder/u.test(r)), `avviso: ${avvisi}`)
})

test('M8-13-ter:il fork salta il file oltre 32 MiB (tetto di serie) e si ferma al tetto totale', async (t) => {
    const { s, registro, giri, madre } = await madreConUnGiro(t, 'talos-m8-fork-tetti-')
    const usciteMadre = cartellaUsciteDi(s, madre)
    writeFileSync(join(usciteMadre, 'shell-dddddddddddd.txt'), '')
    truncateSync(join(usciteMadre, 'shell-dddddddddddd.txt'), 32 * 1024 * 1024 + 1)
    writeFileSync(join(usciteMadre, 'shell-0123456789ab.txt'), 'piccola')
    const fork = registro.forka(madre)
    await attendi(() => giri.length === 2, 'la figlia parte')
    assert.deepEqual(readdirSync(cartellaUsciteDi(s, fork.sessionId)), ['shell-0123456789ab.txt'], 'il file oltre il tetto per file non si copia')
    const piccolo = await madreConUnGiro(t, 'talos-m8-fork-tetto-totale-', { tettiDellaCopiaDelRamo: { perFile: 10, totale: 25 } })
    for (const [nome, testo] of [['shell-000000000001.txt', '0123456789'], ['shell-000000000002.txt', '0123456789'], ['shell-000000000003.txt', '0123456789'],
        ['shell-000000000004.txt', '01234567890']]) writeFileSync(join(cartellaUsciteDi(piccolo.s, piccolo.madre), nome), testo)
    const fork2 = piccolo.registro.forka(piccolo.madre)
    await attendi(() => piccolo.giri.length === 2, 'la figlia parte')
    const copiati = readdirSync(cartellaUsciteDi(piccolo.s, fork2.sessionId))
    assert.equal(copiati.length, 2, `due file da 10 stanno in 25, il terzo no, quello da 11 supera il tetto per file: ${copiati}`)
    assert.ok(!copiati.includes('shell-000000000004.txt'))
})

test('M8-13-quater: un file che non si copia si DICE (copia parziale), gli altri arrivano e la figlia funziona', async (t) => {
    const { copyFile } = await import('node:fs/promises')
    const avvisi = []
    const originale = console.warn
    console.warn = (...x) => { avvisi.push(x.join(' ')) }
    t.after(() => { console.warn = originale })
    const { s, registro, giri, madre } = await madreConUnGiro(t, 'talos-m8-fork-guasto-', {
        copiaFileDelRamoFn: async (da, a, modo) => {
            if (da.endsWith('shell-aaaaaaaaaaaa.txt')) throw Object.assign(new Error('occupato'), { code: 'EBUSY' })
            return copyFile(da, a, modo)
        },
    })
    writeFileSync(join(cartellaUsciteDi(s, madre), 'shell-aaaaaaaaaaaa.txt'), 'bloccata')
    writeFileSync(join(cartellaUsciteDi(s, madre), 'shell-0123456789ab.txt'), 'buona')
    const fork = registro.forka(madre)
    await attendi(() => giri.length === 2, 'la figlia parte anche con una copia parziale')
    assert.deepEqual(readdirSync(cartellaUsciteDi(s, fork.sessionId)), ['shell-0123456789ab.txt'])
    assert.ok(avvisi.some((r) => /partial/u.test(r) && r.includes('shell-aaaaaaaaaaaa.txt') && r.includes('EBUSY')), `avviso della copia parziale: ${avvisi}`)
    giri.at(-1).concludi([SYS, u('c'), a('r2')])
    await passo()
})

test('M8-13-quinquies: il primo giro della figlia parte SOLO a copia finita', async (t) => {
    const { copyFile } = await import('node:fs/promises')
    let sblocca
    const cancello = new Promise((r) => { sblocca = r })
    const { s, registro, giri, madre } = await madreConUnGiro(t, 'talos-m8-fork-attesa-', {
        copiaFileDelRamoFn: async (da, a, modo) => { await cancello; return copyFile(da, a, modo) },
    })
    writeFileSync(join(cartellaUsciteDi(s, madre), 'shell-0123456789ab.txt'), 'buona')
    const fork = registro.forka(madre)
    assert.equal(fork.code, undefined, fork.erroreAvvio)
    for (let i = 0; i < 5; i += 1) await passo()
    assert.equal(giri.length, 1, 'con la copia in corso il giro della figlia non è ancora partito')
    sblocca()
    await attendi(() => giri.length === 2, 'a copia finita il giro parte')
    assert.equal(readFileSync(join(cartellaUsciteDi(s, fork.sessionId), 'shell-0123456789ab.txt'), 'utf8'), 'buona', 'e il file c è già')
})

test('M8-05-ter: la potatura toglie SOLO se il giornale manca davvero (ENOENT); un altro errore la lascia stare', async (t) => {
    const s = store(t, 'talos-m8-orfane-errori-')
    for (const id of ['permesso', 'occupata', 'sparita']) mkdirSync(cartellaUsciteDi(s, id), { recursive: true })
    const accessFn = async (percorso) => {
        const errore = (code) => Object.assign(new Error(code), { code })
        if (percorso.includes('permesso')) throw errore('EPERM')
        if (percorso.includes('occupata')) throw errore('EBUSY')
        throw errore('ENOENT')
    }
    const tolte = await potaUsciteOrfane(s, { accessFn })
    assert.deepEqual(tolte, ['sparita'])
    assert.equal(existsSync(cartellaUsciteDi(s, 'permesso')), true)
    assert.equal(existsSync(cartellaUsciteDi(s, 'occupata')), true)
})

test('M8-05-quater (G7): con una chat già in memoria il ripristino NON pota', async (t) => {
    const s = store(t, 'talos-m8-pota-viva-')
    const chiamate = []
    const { registro, giri } = registroAGiri(s, { potaUsciteOrfaneFn: async (c) => { chiamate.push(c) } })
    registro.avvia('task-vero')
    await registro.ripristina()
    assert.deepEqual(chiamate, [], 'una chat viva in memoria: la potatura si salta')
    giri[0].concludi([SYS, u('c'), a('r1')])
    await passo()
})

test('M8-UI: «Apri» dell uscita salvata accetta solo un NOME della forma del kernel, dentro uscite/<id> di QUELLA chat', async (t) => {
    const s = store(t, 'talos-m8-apri-')
    const aperture = []
    const { registro } = registroAGiri(s, { apriFileConProgrammaPredefinitoFn: async (r) => { aperture.push(r); return { aperto: true } } })
    const { sessionId } = registro.avvia('task-vero')
    const buono = await registro.apriUscitaSalvata(sessionId, 'shell-0123456789ab.txt')
    assert.equal(buono.ok, true)
    assert.deepEqual(aperture, [{ cartella: cartellaUsciteDi(s, sessionId), percorso: 'shell-0123456789ab.txt' }])
    for (const cattivo of ['../shell-0123456789ab.txt', '..\\x-0123456789ab.txt', 'C:\\Windows\\win.ini', '/etc/passwd', 'Shell-0123456789ab.txt',
        'shell-0123456789ab.exe', 'shell-0123456789ab.txt.lnk', 'a/shell-0123456789ab.txt', '', null, 42]) {
        const r = await registro.apriUscitaSalvata(sessionId, cattivo)
        assert.notEqual(r.ok, true, `rifiutato: ${String(cattivo)}`)
        assert.equal(r.code, 'NOT_FOUND')
    }
    const altra = await registro.apriUscitaSalvata('chat-che-non-esiste', 'shell-0123456789ab.txt')
    assert.equal(altra.code, 'NOT_FOUND')
    assert.equal(aperture.length, 1, 'nessun nome cattivo arriva all apertura')
})
