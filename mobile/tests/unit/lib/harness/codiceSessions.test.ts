import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import type { TalosChatRepository } from '@/repositories/chatRepository'

// The real singleton wraps a lazy SQLite connection (native, unavailable
// under Vitest) — swapped for the SAME in-memory repository the app itself
// uses for ephemeral/temporary chats: a full real implementation of the
// interface, not a hand-rolled partial mock.
const repo = vi.hoisted(() => ({ current: null as TalosChatRepository | null }))
vi.mock('@/repositories/productionChatRepositorySingleton', () => ({
    get productionChatRepository() { return repo.current },
}))

// R3-CODICE: the settings singleton, faked with only what the deletion reads and writes (fake data, no real preferences).
interface FintaPolicy { revision: number; included_file_ids: string[]; excluded_file_ids: string[] }
type FinteImpostazioni = { state: { shell: { library_context_policy: FintaPolicy | null } } }
const impostazioni = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => impostazioni.current }))

import { createCodiceSession, deleteCodiceSession, findCodiceSession, listCodiceSessions } from '@/lib/harness/codiceSessions'

beforeEach(() => {
    repo.current = createMemoryChatRepository()
})

describe('codiceSessions (28/8) — real, local-first sessions, tagged not stored separately', () => {
    it('createCodiceSession tags the row metadata.codice=true, derived title trimmed and collapsed', async () => {
        const created = await createCodiceSession('  fix   the   thing  ')
        expect(created.title).toBe('fix the thing')
        expect(created.metadata.codice).toBe(true)
    })

    it('listCodiceSessions returns only codice-tagged rows, never a plain chat session', async () => {
        await repo.current?.createSession({
            id: 'plain-chat', title: 'A real chat', active_model_profile_id: null, created_at: new Date().toISOString(),
        })
        const codeSession = await createCodiceSession('a code task')

        const list = await listCodiceSessions()

        expect(list.map((s) => s.id)).toEqual([codeSession.id])
        expect(list.map((s) => s.id)).not.toContain('plain-chat')
    })

    it('listCodiceSessions orders most-recently-updated first', async () => {
        // Explicit, distinct timestamps rather than two back-to-back
        // `createCodiceSession` calls: this tests `listCodiceSessions`'s OWN
        // sort, decoupled from whether two real-clock calls in the same
        // synchronous test tick happen to land in different milliseconds.
        await repo.current?.createSession({
            id: 'older', title: 'older task', active_model_profile_id: null,
            created_at: '2026-01-01T00:00:00.000Z', metadata: { codice: true },
        })
        await repo.current?.createSession({
            id: 'newer', title: 'newer task', active_model_profile_id: null,
            created_at: '2026-01-02T00:00:00.000Z', metadata: { codice: true },
        })

        const list = await listCodiceSessions()
        expect(list.map((session: { id: string }) => session.id)).toEqual(['newer', 'older'])
    })

    it('findCodiceSession resolves an id from the codice-tagged set', async () => {
        const created = await createCodiceSession('find me')
        expect((await findCodiceSession(created.id))?.id).toBe(created.id)
    })

    it('findCodiceSession — verso contrario: an unknown id, an empty id, and a REAL plain-chat id all resolve to null', async () => {
        const plainChat = await repo.current?.createSession({
            id: 'a-real-chat-not-code', title: 'Just a chat', active_model_profile_id: null, created_at: new Date().toISOString(),
        })
        expect(await findCodiceSession('not-a-real-id')).toBeNull()
        expect(await findCodiceSession('')).toBeNull()
        expect(await findCodiceSession(plainChat?.id ?? '')).toBeNull()
    })
})

/*
 * ⛔⛔ Telefono 0.1.55, R3 dal Codice (decisione dell'owner 11/12 11:41, «Toglierlo alla cancellazione»): la sessione Codice sta nella
 * STESSA tabella delle chat e le sue ricevute se ne vanno con lei. Cancellata dal Codice (`deleteCodiceSession`, che non passa dal
 * controller della chat), l'inclusione GLOBALE messa dal modello da quella sessione esce come dalla Chat. Il file resta; la scelta della
 * persona resta; dopo il passo una tantum, con le impostazioni non lette o con la ricevuta in un'altra chat non si tocca niente.
 */
describe('R3 dal Codice: deleteCodiceSession passa dalla stessa ripulitura della chat cancellata', () => {
    const fintaImpostazioni = (caso: string) => {
        const state = { shell: { library_context_policy: {
            schema_version: 1, revision: 5, enabled: true, mode: 'broad_compat_v1',
            included_file_ids: ['scelto', 'qui-a'], excluded_file_ids: [] as string[], updated_at: '2026-12-01T11:00:00.000Z',
        } as FintaPolicy } }
        const setLibraryContextPolicy = vi.fn(async (patch: Partial<FintaPolicy>, attesa: number) => {
            if (caso === 'scrittura-fallita') throw new Error('scrittura fallita')
            const ora = state.shell.library_context_policy
            if (ora.revision !== attesa) throw new Error('revisione cambiata')
            state.shell.library_context_policy = { ...ora, ...patch, revision: ora.revision + 1 }
            return state.shell.library_context_policy
        })
        return {
            state,
            setLibraryContextPolicy,
            inclusioniGlobaliDelModelloTolte: () => caso === 'passo-fatto',
            impostazioniLette: () => caso !== 'non-lette',
        }
    }
    const ricevuta = (id: string, sessione: string, rev: number) => repo.current!.appendToolActivity({
        id, session_id: sessione, message_id: null, operation: 'tool.library_context_policy_update', status: 'succeeded',
        payload: { action: 'write', input: { action: 'include_files', scope: 'global', expected_revision: rev, file_ids: ['qui-a', 'scelto'] } },
        evidence: { contract: 'talos.library-context-policy-receipt/1', receipt_id: `ric-${id}`, scope: 'global', session_id: null,
            previous_revision: rev, applied_revision: rev + 1, action: 'include_files', created_at: '2026-12-01T11:00:00.000Z',
            before: { enabled: true, mode: 'broad_compat_v1', included_file_ids: ['scelto'], excluded_file_ids: [] } },
        created_at: '2026-12-01T11:00:00.000Z',
    })

    it('R3-CODICE-01 la sessione Codice cancellata porta via l inclusione globale del modello, non il file né le scelte della persona', async () => {
        for (const caso of ['passo-fallito', 'altra-ricevuta', 'passo-fatto', 'non-lette', 'senza-ricevute'] as const) {
            repo.current = createMemoryChatRepository()
            const finte = fintaImpostazioni(caso)
            impostazioni.current = finte
            const codice = await createCodiceSession('una sessione Codice')
            const altra = await repo.current.createSession({
                id: 'chat-b', title: 'Una chat', active_model_profile_id: null, created_at: '2099-01-01T10:00:00.000Z',
            })
            if (caso !== 'senza-ricevute') await ricevuta('att-a', codice.id, 1)
            if (caso === 'altra-ricevuta') await ricevuta('att-b', altra.id, 3)
            const cancellaFile = vi.spyOn(repo.current, 'deleteVaultFile')

            await deleteCodiceSession(codice.id)

            expect((await repo.current.listSessions()).map((s) => s.id), caso).not.toContain(codice.id)
            const policy = finte.state.shell.library_context_policy
            if (caso === 'passo-fallito') {
                expect(policy).toMatchObject({ revision: 6, included_file_ids: ['scelto'], excluded_file_ids: [] })
            } else {
                expect(finte.setLibraryContextPolicy, caso).not.toHaveBeenCalled()
                expect(policy, caso).toMatchObject({ revision: 5, included_file_ids: ['scelto', 'qui-a'] })
            }
            // il file non si cancella mai
            expect(cancellaFile, caso).not.toHaveBeenCalled()
        }
    })

    it('R3-CODICE-01b senza una policy (impostazioni mai scritte) la sessione si cancella e non si scrive niente', async () => {
        const finte = fintaImpostazioni('passo-fallito')
        ;(finte as unknown as FinteImpostazioni).state.shell.library_context_policy = null
        impostazioni.current = finte
        const codice = await createCodiceSession('una sessione Codice')
        await ricevuta('att-a', codice.id, 1)

        await deleteCodiceSession(codice.id)

        expect((await listCodiceSessions()).map((s) => s.id)).not.toContain(codice.id)
        expect(finte.setLibraryContextPolicy).not.toHaveBeenCalled()
    })

    it('R3-CODICE-02 se la policy non si scrive la sessione resta, con la sua prova', async () => {
        impostazioni.current = fintaImpostazioni('scrittura-fallita')
        const codice = await createCodiceSession('una sessione Codice')
        await ricevuta('att-a', codice.id, 1)

        await expect(deleteCodiceSession(codice.id)).rejects.toThrow('scrittura fallita')

        expect((await listCodiceSessions()).map((s) => s.id)).toContain(codice.id)
        expect(await repo.current!.listSessionToolActivities(codice.id)).toHaveLength(1)
    })
})
