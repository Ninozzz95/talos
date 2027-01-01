import { describe, expect, it } from 'vitest'
import { talosIsEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { talosChatDiscardedByModeSwitch, talosSwitchChatMode } from '@/lib/chat/modeSwitch'
import { createTalosEphemeralRoutingRepository } from '@/repositories/ephemeralRoutingRepository'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'

/**
 * Switching between incognito and normal opens a NEW chat rather than
 * converting the one you are in — an id decides which side a chat is written
 * to, and an id cannot change under a session that already exists. So every
 * press leaves a chat behind, and something has to decide its fate.
 *
 * That decision was written three times, in three places, with three different
 * guards: the sidebar checked whether the chat was empty, the chat screen
 * asserted in a comment that it always was, and leaving incognito checked
 * nothing at all. Two of those were right by placement rather than by rule.
 * One rule, stated once, is the point of this file.
 */
const EMPTY_ORDINARY = { leaving: 'local-7', arrived: 'tmp-local-8', leavingWasEmpty: true }

describe('what a mode switch throws away', () => {
    /** Otherwise every press left a blank chat in the history. */
    it('discards the blank chat it replaced', () => {
        expect(talosChatDiscardedByModeSwitch(EMPTY_ORDINARY)).toBe('local-7')
    })

    /**
     * The one that matters. The chat menu offers incognito from ANY chat, so
     * this input is reachable with a conversation on screen — and answering
     * "discard" would destroy it, unasked, with no confirmation and no undo.
     */
    it('keeps a chat that has something in it', () => {
        expect(talosChatDiscardedByModeSwitch({ ...EMPTY_ORDINARY, leavingWasEmpty: false })).toBeNull()
    })

    /**
     * The opposite direction, and not a contradiction: an incognito chat is
     * discarded even full, because that is the promise it was opened on —
     * «sparisce quando esci».
     */
    it('discards an incognito chat even when it has something in it', () => {
        expect(talosChatDiscardedByModeSwitch({
            leaving: 'tmp-local-8', arrived: 'local-9', leavingWasEmpty: false,
        })).toBe('tmp-local-8')
    })

    /**
     * If the new chat was never created, `leaving` is still the chat on screen.
     * Discarding it would delete the conversation the user is looking at
     * because an earlier step failed — the worst possible response to a
     * failure.
     */
    it('discards nothing when the switch did not actually move', () => {
        expect(talosChatDiscardedByModeSwitch({
            leaving: 'local-7', arrived: 'local-7', leavingWasEmpty: true,
        })).toBeNull()
    })

    it('discards nothing when there was no chat to leave', () => {
        expect(talosChatDiscardedByModeSwitch({
            leaving: null, arrived: 'tmp-local-8', leavingWasEmpty: true,
        })).toBeNull()
    })
})

/** The id a temporary chat really has: the mark is in the id. */
const TEMP = 'tmp-local-8'

async function campoVero(load: (scope: string) => Promise<string>, save: (scope: string, testo: string) => Promise<void>) {
    const { createTalosMobileComposerDraftController } = await import('@/composables/useTalosMobileComposerDraft')
    return createTalosMobileComposerDraftController({ translate: ((chiave: string) => chiave) as never, debounceMs: 60_000, maxWaitMs: 60_000, load, save })
}

describe('talosSwitchChatMode, il gesto unico del menu e della schermata', () => {
    function banco(messaggi: number, crea: () => void = () => undefined, bozze: Record<string, string> = {}, aperta: string | null = 'local-7') {
        const passi: string[] = []
        const activeSession: { value: { id: string } | null } = { value: aperta ? { id: aperta } : null }
        const chat = {
            activeSession,
            messages: Array.from({ length: messaggi }) as unknown[],
            loadComposerDraft: async (scope: string) => bozze[scope] ?? '',
            loadComposerAttachments: async (scope: string) => (bozze.allegati === scope ? [{ id: 'a' }] : []),
            saveComposerDraft: async (testo: string, scope: string) => {
                if (bozze.rotta) throw new Error('disk full')
                bozze[scope] = testo
            },
        }
        const controllo = {
            chat,
            sessionLifecycle: {
                newSession: async (scelte?: { ephemeral?: boolean }) => {
                    crea()
                    passi.push(scelte?.ephemeral ? 'temporanea' : 'normale')
                    activeSession.value = { id: scelte?.ephemeral ? TEMP : 'local-8' }
                    chat.messages = []
                },
            },
            deleteSession: async (id: string) => { passi.push('via ' + id) },
        } as unknown as Parameters<typeof talosSwitchChatMode>[0]
        return { passi, controllo }
    }

    it('la chat nuova esiste e si mostra prima che quella vuota se ne vada', async () => {
        const { passi, controllo } = banco(0)
        await talosSwitchChatMode(controllo, true, () => passi.push('mostrata'))
        expect(passi).toEqual(['temporanea', 'mostrata', 'via local-7'])
    })

    it('una chat con messaggi resta, anche se la nuova è vuota', async () => {
        const { passi, controllo } = banco(3)
        await talosSwitchChatMode(controllo, false)
        expect(passi).toEqual(['normale'])
    })

    it('se la nuova non nasce, l\'errore arriva a chi chiama e non si cancella niente', async () => {
        const { passi, controllo } = banco(0, () => { throw new Error('archivio chiuso') })
        await expect(talosSwitchChatMode(controllo, true, () => passi.push('mostrata'))).rejects.toThrow('archivio chiuso')
        expect(passi).toEqual([])
    })

    /** Tablet, 31/12/2026: a draft typed in a new chat, then «Temporary chat», and the text was gone without a question. */
    it('la bozza di una chat normale vuota segue la persona in quella temporanea', async () => {
        const bozze: Record<string, string> = { 'local-7': 'Domanda a metà' }
        const { passi, controllo } = banco(0, undefined, bozze)
        await talosSwitchChatMode(controllo, true)
        expect(bozze[TEMP]).toBe('Domanda a metà')
        expect(passi.at(-1)).toBe('via local-7')
    })

    /** The question on the way out says «you will lose the draft»: a text typed in a temporary chat never leaves it. */
    it('⛔ la bozza di una temporanea non passa mai alla normale, vuota o con messaggi', async () => {
        for (const messaggi of [0, 3]) {
            const bozze: Record<string, string> = { 'tmp-1': 'segreto' }
            const { passi, controllo } = banco(messaggi, undefined, bozze, 'tmp-1')
            await talosSwitchChatMode(controllo, false)
            expect([passi, bozze]).toEqual([['normale', 'via tmp-1'], { 'tmp-1': 'segreto' }])
        }
    })

    it('⛔ col deposito vero e il campo vero: uscendo da una temporanea niente arriva al disco', async () => {
        const [disco, memoria] = [createMemoryChatRepository(), createMemoryChatRepository()]
        const deposito = createTalosEphemeralRoutingRepository({ durable: disco, ephemeral: memoria, isEphemeral: talosIsEphemeralSessionId })
        const scritti: string[] = []
        const salva = disco.saveComposerDraft.bind(disco)
        disco.saveComposerDraft = async (scope, testo) => { scritti.push(`${scope}=${testo}`); await salva(scope, testo) }
        const nasce = (id: string) => deposito.createSession({ id, title: 'x', active_model_profile_id: null, created_at: '2026-12-31T10:00:00.000Z' })
        const attiva = { value: { id: 'tmp-1' } }
        await nasce('tmp-1')
        const campo = await campoVero((scope) => deposito.loadComposerDraft(scope), (scope, testo) => deposito.saveComposerDraft(scope, testo))
        await campo.activateScope('tmp-1')
        campo.updatePrompt('segreto')
        await talosSwitchChatMode({
            chat: { activeSession: attiva, messages: [], loadComposerDraft: deposito.loadComposerDraft, saveComposerDraft: (testo: string, scope: string) => deposito.saveComposerDraft(scope, testo), loadComposerAttachments: deposito.loadComposerAttachments },
            sessionLifecycle: { newSession: async () => { await campo.flush(); await nasce('local-9'); attiva.value = { id: 'local-9' }; await campo.activateScope('local-9') } },
            deleteSession: (id: string) => deposito.deleteSession(id),
        } as never, false)
        await campo.dispose()
        expect([campo.prompt.value, scritti.filter((riga) => riga.includes('segreto'))]).toEqual(['', []])
        expect([await disco.loadComposerDraft('local-9'), await memoria.loadComposerDraft('tmp-1')]).toEqual(['', ''])
    })

    it('⛔ chi scrive ancora nella vecchia mentre la nuova nasce non perde parole', async () => {
        const bozze: Record<string, string> = { 'local-7': 'ciao' }
        const { passi, controllo } = banco(0, undefined, bozze)
        const campo = await campoVero(async (scope) => bozze[scope] ?? '', async (scope, testo) => { bozze[scope] = testo })
        await campo.activateScope('local-7')
        const nasce = controllo.sessionLifecycle.newSession
        controllo.sessionLifecycle.newSession = async (scelte) => { campo.updatePrompt('ciao mondo'); await nasce(scelte); await campo.activateScope(TEMP) }
        await talosSwitchChatMode(controllo, true)
        expect([bozze[TEMP], campo.prompt.value, passi.at(-1)]).toEqual(['ciao mondo', 'ciao mondo', 'via local-7'])
        await campo.dispose()
    })

    it('⛔ chi ha già scritto nella nuova tiene tutti e due i testi', async () => {
        const bozze: Record<string, string> = { 'local-7': 'domanda lunga' }
        const { passi, controllo } = banco(0, undefined, bozze)
        const campo = await campoVero(async (scope) => bozze[scope] ?? '', async (scope, testo) => { bozze[scope] = testo })
        await campo.activateScope('local-7')
        await talosSwitchChatMode(controllo, true, () => { void campo.activateScope(TEMP).then(() => campo.updatePrompt('x')) })
        await campo.flush()
        expect([bozze[TEMP], campo.prompt.value].map((testo) => ['domanda lunga', 'x'].every((pezzo) => testo.includes(pezzo)))).toEqual([true, true])
        expect(passi.at(-1)).toBe('via local-7')
        await campo.dispose()
    })

    it('⛔ se la vecchia cresce dopo l\'unione, il testo scritto nella nuova resta', async () => {
        const bozze: Record<string, string> = { 'local-7': 'ciao', [TEMP]: 'x' }
        const { controllo } = banco(0, undefined, bozze)
        const salva = controllo.chat.saveComposerDraft
        controllo.chat.saveComposerDraft = async (testo, scope) => { await salva(testo, scope); bozze['local-7'] = 'ciao mondo' }
        await talosSwitchChatMode(controllo, true)
        expect(bozze[TEMP]).toBe('ciao mondo\nx')
    })

    it('⛔ una chat vuota con allegati nel vassoio, o con testi messi da parte, non si cancella', async () => {
        for (const resto of [{ allegati: 'local-7' }, { 'local-7.aside': '["altro"]' }] as Record<string, string>[]) {
            const bozze: Record<string, string> = { 'local-7': 'Guarda questo', ...resto }
            const { passi, controllo } = banco(0, undefined, bozze)
            await talosSwitchChatMode(controllo, true)
            expect([passi, bozze[TEMP]]).toEqual([['temporanea'], 'Guarda questo'])
        }
    })

    it('ciò che è ancora solo nel campo si salva prima, e il campo della chat nuova lo mostra', async () => {
        const bozze: Record<string, string> = {}
        const { controllo } = banco(0, undefined, bozze)
        const campo = await campoVero(async (scope) => bozze[scope] ?? '', async (scope, testo) => { bozze[scope] = testo })
        await campo.activateScope('local-7')
        campo.updatePrompt('Appena scritto')
        await talosSwitchChatMode(controllo, true, () => { void campo.activateScope(TEMP) })
        expect([campo.scope.value, campo.prompt.value, bozze[TEMP]]).toEqual([TEMP, 'Appena scritto', 'Appena scritto'])
        await campo.dispose()
    })

    it('senza una chat aperta la bozza di «nuova» passa a quella appena nata, e non resta doppia', async () => {
        const bozze: Record<string, string> = { new: 'Prima domanda' }
        const { passi, controllo } = banco(0, undefined, bozze, null)
        await talosSwitchChatMode(controllo, true)
        expect([bozze[TEMP], bozze.new, passi]).toEqual(['Prima domanda', '', ['temporanea']])
    })

    it('una chat con messaggi si tiene la sua bozza', async () => {
        const bozze: Record<string, string> = { 'local-7': 'Resta qui' }
        const { controllo } = banco(2, undefined, bozze)
        await talosSwitchChatMode(controllo, true)
        expect(bozze).toEqual({ 'local-7': 'Resta qui' })
    })

    it('se la bozza non si riesce a portare, la chat che la tiene non si cancella', async () => {
        const bozze: Record<string, string> = { 'local-7': 'Non perdermi', rotta: 'sì' }
        const { passi, controllo } = banco(0, undefined, bozze)
        await talosSwitchChatMode(controllo, true)
        expect([passi, bozze['local-7']]).toEqual([['temporanea'], 'Non perdermi'])
    })
})
