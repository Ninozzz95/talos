import { describe, expect, it, vi } from 'vitest'
import { TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import type { TalosSqliteRuntime } from '@/persistence/sqliteTypes'
import type { TalosChatRepository } from '@/repositories/chatRepository'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { createSqliteChatRepository } from '@/repositories/sqliteChatRepository'
import { createAttachmentFileStore, type TalosFilesystemPort } from '@/services/attachmentFileStore'
import { createTalosVaultService, talosSha256Hex } from '@/services/talosVaultService'
import { createSqlJsConnection } from '../repositories/sqlJsConnection'

const ORA = '2026-12-30T00:00:00.000Z'
const CARTELLA = 'talos-vault/files/'
const MINUTO = 60_000

/** The real store over an in-memory disk that answers like the Android Filesystem plugin. */
function scena(repository: TalosChatRepository = createMemoryChatRepository({ now: () => ORA })) {
    const disco = new Map<string, Uint8Array>()
    const toccato = new Map<string, number | undefined>()
    const manca = () => Object.assign(new Error('The file does not exist.'), { code: 'OS-PLUG-FILE-0008' })
    const cerca = (path: string) => {
        const trovato = disco.get(path)
        if (!trovato) throw manca()
        return trovato
    }
    const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
    const filesystem = {
        mkdir: vi.fn(async () => undefined),
        readFile: vi.fn(async ({ path }: { path: string }) => ({ data: base64(cerca(path)) })),
        writeFile: vi.fn(async ({ path, data }: { path: string, data: string }) => {
            disco.set(path, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)))
            toccato.set(path, Date.now())
        }),
        // Like the plugin, an append on a missing file creates it.
        appendFile: vi.fn(async ({ path, data }: { path: string, data: string }) => {
            const coda = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
            disco.set(path, new Uint8Array([...disco.get(path) ?? [], ...coda]))
            toccato.set(path, Date.now())
        }),
        deleteFile: vi.fn(async ({ path }: { path: string }) => { cerca(path); disco.delete(path) }),
        // A file put on the disk by hand is an hour old, unless the test gives it another date.
        stat: vi.fn(async ({ path }: { path: string }) => ({
            size: cerca(path).byteLength,
            mtime: toccato.has(path) ? toccato.get(path) : Date.now() - 60 * MINUTO,
        })),
    }
    const analyze = vi.fn()
    // One service per window: each WebView has its own memory over the same disk and database.
    const finestra = () => createTalosVaultService({
        repository,
        fileStore: createAttachmentFileStore({ filesystem: filesystem as unknown as TalosFilesystemPort }),
        analysisClient: { analyze },
        idFactory: () => 'nuovo',
        now: () => ORA,
    } as never)
    const service = finestra()
    const riga = (id: string, campi: Record<string, unknown>) => repository.createVaultFile({
        id,
        display_name: `${id}.txt`,
        media_type: 'text/plain',
        size_bytes: 5,
        private_uri: `${CARTELLA}${id}.txt`,
        status: 'available',
        trust: 'untrusted',
        sha256: null,
        extracted_text: 'testo',
        failure_code: null,
        created_at: ORA,
        updated_at: ORA,
        ...campi,
    } as never)
    return { disco, toccato, filesystem, repository, service, finestra, riga, analyze }
}

const INTERO = new Uint8Array([1, 2, 3, 4, 5])

const allegato = (bytes: Uint8Array) => ({
    name: 'viva.txt',
    declaredMediaType: 'text/plain',
    sizeBytes: bytes.byteLength,
    source: { kind: 'web-blob', blob: new Blob([bytes as BlobPart]) },
}) as never

const analisi = async (bytes: Uint8Array) => ({
    mediaType: 'text/plain', extension: 'txt', sha256: await talosSha256Hex(bytes),
    extractedText: 'x', pageCount: null, sizeBytes: bytes.byteLength,
})

describe('a Library file shorter than its row says', () => {
    it('D-01 is no longer offered as available, and its text is kept', async () => {
        const s = scena()
        await s.riga('corto', { sha256: await talosSha256Hex(INTERO) })
        s.disco.set(`${CARTELLA}corto.txt`, INTERO.slice(0, 2))

        await s.service.reconcilePending()

        const dopo = await s.repository.getVaultFile('corto')
        expect(dopo).toMatchObject({ status: 'failed', failure_code: 'TALOS_VAULT_FILE_MISSING', extracted_text: 'testo' })
        // The row still names the remains, so deleting it deletes them too.
        await s.service.deleteFile('corto')
        expect(s.disco.size).toBe(0)
    })

    it('D-02 a whole file is left alone without reading its body', async () => {
        const s = scena()
        await s.riga('intero', { sha256: await talosSha256Hex(INTERO) })
        s.disco.set(`${CARTELLA}intero.txt`, INTERO)

        await s.service.reconcilePending()

        expect((await s.repository.getVaultFile('intero'))?.status).toBe('available')
        expect(s.filesystem.stat).toHaveBeenCalledTimes(1)
        expect(s.filesystem.readFile).not.toHaveBeenCalled()
    })

    it('D-03 an old row with a wrong size but the right fingerprint stays healthy', async () => {
        const s = scena()
        await s.riga('vecchia', { size_bytes: 900, sha256: await talosSha256Hex(INTERO) })
        s.disco.set(`${CARTELLA}vecchia.txt`, INTERO)

        await s.service.reconcilePending()

        expect((await s.repository.getVaultFile('vecchia'))?.status).toBe('available')
    })

    it.each([
        ['without a fingerprint', { size_bytes: 900, sha256: null }],
        ['without a size', { size_bytes: 0, sha256: 'f'.repeat(64) }],
    ])('D-04 an old row %s is not accused', async (_caso, campi) => {
        const s = scena()
        await s.riga('vecchia', campi)
        s.disco.set(`${CARTELLA}vecchia.txt`, INTERO)

        await s.service.reconcilePending()

        expect((await s.repository.getVaultFile('vecchia'))?.status).toBe('available')
    })

    it('D-05 a disk that cannot answer does not mark the row', async () => {
        const s = scena()
        await s.riga('dubbia', { sha256: await talosSha256Hex(INTERO) })
        s.filesystem.stat.mockRejectedValue(Object.assign(new Error('The operation failed.'), { code: 'OS-PLUG-FILE-0013' }))

        await s.service.reconcilePending()

        expect((await s.repository.getVaultFile('dubbia'))?.status).toBe('available')
    })

    it('D-06 a missing file is still reported missing', async () => {
        const s = scena()
        await s.riga('assente', {})

        await s.service.reconcilePending()

        expect(await s.repository.getVaultFile('assente')).toMatchObject({ status: 'failed', private_uri: '' })
    })
})

/** A message already sent with that file attached, while the file was still whole. */
async function messaggioCon(s: ReturnType<typeof scena>, fileId: string) {
    await s.repository.createSession({ id: 's1', title: 'chat', active_model_profile_id: null, created_at: ORA })
    const permesso = await s.repository.createFileAuthorityGrant({
        id: 'g1', vault_file_id: fileId, permissions: ['model.read'], label: 'file', created_at: ORA,
    })
    await s.repository.appendMessage({
        id: 'm1', session_id: 's1', role: 'user', content: 'leggi', state: 'complete', created_at: ORA,
        attachments: [{ id: 'a1', vault_file_id: fileId, grant_id: permesso.id }],
    })
}

describe('a chat whose attached document lost its file', () => {
    it.each([
        ['shorter', INTERO.slice(0, 2)],
        ['gone', null],
    ])('R3a the text still reaches the model when the file is %s, and the Library says it is missing', async (_caso, resto) => {
        const s = scena()
        const impronta = await talosSha256Hex(INTERO)
        await s.riga('doc', { sha256: impronta })
        await messaggioCon(s, 'doc')
        if (resto) s.disco.set(`${CARTELLA}doc.txt`, resto)

        await s.service.reconcilePending()

        expect((await s.repository.getVaultFile('doc'))?.status).toBe('failed')
        await expect(s.service.resolveMessageParts('m1')).resolves.toEqual([
            expect.objectContaining({ type: 'document_text', text: 'testo', sha256: impronta }),
        ])
    })

    it.each([
        ['an image, whose bytes are what the model needs', { media_type: 'image/png' }],
        ['a document without its text', { extracted_text: null }],
        ['a document without its fingerprint', { sha256: null }],
    ])('R3b %s is still refused', async (_caso, campi) => {
        const s = scena()
        await s.riga('doc', { sha256: await talosSha256Hex(INTERO), ...campi })
        await messaggioCon(s, 'doc')
        await s.service.reconcilePending()

        await expect(s.service.resolveMessageParts('m1')).rejects.toThrow('TALOS_VAULT_FILE_UNAVAILABLE')
    })

    it('R3c a file that failed for another reason is still refused', async () => {
        const s = scena()
        await s.riga('doc', { sha256: await talosSha256Hex(INTERO) })
        await messaggioCon(s, 'doc')
        await s.repository.updateVaultFile('doc', { status: 'failed', failure_code: 'TALOS_ATTACHMENT_ANALYSIS_FAILED' })

        await expect(s.service.resolveMessageParts('m1')).rejects.toThrow('TALOS_VAULT_FILE_UNAVAILABLE')
    })
})

async function inSqlite(): Promise<TalosChatRepository> {
    const connection = await createSqlJsConnection()
    for (const { statements } of TALOS_CHAT_DATABASE_UPGRADES) {
        for (const statement of statements) await connection.execute(statement)
    }
    const runtime = {
        platform: 'web', connect: async () => connection, persist: async () => undefined, close: async () => undefined,
    } as unknown as TalosSqliteRuntime
    const repository = createSqliteChatRepository(runtime)
    await repository.initialize()
    return repository
}

describe.each([
    ['in memory', async () => createMemoryChatRepository({ now: () => ORA })],
    ['on SQLite', inSqlite],
])('a row another window has completed meanwhile, %s', (_dove, deposito) => {
    it('R5a does not go back to failed, and its file stays', async () => {
        const s = scena(await deposito())
        const path = `${CARTELLA}lenta.txt`
        await s.riga('lenta', { status: 'pending', private_uri: '', extracted_text: null })
        s.disco.set(path, INTERO)
        // The other window finishes while this one is still looking at the file.
        s.filesystem.stat.mockImplementationOnce(async () => {
            await s.repository.updateVaultFile('lenta', {
                status: 'available', private_uri: path, sha256: await talosSha256Hex(INTERO), extracted_text: 'testo', failure_code: null,
            })
            return { size: INTERO.byteLength, mtime: Date.now() - 60 * MINUTO }
        })

        await s.service.reconcilePending()

        expect(await s.repository.getVaultFile('lenta')).toMatchObject({
            status: 'available', private_uri: path, extracted_text: 'testo', failure_code: null,
        })
        expect(s.disco.get(path)).toEqual(INTERO)
    })

    it('R5b a row still pending is failed, and an available one whose file is gone too', async () => {
        const s = scena(await deposito())
        await s.riga('morta', { status: 'pending', private_uri: '', extracted_text: null })
        await s.riga('persa', { sha256: await talosSha256Hex(INTERO) })

        await s.service.reconcilePending()

        expect(await s.repository.getVaultFile('morta')).toMatchObject({ status: 'failed', failure_code: 'TALOS_ATTACHMENT_PRIVATE_COPY_MISSING' })
        expect(await s.repository.getVaultFile('persa')).toMatchObject({ status: 'failed', failure_code: 'TALOS_VAULT_FILE_MISSING' })
    })
})

describe('the remains of an interrupted copy', () => {
    const inSospeso = { status: 'pending', private_uri: '', extracted_text: null }

    it('E-01 the half file is deleted at the next start', async () => {
        const s = scena()
        await s.riga('rotta', inSospeso)
        s.disco.set(`${CARTELLA}rotta.txt`, INTERO.slice(0, 3))
        s.disco.set(`${CARTELLA}altra.txt`, INTERO.slice(0, 3))

        await s.service.reconcilePending()

        expect([...s.disco.keys()]).toEqual([`${CARTELLA}altra.txt`])
        expect((await s.repository.getVaultFile('rotta'))?.status).toBe('failed')
    })

    it('E-02 a complete copy is not deleted', async () => {
        const s = scena()
        await s.riga('completa', inSospeso)
        s.disco.set(`${CARTELLA}completa.txt`, INTERO)

        await s.service.reconcilePending()

        expect(s.disco.has(`${CARTELLA}completa.txt`)).toBe(true)
    })

    it('E-03 a copy still running is neither failed nor deleted', async () => {
        const s = scena()
        let finisci!: (valore: unknown) => void
        s.analyze.mockReturnValue(new Promise((ok) => { finisci = ok }))
        s.filesystem.writeFile.mockImplementationOnce(async ({ path }) => {
            s.disco.set(path, INTERO.slice(0, 1))
            await s.service.reconcilePending()
            expect(s.disco.has(path)).toBe(true)
            s.disco.set(path, INTERO)
        })
        const aggiunta = s.service.ingest(allegato(INTERO))
        finisci(await analisi(INTERO))
        await aggiunta

        expect((await s.repository.getVaultFile('nuovo'))?.status).toBe('available')
        expect(s.disco.get(`${CARTELLA}nuovo.txt`)).toEqual(INTERO)
    })

    it('E-04 a copy running in ANOTHER window is neither deleted nor failed', async () => {
        const s = scena()
        const grande = new Uint8Array(200 * 1024).fill(7)
        s.analyze.mockResolvedValue(await analisi(grande))
        const appendi = s.filesystem.appendFile.getMockImplementation()!
        let aMeta: string | undefined
        s.filesystem.appendFile.mockImplementationOnce(async (pezzo) => {
            await s.finestra().reconcilePending()
            aMeta = (await s.repository.getVaultFile('nuovo'))?.status
            await appendi(pezzo)
        })

        await s.service.ingest(allegato(grande))

        expect(s.disco.get(`${CARTELLA}nuovo.txt`)?.byteLength).toBe(grande.byteLength)
        expect(aMeta).toBe('pending')
        expect(await s.repository.getVaultFile('nuovo')).toMatchObject({ status: 'available', failure_code: null })
    })

    it('E-05 a row failed by another window before the first byte becomes available when the copy ends', async () => {
        const s = scena()
        s.analyze.mockResolvedValue(await analisi(INTERO))
        s.filesystem.mkdir.mockImplementationOnce(async () => {
            await s.finestra().reconcilePending()
            expect((await s.repository.getVaultFile('nuovo'))?.status).toBe('failed')
            return undefined
        })

        await s.service.ingest(allegato(INTERO))

        expect(await s.repository.getVaultFile('nuovo')).toMatchObject({
            status: 'available', failure_code: null, private_uri: `${CARTELLA}nuovo.txt`,
        })
    })

    it('E-06 a half file touched minutes ago waits, and goes at a later start', async () => {
        const s = scena()
        const path = `${CARTELLA}fresca.txt`
        await s.riga('fresca', inSospeso)
        s.disco.set(path, INTERO.slice(0, 3))
        s.toccato.set(path, Date.now() - 9 * MINUTO)

        await s.service.reconcilePending()
        expect(s.disco.has(path)).toBe(true)
        expect((await s.repository.getVaultFile('fresca'))?.status).toBe('pending')

        s.toccato.set(path, Date.now() - 11 * MINUTO)
        await s.service.reconcilePending()
        expect(s.disco.has(path)).toBe(false)
        expect((await s.repository.getVaultFile('fresca'))?.status).toBe('failed')
    })

    it.each([
        ['without a date', undefined],
        ['dated in the future', Date.now() + 60 * MINUTO],
    ])('E-07 a half file %s is not deleted', async (_caso, data) => {
        const s = scena()
        const path = `${CARTELLA}strana.txt`
        await s.riga('strana', inSospeso)
        s.disco.set(path, INTERO.slice(0, 3))
        s.toccato.set(path, data)

        await s.service.reconcilePending()

        expect(s.disco.has(path)).toBe(true)
    })
})
