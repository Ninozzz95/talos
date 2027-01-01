import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import type { TalosSqlConnection } from '@/persistence/sqliteTypes'
import type { TalosChatRepository } from '@/repositories/chatRepository'
import { createSqliteChatRepository } from '@/repositories/sqliteChatRepository'
import { talosApplyBackupRestore, talosPlanBackupRestore, type TalosBackupImportError } from '@/services/backupImport'
import { talosBackupSinksFrom } from '@/services/backupWiring'
import { createSqlJsConnection } from '../repositories/sqlJsConnection'

/*
 * Real SQLite, real repository, real sinks: a fake `write` cannot see a
 * PRIMARY KEY, and that is exactly where "Replace" used to stop.
 */

const T0 = '2026-12-01T08:00:00.000Z'
const T1 = '2026-12-02T09:00:00.000Z'
const T2 = '2026-12-03T10:00:00.000Z'

let connection: TalosSqlConnection & { close(): void }
let repository: TalosChatRepository
let disco: Map<string, string>
let writeVaultBytes: ReturnType<typeof vi.fn>

beforeEach(async () => {
    connection = await createSqlJsConnection()
    for (const upgrade of TALOS_CHAT_DATABASE_UPGRADES) {
        for (const statement of upgrade.statements) await connection.execute(statement)
    }
    repository = createSqliteChatRepository({
        platform: 'web',
        connect: async () => connection,
        persist: async () => undefined,
        close: async () => undefined,
    } as never)
    disco = new Map()
    writeVaultBytes = vi.fn(async (uri: string, base64: string) => { disco.set(uri, base64) })
})

afterEach(() => connection.close())

function sinks() {
    return talosBackupSinksFrom({
        repository,
        readVaultBytes: async (uri: string) => disco.get(uri) ?? null,
        writeVaultBytes,
        readSettings: async () => ({}),
        deviceModel: async () => null,
        appBuild: 'prova',
    } as never)
}

function ripristina(sezioni: Record<string, unknown[]>, strategia: 'merge' | 'replace' | 'skip' = 'replace') {
    return talosApplyBackupRestore({ manifest: {}, sezioni } as never, sinks(), strategia)
}

const CHAT = {
    id: 'chat-1', title: 'Titolo della copia', surface: 'chat', mode: 'verified_execution',
    persistence_mode: 'persistent', active_model_profile_id: null, metadata: { da: 'copia' },
    created_at: T0, updated_at: T1,
}
const messaggio = (id: string, content: string, ordinal: number, session = 'chat-1') => ({
    id, session_id: session, role: 'user', content, state: 'persisted', model_profile_id: null,
    run_id: null, ordinal, metadata: {}, created_at: T0, updated_at: T1,
})
const FILE = {
    id: 'file-1', display_name: 'nota.txt', media_type: 'text/plain', size_bytes: 5,
    private_uri: 'talos-vault/files/file-1.txt', status: 'available', trust: 'untrusted',
    sha256: 'a'.repeat(64), extracted_text: 'copia', failure_code: null, metadata: {},
    created_at: T0, updated_at: T1, bytesBase64: 'Y29waWE=',
}

async function chatPresente() {
    await repository.createSession({ id: 'chat-1', title: 'Titolo del telefono', active_model_profile_id: null, created_at: T0 } as never)
    await repository.appendMessage({ id: 'm1', session_id: 'chat-1', role: 'user', content: 'cambiato sul telefono', state: 'persisted', created_at: T0 } as never)
    await repository.appendMessage({ id: 'm9', session_id: 'chat-1', role: 'user', content: 'scritto dopo la copia', state: 'persisted', created_at: T2 } as never)
}

describe('«Sostituisci» su un database vero', () => {
    it('SOSTITUISCI-01 la chat già presente prende la voce della copia, e il resto si scrive', async () => {
        await chatPresente()

        await ripristina({
            sessions: [CHAT, { ...CHAT, id: 'chat-2', title: 'Solo nella copia' }],
            messages: [messaggio('m1', 'testo della copia', 0), messaggio('m2', 'altra chat', 0, 'chat-2')],
        })

        const chat = await repository.listSessions()
        expect(chat.find((una) => una.id === 'chat-1')).toMatchObject({
            // m9 è di T2: con la data della copia la chat scenderebbe nell'elenco sotto chat più vecchie.
            title: 'Titolo della copia', metadata: { da: 'copia' }, updated_at: T2,
        })
        expect(chat.find((una) => una.id === 'chat-2')).toMatchObject({ updated_at: T1 })
        expect(chat.map((una) => una.id).sort()).toEqual(['chat-1', 'chat-2'])
        expect((await repository.listMessages('chat-2')).map((uno) => uno.content)).toEqual(['altra chat'])
    })

    it('SOSTITUISCI-02 un messaggio scritto dopo la copia resta: la chat non si cancella per riscriverla', async () => {
        await chatPresente()

        await ripristina({ sessions: [CHAT], messages: [messaggio('m1', 'testo della copia', 0), messaggio('m3', 'perso sul telefono', 1)] })

        // m3 aveva il posto 1, oggi di m9: va in coda invece di fermare tutto.
        expect((await repository.listMessages('chat-1')).map((uno) => [uno.id, uno.content])).toEqual([
            ['m1', 'testo della copia'], ['m9', 'scritto dopo la copia'], ['m3', 'perso sul telefono'],
        ])
    })

    it('SOSTITUISCI-03 note, attività, memorie e ricerche tornano com’erano nella copia', async () => {
        await repository.createNote({ id: 'n1', title: 'Vecchia', content: 'x', created_at: T0 } as never)
        await repository.createTask({ id: 't1', title: 'Vecchia', description: null, run_id: null, priority: 'normal', created_at: T0 } as never)

        await ripristina({
            notes: [{ id: 'n1', title: 'Nota', content: 'copia', trust_level: 'untrusted', content_origin: 'user-direct', pinned: true, created_at: T0, updated_at: T1 }],
            tasks: [{ id: 't1', title: 'Attività', description: 'copia', run_id: null, priority: 'high', status: 'done', schedule: null, instruction: null, last_run_at: T1, content_origin: 'user-direct', paused: true, created_at: T0, updated_at: T1 }],
            memories: [{ id: 'r1', scope_type: 'global', scope_id: null, kind: 'preference', status: 'disabled', title: 'Ricordo', content: 'copia', source: 'user', metadata: {}, trust_level: 'untrusted', last_used_at: T1, content_origin: 'user-direct', created_at: T0, updated_at: T1 }],
        })

        expect((await repository.listNotes())[0]).toMatchObject({ title: 'Nota', pinned: true, updated_at: T1 })
        expect((await repository.listTasks())[0]).toMatchObject({ title: 'Attività', status: 'done', paused: true, last_run_at: T1, updated_at: T1 })
        expect((await connection.query('SELECT status, last_used_at FROM talos_memories'))[0]).toEqual({ status: 'disabled', last_used_at: T1 })
    })

    it('SOSTITUISCI-04 un file tolto dalla Libreria torna, anche scegliendo «Unisci»', async () => {
        await repository.createVaultFile(FILE as never)
        await repository.deleteVaultFile('file-1')
        expect(await repository.listVaultFiles()).toEqual([])

        await ripristina({ vaultFiles: [FILE] }, 'merge')

        expect((await repository.listVaultFiles()).map((uno) => uno.id)).toEqual(['file-1'])
        expect(disco.get(FILE.private_uri)).toBe(FILE.bytesBase64)
    })

    it('SOSTITUISCI-05 un errore a metà lascia intera la voce vecchia e dice la sezione', async () => {
        await chatPresente()

        const errore = await ripristina({
            sessions: [CHAT],
            // Uno stato che la tabella rifiuta: il guasto arriva dal database vero.
            messages: [messaggio('m2', 'entra', 5), { ...messaggio('m1', 'non deve entrare', 0), state: 'inventato' }],
        }).catch((causa: TalosBackupImportError) => causa) as TalosBackupImportError

        expect(errore).toMatchObject({ code: 'TALOS_BACKUP_WRITE_FAILED', section: 'messages' })
        expect((await repository.listMessages('chat-1')).map((uno) => uno.content))
            .toEqual(['cambiato sul telefono', 'scritto dopo la copia', 'entra'])
    })

    it('SOSTITUISCI-06 la chat aperta resta quella che era', async () => {
        await chatPresente()
        await repository.createSession({ id: 'aperta', title: 'Aperta', active_model_profile_id: null, created_at: T2 } as never)

        await ripristina({ sessions: [CHAT, { ...CHAT, id: 'chat-2' }] })

        expect(await repository.getActiveSessionId()).toBe('aperta')
    })

    it('SOSTITUISCI-07 dopo il primo messaggio in coda, in coda anche i successivi: la risposta resta sotto la sua domanda', async () => {
        await chatPresente()

        // Il posto 1 è di m9, il 2 è libero: la risposta non deve finire sotto m9.
        await ripristina({ messages: [
            messaggio('m1', 'uno', 0), messaggio('domanda', 'domanda', 1), messaggio('risposta', 'risposta', 2), messaggio('dopo', 'dopo', 3),
        ] })
        const attesi = ['m1', 'm9', 'domanda', 'risposta', 'dopo']
        expect((await repository.listMessages('chat-1')).map((uno) => uno.id)).toEqual(attesi)
    })

    it('SOSTITUISCI-08 vale anche se la domanda era già finita in coda in un ripristino interrotto', async () => {
        await chatPresente()
        await repository.appendMessage({ id: 'm10', session_id: 'chat-1', role: 'user', content: 'altro', state: 'persisted', created_at: T2 } as never)
        await ripristina({ messages: [messaggio('domanda', 'domanda', 1)] })
        await connection.run('DELETE FROM talos_chat_messages WHERE id = ?', ['m10'])

        await ripristina({ messages: [messaggio('domanda', 'domanda', 1), messaggio('risposta', 'risposta', 2)] })

        expect((await repository.listMessages('chat-1')).map((uno) => uno.id)).toEqual(['m1', 'm9', 'domanda', 'risposta'])
    })

    it('SOSTITUISCI-10 «Unisci» dopo un ripristino interrotto: la risposta segue la domanda che è già qui in coda', async () => {
        await chatPresente()
        await ripristina({ messages: [messaggio('domanda', 'domanda', 0)] })

        await ripristina({ messages: [messaggio('domanda', 'domanda', 0), messaggio('risposta', 'risposta', 1)] }, 'merge')
        await connection.run('DELETE FROM talos_chat_messages WHERE id = ?', ['m9'])
        await ripristina({ messages: [messaggio('domanda', 'domanda', 0), messaggio('seguito', 'seguito', 1)] }, 'merge')

        expect((await repository.listMessages('chat-1')).map((uno) => uno.id)).toEqual(['m1', 'domanda', 'risposta', 'seguito'])
    })

    it.each([Number.MAX_SAFE_INTEGER, 1_000_001])('SOSTITUISCI-09 un posto enorme (%i) va in coda: la chat si può ancora usare', async (enorme) => {
        await chatPresente()

        await ripristina({ messages: [messaggio('enorme', 'enorme', enorme)] })
        await repository.appendMessage({ id: 'nuovo', session_id: 'chat-1', role: 'user', content: 'nuovo', state: 'persisted', created_at: T2 } as never)

        expect((await repository.listMessages('chat-1')).map((uno) => [uno.id, uno.ordinal]))
            .toEqual([['m1', 0], ['m9', 1], ['enorme', 2], ['nuovo', 3]])
    })

    it.each(['replace', 'merge'] as const)('DUE-VOLTE %s: lo stesso ripristino intero ripetuto lascia tutto uguale, senza doppioni', async (strategia) => {
        await chatPresente()
        const voce = { content_origin: 'user-direct', created_at: T0, updated_at: T1 }
        const copia = {
            sessions: [CHAT, { ...CHAT, id: 'chat-2', title: 'Solo nella copia' }],
            messages: [messaggio('m1', 'testo della copia', 0), messaggio('m3', 'domanda', 1), messaggio('m4', 'risposta', 2), messaggio('m2', 'altra chat', 0, 'chat-2')],
            attachments: [{ sessionId: 'chat-1', fileIds: ['file-1'] }],
            vaultFiles: [FILE],
            notes: [{ ...voce, id: 'n1', title: 'Nota', content: 'copia', trust_level: 'untrusted', pinned: true }],
            tasks: [{ ...voce, id: 't1', title: 'Attività', description: null, run_id: null, priority: 'high', status: 'done', schedule: null, instruction: null, last_run_at: T1, paused: true }],
            memories: [{ ...voce, id: 'r1', scope_type: 'global', scope_id: null, kind: 'preference', status: 'active', title: 'Ricordo', content: 'copia', source: 'user', metadata: {}, trust_level: 'untrusted', last_used_at: T1 }],
        }
        // Le tabelle come sono, non le viste: un doppione nascosto si vede solo così.
        const tutto = async () => {
            const tabelle: Record<string, unknown> = { disco: [...disco] }
            for (const nome of ['talos_chat_sessions', 'talos_chat_messages', 'talos_vault_files', 'talos_notes', 'talos_tasks', 'talos_memories']) {
                tabelle[nome] = await connection.query(`SELECT * FROM ${nome} ORDER BY id`)
            }
            return tabelle
        }

        await ripristina(copia, strategia)
        const prima = await tutto()
        await ripristina(copia, strategia)

        expect(await tutto()).toEqual(prima)
        expect((await repository.listMessages('chat-1')).map((uno) => [uno.id, uno.content])).toEqual([
            ['m1', strategia === 'replace' ? 'testo della copia' : 'cambiato sul telefono'],
            ['m9', 'scritto dopo la copia'], ['m3', 'domanda'], ['m4', 'risposta'],
        ])
        expect((await repository.listMessages('chat-2')).map((uno) => uno.id)).toEqual(['m2'])
        expect([await repository.listNotes(), await repository.listTasks(), await repository.listVaultFiles()].map((voci) => voci.length)).toEqual([1, 1, 1])
    })
})

describe('quello che il ripristino non riporta, contato sul dispositivo vero', () => {
    const aperto = (sezioni: Record<string, unknown[]>) => ({
        manifest: { sections: Object.fromEntries(Object.entries(sezioni).map(([nome, righe]) => [nome, { count: righe.length, digest: '' }])) },
        sezioni,
    }) as never
    const passo = async (sezioni: Record<string, unknown[]>, strategia: 'merge' | 'replace' = 'merge') =>
        (await talosPlanBackupRestore(aperto(sezioni), sinks(), strategia)).steps[0]

    it.each(['merge', 'replace'] as const)('PERCORSO-01 ⛔ %s: una voce col percorso di un altro file non ne tocca i byte, e il piano lo dice', async (strategia) => {
        await repository.createVaultFile(FILE as never)
        disco.set(FILE.private_uri, 'VkVDQ0hJTw==')
        const intruso = { ...FILE, id: 'intruso' }

        expect(await passo({ vaultFiles: [intruso] }, strategia)).toMatchObject({ willWrite: 0, notRestored: 0, pathRefused: 1 })
        expect(await ripristina({ vaultFiles: [intruso] }, strategia)).toEqual({ vaultFiles: 0 })

        expect(writeVaultBytes).not.toHaveBeenCalled()
        expect((await repository.listVaultFiles()).map((uno) => uno.id)).toEqual(['file-1'])
    })

    it('PERCORSO-02 ⛔ nemmeno chiamando la scrittura senza passare dal piano', async () => {
        await repository.createVaultFile(FILE as never)
        await sinks().write('vaultFiles', [{ ...FILE, id: 'intruso' }], 'replace')
        expect(writeVaultBytes).not.toHaveBeenCalled()
    })

    it.each([
        'talos-vault/files//file-1.txt', 'talos-vault/files/./file-1.txt', 'talos-vault/files/sotto/file-1.txt', 'talos-vault/files/../files/file-1.txt',
        'talos-vault/cards/file-1.txt', 'talos-vault/files/file-1.txt.ripristino', 'talos-vault/files/', 'altrove/file-1.txt',
    ])('PERCORSO-03 ⛔ il percorso «%s» si rifiuta', async (percorso) => {
        await repository.createVaultFile(FILE as never)
        const voce = { ...FILE, id: 'intruso', private_uri: percorso }
        expect(await passo({ vaultFiles: [voce] })).toMatchObject({ willWrite: 0, pathRefused: 1 })
        await ripristina({ vaultFiles: [voce] })
        expect(writeVaultBytes).not.toHaveBeenCalled()
    })

    it('PERCORSO-04 due voci della stessa copia sullo stesso percorso: entra solo la prima', async () => {
        const due = [FILE, { ...FILE, id: 'intruso', bytesBase64: 'TUFMRQ==' }]
        expect(await passo({ vaultFiles: due })).toMatchObject({ incoming: 2, willWrite: 1, pathRefused: 1 })
        expect(await ripristina({ vaultFiles: due })).toEqual({ vaultFiles: 1 })
        expect(disco.get(FILE.private_uri)).toBe(FILE.bytesBase64)
    })

    it('ALLEGATI-01 conta i collegamenti e non le chat, e non quelli che qui ci sono già', async () => {
        await chatPresente()
        const chat = [{ sessionId: 'chat-1', fileIds: ['file-1', 'file-2'] }, { sessionId: 'vuota', fileIds: [] }, { sessionId: 'altra', fileIds: ['file-1'] }]
        expect(await passo({ attachments: chat })).toMatchObject({ willWrite: 0, notRestored: 3 })

        await repository.createVaultFile(FILE as never)
        await connection.run('INSERT INTO talos_file_authority_grants VALUES (?, ?, ?, ?, ?, ?, ?, NULL)', ['g1', 'file-1', '["model.read"]', 'active', 'L', T0, T0])
        await repository.appendMessage({
            id: 'm11', session_id: 'chat-1', role: 'user', content: 'con allegato', state: 'persisted', created_at: T2,
            attachments: [{ id: 'at1', vault_file_id: 'file-1', grant_id: 'g1' }],
        } as never)
        expect(await passo({ attachments: chat })).toMatchObject({ willWrite: 0, notRestored: 2 })
        expect(await passo({ attachments: [chat[1]] })).toMatchObject({ willWrite: 0, notRestored: 0 })
    })

    it('RICERCHE-01 una ricerca senza il suo diario non si vedrebbe: si dice, e non si scrive', async () => {
        const ricerca = (id: string) => ({ id, session_id: 'chat-1', question: 'q', depth: 'quick', engine: 'device', status: 'completed', started_at: T0, updated_at: T1 })
        await chatPresente()
        await repository.upsertResearchRun(ricerca('qui') as never)
        await repository.appendResearchEvent({ run_id: 'qui', seq: 0, kind: 'started', at: T0, payload_json: '{}' })

        const righe = [ricerca('qui'), ricerca('altrove')]
        expect(await passo({ researchRuns: righe }, 'replace')).toMatchObject({ willWrite: 1, willOverwrite: 1, notRestored: 1 })
        expect(await ripristina({ researchRuns: righe })).toEqual({ researchRuns: 1 })
        expect((await repository.listResearchRuns()).map((una) => una.id)).toEqual(['qui'])
    })
})
