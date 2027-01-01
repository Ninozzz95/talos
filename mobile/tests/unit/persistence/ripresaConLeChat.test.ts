/**
 * La ripresa della migrazione con lo schema VERO e il deposito delle chiavi vero
 * (finto solo il plugin nativo): ogni `avvia()` è un processo nuovo, che non
 * ricorda niente di ciò che il precedente teneva in memoria.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const cassaforte = vi.hoisted(() => new Map<string, unknown>())
/** Il processo muore dopo `restano` passi nativi: da lì in poi non gli riesce più niente. */
const processo = vi.hoisted(() => ({
    restano: Infinity,
    passo() { if (this.restano-- <= 0) throw new Error('the process is dead') },
}))
vi.mock('@aparajita/capacitor-secure-storage', () => ({
    SecureStorage: {
        get: async (chiave: string) => cassaforte.get(chiave) ?? null,
        set: async (chiave: string, valore: unknown) => { processo.passo(); cassaforte.set(chiave, valore) },
        remove: async (chiave: string) => { processo.passo(); return cassaforte.delete(chiave) },
    },
}))
// Il costo di Argon2 qui non si misura, e queste prove avvolgono la chiave decine di volte.
vi.mock('@/lib/backup/backupCrypto', async (originale) => ({
    ...await originale<object>(),
    talosDerivaChiaveArgon2id: async (pin: string, sale: Uint8Array) => new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${pin} ${sale.join()}`)),
    ),
}))

import type { TalosCapacitorSqliteGateway } from '@/persistence/capacitorSqliteRuntime'
import { TALOS_CHAT_DATABASE_NAME } from '@/persistence/chatDatabaseSchema'
import { cifraGiornale } from '@/persistence/giornaleMigrazione'
import { creaPluginSqliteFinto } from './pluginSqliteFinto'

const ORA = '2026-12-30T00:00:00.000Z'
const PIN = '482913'
type Banco = ReturnType<typeof banco>

/** Lo stesso plugin, dentro un processo che può morire a ogni chiamata. */
const mortale = (gateway: TalosCapacitorSqliteGateway) => Object.fromEntries(Object.entries(gateway).map(
    ([nome, fai]) => [nome, async (...dati: unknown[]) => { processo.passo(); return (fai as (...d: unknown[]) => unknown)(...dati) }],
)) as unknown as TalosCapacitorSqliteGateway

function banco() {
    const plugin = creaPluginSqliteFinto()
    const disco = { giornale: null as string | null, daParte: [] as string[] }
    const avvia = async () => {
        vi.resetModules()
        const chiave = await import('@/services/databaseKey')
        const { createCapacitorSqliteRuntime } = await import('@/persistence/capacitorSqliteRuntime')
        const { createSqliteChatRepository } = await import('@/repositories/sqliteChatRepository')
        const protezione = await import('@/services/databaseProtection')
        const gateway = mortale(plugin.finestra())
        const runtime = createCapacitorSqliteRuntime({
            platform: 'native',
            gateway,
            secret: async () => {
                const prima = await chiave.readTalosDatabaseKeyState()
                return { secret: await chiave.resolveTalosDatabaseKey(), fresh: prima === 'absent' }
            },
            journalKey: () => chiave.resolveTalosJournalKey(),
            prepareWebStore: () => {},
            persistMigration: async (testo) => { processo.passo(); disco.giornale = testo },
            readMigration: async () => disco.giornale,
            clearMigration: async () => { processo.passo(); disco.giornale = null },
            setAsideMigration: async () => { processo.passo(); disco.daParte.push(disco.giornale!); disco.giornale = null },
            isBar: () => false,
        })
        protezione.registerTalosSqliteRuntime(runtime)
        return { protezione, gateway, runtime, repo: createSqliteChatRepository(runtime) }
    }
    const righe = async (sql: string) => (await plugin.disco()!.query(sql)).map((riga) => Object.values(riga)[0])
    return { plugin, disco, avvia, righe, chat: () => righe('SELECT id FROM talos_chat_sessions ORDER BY id;') }
}

const vuota = (id: string) => ({ id, title: 'New chat', active_model_profile_id: null, created_at: ORA })

async function conUnaChatVera(b: Banco) {
    const app = await b.avvia()
    await app.repo.initialize()
    await app.repo.createSession(vuota('vecchia'))
    await app.repo.appendMessage({
        id: 'm1', session_id: 'vecchia', role: 'user', content: 'ciao', state: 'persisted', created_at: ORA,
    } as never)
    return app
}

/** Il database è andato, il giornale buono c'è, e intanto qualcuno ha aperto un database nuovo. */
async function giornaleEDatabaseNuovo(riempi: (app: Awaited<ReturnType<Banco['avvia']>>) => Promise<unknown>) {
    const b = banco()
    const giornale = JSON.stringify(await (await conUnaChatVera(b)).gateway.exportToJson(TALOS_CHAT_DATABASE_NAME))
    await b.plugin.gateway.deleteDatabase(TALOS_CHAT_DATABASE_NAME)
    const nuovo = await b.avvia()
    await nuovo.repo.initialize()
    await riempi(nuovo)
    b.disco.giornale = giornale
    await (await b.avvia()).repo.initialize()
    return b
}

beforeEach(() => {
    cassaforte.clear()
    processo.restano = Infinity
    const memoria = new Map<string, string>()
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => memoria.get(k) ?? null,
        setItem: (k: string, v: string) => { memoria.set(k, String(v)) },
        removeItem: (k: string) => { memoria.delete(k) },
    })
})

describe('una chat vuota non è un dato', () => {
    it.each([
        ['niente', async () => {}],
        ['la chat vuota della barra, aperta', async (app) => {
            await app.repo.createSession(vuota('della-barra'))
        }],
        ['una chat vuota col titolo delle versioni vecchie', (app) => app.repo.createSession({ ...vuota('di-prima'), title: 'Nuova chat' })],
        ['una chat vuota con lo STESSO id di una del giornale', (app) => app.repo.createSession(vuota('vecchia'))],
    ] as [string, (app: Awaited<ReturnType<Banco['avvia']>>) => Promise<unknown>][])('nel database nuovo c\'è %s: le chat del giornale tornano', async (_nome, riempi) => {
        const b = await giornaleEDatabaseNuovo(riempi)
        expect(await b.chat()).toEqual(['vecchia'])
        expect(await b.righe('SELECT content FROM talos_chat_messages;')).toEqual(['ciao'])
        expect(b.disco).toEqual({ giornale: null, daParte: [] })
    })

    it.each([
        ['un titolo scritto a mano', (app) => app.repo.createSession({ ...vuota('nuova'), title: 'Spesa' })],
        ['i metadati di Codice', (app) => app.repo.createSession({ ...vuota('nuova'), metadata: { codice: 'progetto' } })],
        ['una bozza', async (app) => {
            await app.repo.createSession(vuota('nuova'))
            await app.repo.saveComposerDraft('nuova', 'una frase a metà')
        }],
        ['un messaggio', async (app) => {
            await app.repo.createSession(vuota('nuova'))
            await app.repo.appendMessage({ id: 'm2', session_id: 'nuova', role: 'user', content: 'qui', state: 'persisted', created_at: ORA } as never)
        }],
    ] as [string, (app: Awaited<ReturnType<Banco['avvia']>>) => Promise<unknown>][])('la chat nuova porta %s: resta lei, e il giornale va da parte intero', async (_nome, riempi) => {
        const b = await giornaleEDatabaseNuovo(riempi)
        expect(await b.chat()).toEqual(['nuova'])
        expect(b.disco.giornale).toBeNull()
        expect(b.disco.daParte.map((testo) => testo.includes('"vecchia"'))).toEqual([true])
    })
})

const ILLEGGIBILI: [string, () => Promise<string>][] = [
    ['troncato', async () => JSON.stringify({ database: 'talos', version: 1, encrypted: true, mode: 'full', tables: [] }).slice(0, 40)],
    ['di un\'altra forma', async () => '{"tables":[]}'],
    ['cifrato con una chiave che non c\'è più', async () => cifraGiornale('{}', 'f'.repeat(64))],
]

describe('un giornale che non si può leggere', () => {
    it.each(ILLEGGIBILI)('%s, e il database ha le sue chat: va da parte e TALOS si apre, anche la volta dopo', async (_nome, fai) => {
        const b = banco()
        await conUnaChatVera(b)
        const rotto = await fai()
        b.disco.giornale = rotto
        for (let volta = 0; volta < 2; volta++) {
            await (await b.avvia()).repo.initialize()
            expect(await b.chat()).toEqual(['vecchia'])
            expect(b.disco).toEqual({ giornale: null, daParte: [rotto] })
        }
    })

    it.each(ILLEGGIBILI)('%s, e nel database non c\'è niente: TALOS si ferma, non tocca il file e non promette nulla', async (_nome, fai) => {
        const rotto = await fai()
        const senza = banco()
        const conLaBarra = banco()
        const app = await conLaBarra.avvia()
        await app.repo.initialize()
        await app.repo.createSession(vuota('della-barra'))
        for (const b of [senza, conLaBarra]) {
            b.disco.giornale = rotto
            const errore = await (await b.avvia()).repo.initialize().then(() => '', String)
            expect(errore).toMatch(/TALOS_DB_MIGRATION_PENDING: TALOS_DB_MIGRATION_UNREADABLE/)
            expect(errore).not.toMatch(/safe|will be restored|try again/i)
            expect(b.disco).toEqual({ giornale: rotto, daParte: [] })
        }
        expect(senza.plugin.disco()).toBeNull()
    })

    it('col PIN ancora da mettere non è illeggibile: si aspetta il PIN e non si sposta niente', async () => {
        const b = banco()
        await (await conUnaChatVera(b)).protezione.enableTalosDatabaseProtection(PIN)
        const cifrato = await cifraGiornale('{}', 'f'.repeat(64))
        b.disco.giornale = cifrato
        const app = await b.avvia()
        await expect(app.repo.initialize()).rejects.toThrow('TALOS_DB_KEY_LOCKED')
        expect(b.disco).toEqual({ giornale: cifrato, daParte: [] })
    })
})

/** Quello che la persona vede riaprendo: la sua chat col suo messaggio, senza che niente resti a metà. */
async function riapreERitrova(b: Banco) {
    const app = await b.avvia()
    await app.repo.initialize()
    expect(await b.chat()).toEqual(['vecchia'])
    expect(await b.righe('SELECT content FROM talos_chat_messages;')).toEqual(['ciao'])
    expect(b.disco).toEqual({ giornale: null, daParte: [] })
    return app
}

describe('mettere il PIN a un database nato prima delle chiavi nostre', () => {
    it('ucciso a OGNI passo, le chat tornano, il PIN si mette, e la chiave non resta in giro', async () => {
        let passi = 0
        for (let riuscito = false; !riuscito; passi++) {
            expect(passi).toBeLessThan(60)
            cassaforte.clear()
            const b = banco()
            const app = await conUnaChatVera(b)
            processo.restano = passi
            riuscito = await app.protezione.enableTalosDatabaseProtection(PIN).then(() => true, () => false)
            processo.restano = Infinity

            await riapreERitrova(b)
            const terza = await riapreERitrova(b)
            expect(await terza.protezione.unlockTalosDatabase(PIN)).toBe(true)
            await terza.protezione.relockTalosDatabase()
            expect([...cassaforte.keys()]).toEqual(['talos.db.key.wrapped.v1'])

            // Chiuso davvero: senza PIN non si apre, col PIN ci sono le chat.
            const quarta = await b.avvia()
            await expect(quarta.repo.initialize()).rejects.toThrow('TALOS_DB_KEY_LOCKED')
            expect(await quarta.protezione.unlockTalosDatabase(PIN)).toBe(true)
            await quarta.repo.initialize()
            expect(await b.chat()).toEqual(['vecchia'])
        }
        expect(passi).toBeGreaterThan(10)
    }, 60_000)

    it('il disco si riempie, la persona riprova SUBITO: il giornale che aspetta si apre ancora', async () => {
        const b = banco()
        const app = await conUnaChatVera(b)
        const importa = app.gateway.importFromJson
        app.gateway.importFromJson = async () => { throw new Error('database or disk is full') }
        await expect(app.protezione.enableTalosDatabaseProtection(PIN)).rejects.toThrow('TALOS_DB_ADOPT_FAILED')
        app.gateway.importFromJson = importa
        await app.protezione.enableTalosDatabaseProtection(PIN)

        const dopo = await b.avvia()
        await dopo.protezione.unlockTalosDatabase(PIN)
        await dopo.repo.initialize()
        expect(await b.chat()).toEqual(['vecchia'])
        expect(b.disco.giornale).toBeNull()
    })
})
