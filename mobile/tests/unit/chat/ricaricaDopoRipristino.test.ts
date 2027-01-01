import { describe, expect, it, vi } from 'vitest'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { createChatStore, type ChatCompletion } from '@/stores/chat'
import { talosTestT } from '../../helpers/talosTestI18n'

/**
 * Il ripristino scrive nel database da un'altra porta: lo store, che tiene in
 * memoria elenco e chat aperta, non se ne accorge da solo.
 */
async function harness() {
    let tick = 0
    const now = (): string => `2026-12-30T12:00:${String(tick++).padStart(2, '0')}.000Z`
    let sequence = 0
    const repository = createMemoryChatRepository({ now })
    const complete: ChatCompletion = async () => ({ text: 'detto', finishReason: 'stop' })
    const store = createChatStore(vi.fn(complete), {
        repository, makeId: () => `local-${++sequence}`, now, translate: talosTestT('en'),
    })
    await store.initialize()
    const aperta = await store.createSession('Aperta')
    await store.send('ciao', null)
    return { store, repository, aperta }
}

describe('dopo un ripristino', () => {
    it('elenco, titolo e messaggi della chat aperta vengono dal database, e lo stato non passa da «caricamento»', async () => {
        const { store, repository, aperta } = await harness()
        await repository.renameSession(aperta.id, 'Titolo della copia')
        await repository.appendMessage({ id: 'tornato', session_id: aperta.id, role: 'user', content: 'tornato', state: 'persisted' } as never)

        const attesa = store.reloadFromDisk()
        expect(store.state.persistenceStatus).toBe('ready')
        await attesa

        expect(store.activeSession.value).toMatchObject({ id: aperta.id, title: 'Titolo della copia' })
        expect(store.sessions.map((una) => una.title)).toEqual(['Titolo della copia'])
        expect(store.messages.map((uno) => uno.content)).toContain('tornato')
    })

    it('chi è in una chat temporanea ci resta', async () => {
        const { store, repository, aperta } = await harness()
        const temporanea = await store.createSession('Incognito', null, { ephemeral: true })
        await repository.renameSession(aperta.id, 'Titolo della copia')

        await store.reloadFromDisk()

        expect(store.activeSession.value?.id).toBe(temporanea.id)
        expect(store.sessions.find((una) => una.id === aperta.id)?.title).toBe('Titolo della copia')
    })

    it('⛔ un messaggio tolto da poco non ricompare', async () => {
        const { store, repository, aperta } = await harness()
        await store.send('resta', null)
        await store.hideMessageTurn(store.messages[0]!.id)
        expect(store.messages.map((uno) => uno.content)).toEqual(['resta', 'detto'])

        await store.reloadFromDisk()

        expect(store.messages.map((uno) => uno.content)).toEqual(['resta', 'detto'])
        expect((await repository.listMessages(aperta.id)).map((uno) => uno.content)).toEqual(['resta', 'detto'])
    })

    describe('⛔ la persona fa qualcosa MENTRE si rilegge', () => {
        /** La prima chiamata a quel metodo ha già letto, e aspetta: `via` la lascia finire. */
        function ferma(repository: object, nome: string) {
            const metodi = repository as Record<string, (...dati: unknown[]) => Promise<unknown>>
            const vero = metodi[nome]!.bind(repository)
            let via!: () => void
            let entrata!: () => void
            const porta = new Promise<void>((risolvi) => { via = risolvi })
            const dentro = new Promise<void>((risolvi) => { entrata = risolvi })
            let prima = true
            metodi[nome] = async (...dati) => {
                const esito = await vero(...dati)
                if (prima) {
                    prima = false
                    entrata()
                    await porta
                }
                return esito
            }
            return { via, dentro }
        }
        const testi = async (repository: Awaited<ReturnType<typeof harness>>['repository'], id: string) =>
            (await repository.listMessages(id)).map((uno) => uno.content)

        it.each(['listSessions', 'getActiveSessionId', 'listMessages', 'listSessionToolActivities'])('PRIVATA apre una chat temporanea (fermo in %s): ci resta, e ciò che scrive non finisce su disco', async (dove) => {
            const { store, repository, aperta } = await harness()
            const { via, dentro } = ferma(repository, dove)

            const rilettura = store.reloadFromDisk()
            await dentro
            const temporanea = await store.createSession('Incognito', null, { ephemeral: true })
            via()
            await rilettura
            await store.send('SEGRETO', null)

            expect(store.activeSession.value?.id).toBe(temporanea.id)
            expect(store.messages.map((uno) => uno.content)).toEqual(['SEGRETO', 'detto'])
            expect(await testi(repository, aperta.id)).toEqual(['ciao', 'detto'])
        })

        it('ALTRA apre un’altra chat: il messaggio va lì, e la chat di prima non lo riceve', async () => {
            const { store, repository, aperta } = await harness()
            const altra = await store.createSession('Altra')
            const { via, dentro } = ferma(repository, 'listSessionToolActivities')

            const rilettura = store.reloadFromDisk()
            await dentro
            await store.selectSession(aperta.id)
            via()
            await rilettura
            await store.send('per la prima', null)

            expect(store.activeSession.value?.id).toBe(aperta.id)
            expect(await testi(repository, aperta.id)).toEqual(['ciao', 'detto', 'per la prima', 'detto'])
            expect(await testi(repository, altra.id)).toEqual([])
        })

        it('INVIO scrive nella chat aperta: il messaggio e la risposta restano a schermo, e c’è anche ciò che ha portato la copia', async () => {
            const { store, repository, aperta } = await harness()
            const { via, dentro } = ferma(repository, 'listSessionToolActivities')
            await repository.renameSession(aperta.id, 'Titolo della copia')

            const rilettura = store.reloadFromDisk()
            await dentro
            await store.send('nuovo', null)
            via()
            await rilettura

            expect(store.messages.map((uno) => uno.content)).toEqual(['ciao', 'detto', 'nuovo', 'detto'])
            expect(store.activeSession.value?.title).toBe('Titolo della copia')
        })

        it('INVIO-02 il messaggio è già su disco ma non ancora a schermo: dopo la rilettura c’è una volta sola', async () => {
            const { store, repository } = await harness()
            const { via, dentro } = ferma(repository, 'appendMessage')

            const invio = store.send('nuovo', null)
            await dentro
            await store.reloadFromDisk()
            via()
            await invio

            expect(store.messages.map((uno) => uno.content)).toEqual(['ciao', 'detto', 'nuovo', 'detto'])
        })
    })
})
