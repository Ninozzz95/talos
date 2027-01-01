// @vitest-environment jsdom
import { talosPlanFor } from '@/lib/tools/planStore'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createSqliteChatRepository } from '@/repositories/sqliteChatRepository'
import type { TalosChatRepository, TalosLocalToolActivity } from '@/repositories/chatRepository'
import { TALOS_CHAT_DATABASE_UPGRADES } from '@/persistence/chatDatabaseSchema'
import { talosEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import type { TalosToolAuthorizationCheckpointV1 } from '@/lib/tools/toolAuthorizationCheckpoint'
import { creaUnaContinuazione } from '@/lib/tools/unaContinuazione'
import { talosRevocaPiani } from '@/lib/tools/planStore'
import { talosConcessioniDopoUnNo, talosNegatiNellaRisposta } from '@/lib/tools/negatiNellaRisposta'
import { applyTalosToolAuthorizationGrant, TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import type { TalosToolAction } from '@/lib/tools/permissionTypes'
import { __resetToastsForTests, useTalosMobileToasts } from '@/stores/toasts'
import { createSqlJsConnection } from '../repositories/sqlJsConnection'
import { talosTestT } from '../../helpers/talosTestI18n'

/**
 * L'app e la barra sono due WebView con lo stesso archivio: dopo un permesso una sola delle due continua la risposta. Controller,
 * ciclo degli attrezzi, coordinatore dei permessi e SQLite sono veri; finti sono il fornitore e le Web Locks (jsdom non le ha).
 */
const provider = vi.hoisted(() => ({ complete: vi.fn() }))
vi.mock('@/lib/chat/providerRegistry', () => ({
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: 'calm-test', provider: id, displayName: 'Calm test',
            chatCompatibility: 'supported', inputModalities: ['text'],
            outputModalities: ['text'], supportedParameters: ['tools'],
        }] }),
        complete: provider.complete,
        streamComplete: provider.complete,
    }),
}))
vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))

const controllers: ReturnType<typeof createChatController>[] = []
const fine = { text: 'Ho salvato la nota della spesa.', model: 'calm-test', finishReason: 'stop' }

async function archivio() {
    const nuda = await createSqlJsConnection()
    for (const upgrade of TALOS_CHAT_DATABASE_UPGRADES) for (const statement of upgrade.statements) await nuda.execute(statement)
    // Due connessioni allo stesso archivio: le transazioni si mettono in fila, come fa SQLite.
    let coda = Promise.resolve()
    const vista = () => {
        let libera: () => void = () => undefined
        return {
            ...nuda,
            beginTransaction: async () => {
                const prima = coda
                coda = new Promise<void>((risolvi) => { libera = risolvi })
                await prima
                await nuda.beginTransaction()
            },
            commitTransaction: async () => { try { await nuda.commitTransaction() } finally { libera() } },
            rollbackTransaction: async () => { try { await nuda.rollbackTransaction() } finally { libera() } },
        }
    }
    return {
        note: async () => (await nuda.query('SELECT 1 FROM talos_notes')).length,
        permessi: async () => (await nuda.query("SELECT status FROM talos_chat_tool_activities WHERE operation = 'tool.authorization' ORDER BY rowid"))
            .map((riga) => riga.status),
        decisioni: async () => (await nuda.query("SELECT payload_json FROM talos_chat_tool_activities WHERE operation = 'tool.authorization' ORDER BY rowid"))
            .flatMap((riga) => JSON.parse(String(riga.payload_json)).checkpoint.requests.map((richiesta: { decision: string }) => richiesta.decision)),
        /** La domanda diventa quella su un file di un'altra chat, che non resta mai in sospeso. */
        diUnAltraChat: async () => {
            const [riga] = await nuda.query("SELECT payload_json FROM talos_chat_tool_activities WHERE operation = 'tool.authorization'")
            const payload = JSON.parse(String(riga!.payload_json))
            Object.assign(payload.checkpoint.requests[0], { allow_persistent: false, altra_chat: { file_id: 'f1', file_name: 'conti.pdf' } })
            await nuda.execute("UPDATE talos_chat_tool_activities SET payload_json = '" + JSON.stringify(payload).replaceAll("'", "''") + "' WHERE operation = 'tool.authorization'")
        },
        deposito: () => {
            const connessione = vista()
            return createSqliteChatRepository({ platform: 'web', connect: async () => connessione, persist: async () => undefined, close: async () => undefined })
        },
    }
}

async function apri(repository: TalosChatRepository) {
    const state = reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' },
        shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null },
        tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: { notes_create: true },
        tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS,
        local_engine_probe: { consent: 'declined' },
    })
    const controller = createChatController({
        translate: talosTestT('it'), chatRepository: repository,
        transport: { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) },
        hasKey: async () => true, getKey: async () => 'fake-key', getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)),
            grantToolAuthorization: async (tool: string, azioni: readonly TalosToolAction[]) => {
                const ora = state.tool_authorizations
                state.tool_authorizations = applyTalosToolAuthorizationGrant(ora, tool, azioni, ora.revision, new Date().toISOString())
            },
            effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps)
    controllers.push(controller)
    await controller.init()
    return Object.assign(controller, { sempre: () => Object.keys(state.tool_authorizations.grants) })
}

/** Le Web Locks del browser: condivise fra le schermate, in fila per nome, lasciate da sole quando muore la pagina che le tiene. */
interface Presa { name: string; mode: string; muori(): void }
let tenute: Presa[] = []
function webLocks() {
    tenute = []
    const attese: Array<{ name: string; mode: string; via(): void }> = []
    const libera = (name: string, mode: string) => !tenute.some((presa) => presa.name === name && (mode !== 'shared' || presa.mode !== 'shared'))
    const smista = () => {
        for (const attesa of [...attese]) {
            if (!libera(attesa.name, attesa.mode)) continue
            attese.splice(attese.indexOf(attesa), 1)
            attesa.via()
        }
    }
    return {
        request: async (name: string, opzioni: { mode?: string; ifAvailable?: boolean } | (() => Promise<unknown>), chiamata?: (presa: unknown) => Promise<unknown>) => {
            const fai = (chiamata ?? opzioni) as (presa: unknown) => Promise<unknown>
            const { mode = 'exclusive', ifAvailable = false } = typeof opzioni === 'function' ? {} : opzioni
            if (!libera(name, mode)) {
                if (ifAvailable) return fai(null)
                await new Promise<void>((via) => { attese.push({ name, mode, via: () => { via() } }) })
            }
            let muori: () => void = () => undefined
            const morte = new Promise<void>((risolvi) => { muori = risolvi })
            const presa = { name, mode, muori }
            tenute.push(presa)
            // Alla pagina morta la richiesta non torna più: non deve poter fare altro.
            const esito = fai({ name, mode })
            const viva = await Promise.race([esito.then(() => true, () => true), morte.then(() => false)])
            tenute.splice(tenute.indexOf(presa), 1)
            smista()
            return viva ? esito : new Promise(() => undefined)
        },
        query: async () => ({ held: [...tenute], pending: attese.map(({ name }) => ({ name })) }),
    }
}
const conLeSerrature = (locks: unknown) => Object.defineProperty(navigator, 'locks', { value: locks, configurable: true })
/** Muore la pagina che sta rispondendo (l'altra, in attesa, non tiene niente). */
const muoreChiRisponde = () => { [...tenute].forEach((presa) => presa.muori()) }

const chiede = (id: string, title: string) => ({
    text: '', model: 'calm-test', finishReason: 'tool_calls',
    toolCalls: [{ id, name: 'notes_create', arguments: JSON.stringify({ title, content: 'x' }) }],
})
/** Un giro del modello che finisce quando lo dice la prova, o con lo Stop. */
function sospeso() {
    let rispondi: (esito: unknown) => void = () => undefined
    const giro = (_r: unknown, _k: unknown, flusso?: { signal?: AbortSignal }) => new Promise((risolvi, rifiuta) => {
        rispondi = risolvi
        flusso?.signal?.addEventListener('abort', () => rifiuta(new DOMException('Stopped', 'AbortError')))
    })
    return { giro, rispondi: (esito: unknown) => rispondi(esito) }
}
type Schermata = Awaited<ReturnType<typeof apri>>
const giri = () => provider.complete.mock.calls.length
const fino = (controllo: () => unknown) => vi.waitFor(controllo, { timeout: 5_000, interval: 10 })
const unPo = () => vi.advanceTimersByTimeAsync(300)
const decidi = (schermata: Schermata, decisione: 'allow_once' | 'allow_turn' | 'always_allow' | 'deny') =>
    void schermata.decideToolAuthorization(schermata.pendingToolAuthorizations.value[0]!.request_id, decisione)
const risposte = async (deposito: TalosChatRepository, sessione: string, testo = fine.text) =>
    (await deposito.listMessages(sessione)).filter((riga) => riga.role === 'assistant' && riga.content === testo).length
const nonFaNiente = (schermata: Schermata) => {
    expect(schermata.chat.state.sending).toBe(false)
    expect(schermata.chat.state.lastError).toBeNull()
    expect(schermata.pendingToolAuthorizations.value).toEqual([])
    expect(schermata.toolAuthorizationRecoveries.value).toEqual([])
}

/** L'app ha avuto il permesso e il modello sta scrivendo la risposta. */
async function continuazioneViva(decisione: 'allow_once' | 'deny' = 'allow_once') {
    const banco = await archivio()
    const app = await apri(banco.deposito())
    const vivo = sospeso()
    provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockImplementationOnce(vivo.giro)
    await app.send('Salva la nota')
    const sessione = app.chat.activeSession.value!.id
    decidi(app, decisione)
    await fino(() => expect(giri()).toBe(2))
    return { banco, app, vivo, sessione }
}

type Scrittura = Parameters<TalosChatRepository['updateToolActivity']>[1]
type Prima = (dati: Scrittura) => Promise<unknown> | undefined
interface Lento { app?: Prima; barra?: Prima }
/** Una schermata le cui scritture sul permesso aspettano (o falliscono) quando lo dice la prova. */
const rallenta = (vero: TalosChatRepository, prima: Prima = () => undefined): TalosChatRepository => ({
    ...vero,
    updateToolActivity: async (id, dati) => {
        await prima(dati)
        return vero.updateToolActivity(id, dati)
    },
})
const diceNo = (dati: Scrittura) => JSON.stringify(dati.payload ?? {}).includes('"decision":"deny"')
function cancello() {
    let apriti: () => void = () => undefined
    const aperto = new Promise<void>((risolvi) => { apriti = risolvi })
    return { aperto, apriti: () => apriti() }
}

/** Non dice d'aver fatto niente: dopo un «No», un «Ho salvato…» farebbe partire il sollecito del ciclo, cioè un giro in più. */
const neutra = { ...fine, text: 'Va bene.' }
/** Una domanda aperta in tutte e due le schermate; l'app risponde mentre lavora in un'altra chat, quindi l'attrezzo non è partito. */
async function rispostoMaNonPartito(decisione: Parameters<typeof decidi>[1] ='allow_once', lento: Lento = {}) {
    const banco = await archivio()
    const app = await apri(rallenta(banco.deposito(), lento.app))
    const altrove = sospeso()
    provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockImplementationOnce(altrove.giro).mockResolvedValue(neutra)
    await app.send('Salva la nota')
    const sessione = app.chat.activeSession.value!.id
    const barra = await apri(rallenta(banco.deposito(), lento.barra))
    await app.newSession()
    void app.send('Raccontami altro')
    await fino(() => expect(giri()).toBe(2))
    decidi(app, decisione)
    await fino(async () => expect(await banco.decisioni()).toEqual([decisione]))
    await unPo()
    expect(giri()).toBe(2)
    return { banco, app, barra, altrove, sessione }
}
/** L'app ha avuto il «Sì» e l'attrezzo è partito, ma la nota si salva solo quando si apre la porta. */
async function aMeta(prima?: Prima) {
    const banco = await archivio()
    const porta = cancello()
    const sotto = rallenta(banco.deposito(), prima)
    const app = await apri({ ...sotto, createNote: async (nota) => {
        await porta.aperto
        return sotto.createNote(nota)
    } })
    provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockResolvedValue(fine)
    await app.send('Salva la nota')
    decidi(app, 'allow_once')
    await fino(async () => expect(await banco.permessi()).toEqual(['recovery_required']))
    return { banco, app, porta }
}
const avvisi = () => useTalosMobileToasts().items.value.map((avviso) => avviso.message)
const TROPPO_TARDI = talosTestT('it')('chat.toolAuthorizationTooLate')
const GIA_NEGATO = talosTestT('it')('chat.toolAuthorizationAlreadyDenied')

// Le attese di `fino` arrivano a 5 secondi: devono dire che cosa mancava prima che scada la prova.
vi.setConfig({ testTimeout: 20_000 })
beforeEach(() => {
    __resetToastsForTests()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    provider.complete.mockReset()
    conLeSerrature(webLocks())
})
afterEach(() => {
    controllers.splice(0).forEach((c) => c.dispose())
    vi.useRealTimers()
    Reflect.deleteProperty(navigator, 'locks')
})

describe('una sola schermata continua la risposta dopo un permesso', () => {
    it('CONT-01 app e barra ripartono insieme: un giro, una risposta, un attrezzo', async () => {
        const { banco, sessione } = await continuazioneViva()
        muoreChiRisponde()
        conLeSerrature(webLocks())
        const vivo = sospeso()
        provider.complete.mockReset().mockImplementation(vivo.giro)
        const deposito = banco.deposito()
        const aperte = [apri(deposito), apri(banco.deposito())]
        await fino(() => expect(giri()).toBeGreaterThan(0))
        await unPo()
        expect(giri()).toBe(1)
        vivo.rispondi(fine)
        for (const schermata of await Promise.all(aperte)) nonFaNiente(schermata)
        await unPo()
        expect(giri()).toBe(1)
        expect(await risposte(deposito, sessione)).toBe(1)
        expect(await banco.note()).toBe(1)
        expect(await banco.permessi()).toEqual(['succeeded'])
    })

    it.each([['allow_once', 1], ['deny', 0]] as const)('CONT-02 barra aperta mentre l app risponde (%s): si apre, tace, e rileggendo vede la risposta', async (decisione, note) => {
        const { banco, vivo, sessione } = await continuazioneViva(decisione)
        const prima = await banco.deposito().listMessages(sessione)
        const barra = await apri(banco.deposito())
        await unPo()
        nonFaNiente(barra)
        expect(giri()).toBe(2)
        expect(await banco.deposito().listMessages(sessione)).toEqual(prima)
        expect(await banco.permessi()).toEqual(['pending'])

        vivo.rispondi(fine)
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        nonFaNiente(barra)
        expect(giri()).toBe(2)
        await barra.chat.selectSession(sessione)
        expect(barra.chat.messages.filter((riga) => riga.content === fine.text)).toHaveLength(1)
        expect(await banco.note()).toBe(note)
    })

    it('CONT-03 la prima schermata muore: chi aspettava riparte da solo, una volta', async () => {
        const { banco, sessione } = await continuazioneViva()
        const barra = await apri(banco.deposito())
        const terza = await apri(banco.deposito())
        await unPo()
        expect(giri()).toBe(2)
        provider.complete.mockResolvedValue(fine)
        muoreChiRisponde()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        expect(giri()).toBe(3)
        expect(await risposte(banco.deposito(), sessione)).toBe(1)
        expect(await banco.note()).toBe(1)
        nonFaNiente(barra)
        nonFaNiente(terza)
    })

    it('CONT-04 muore dopo aver scritto la risposta: chi aspettava chiude il permesso senza chiamare il modello', async () => {
        const banco = await archivio()
        const deposito = banco.deposito()
        const app = await apri({ ...deposito, updateToolActivity: (id, dati) =>
            dati.status === 'succeeded' ? new Promise(() => undefined) : deposito.updateToolActivity(id, dati) })
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockResolvedValue(fine)
        await app.send('Salva la nota')
        const sessione = app.chat.activeSession.value!.id
        decidi(app, 'allow_once')
        await fino(async () => expect(await risposte(deposito, sessione)).toBe(1))
        const barra = await apri(banco.deposito())
        await unPo()
        expect(await banco.permessi()).toEqual(['pending'])
        muoreChiRisponde()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        expect(giri()).toBe(2)
        expect(await risposte(deposito, sessione)).toBe(1)
        nonFaNiente(barra)
    })

    it('CONT-05 due permessi di fila: la barra vede il secondo, lo concede, e il tocco dopo nell app non rifà niente', async () => {
        const { banco, app, vivo, sessione } = await continuazioneViva()
        const barra = await apri(banco.deposito())
        vivo.rispondi(chiede('n2', 'Farmacia'))
        await fino(() => expect(app.pendingToolAuthorizations.value).toHaveLength(1))
        await fino(() => expect(barra.pendingToolAuthorizations.value).toHaveLength(1))
        const secondo = sospeso()
        provider.complete.mockImplementationOnce(secondo.giro)
        decidi(barra, 'allow_once')
        await fino(() => expect(giri()).toBe(3))
        expect(await banco.note()).toBe(2)

        decidi(app, 'deny')
        await fino(() => expect(app.pendingToolAuthorizations.value).toEqual([]))
        await unPo()
        nonFaNiente(app)
        secondo.rispondi(fine)
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded', 'succeeded']))
        await unPo()
        nonFaNiente(app)
        nonFaNiente(barra)
        expect(giri()).toBe(3)
        expect(await banco.note()).toBe(2)
        expect(await risposte(banco.deposito(), sessione)).toBe(1)
    })

    it('CONT-06 permesso dato nella barra, poi toccato anche nell app; la barra muore: l app riparte senza rifare l attrezzo', async () => {
        const banco = await archivio()
        const app = await apri(banco.deposito())
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockImplementationOnce(sospeso().giro).mockResolvedValue(fine)
        await app.send('Salva la nota')
        const sessione = app.chat.activeSession.value!.id
        const barra = await apri(banco.deposito())
        decidi(barra, 'allow_once')
        await fino(() => expect(giri()).toBe(2))
        decidi(app, 'allow_once')
        await fino(() => expect(app.pendingToolAuthorizations.value).toEqual([]))
        await unPo()
        nonFaNiente(app)
        expect(giri()).toBe(2)
        muoreChiRisponde()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        expect(giri()).toBe(3)
        expect(await banco.note()).toBe(1)
        expect(await risposte(banco.deposito(), sessione)).toBe(1)
    })

    it.each(['Stop', 'errore'])('CONT-07 %s nella prima schermata: chi aspettava non rilancia ciò che è finito così', async (come) => {
        const { banco, app, vivo, sessione } = await continuazioneViva()
        const barra = await apri(banco.deposito())
        await unPo()
        // Senza niente a schermo un flusso caduto si riprova intero, nella stessa schermata: due chiamate per lo stesso giro.
        const chiamate = come === 'Stop' ? 2 : 3
        provider.complete.mockRejectedValueOnce(new Error('rete'))
        if (come === 'Stop') app.chat.stopStreaming()
        else vivo.rispondi(Promise.reject(new Error('rete')))
        await fino(() => expect(app.chat.state.sending).toBe(false))
        await unPo()
        nonFaNiente(barra)
        expect(giri()).toBe(chiamate)

        // Il permesso non resta bloccato: alla prossima apertura si riparte, come oggi.
        provider.complete.mockReset().mockResolvedValue(fine)
        await apri(banco.deposito())
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        expect(giri()).toBe(1)
        expect(await risposte(banco.deposito(), sessione)).toBe(1)
    })

    it('CONT-08 senza Web Locks tutto resta come prima: la barra riparte subito anche lei', async () => {
        Reflect.deleteProperty(navigator, 'locks')
        const { banco, sessione } = await continuazioneViva()
        provider.complete.mockResolvedValue(fine)
        await apri(banco.deposito())
        expect(giri()).toBe(3)
        expect(await banco.permessi()).toEqual(['succeeded'])
        expect(await risposte(banco.deposito(), sessione)).toBe(1)
        expect(await banco.note()).toBe(1)
    })

    // In una chat temporanea gli attrezzi che scrivono non sono offerti: qui si prova il pezzo da solo.
    it('CONT-09 la chat temporanea continua come prima: niente presa e niente riletture', async () => {
        const checkpoint = { id: 'p1', session_id: talosEphemeralSessionId('s1') } as TalosToolAuthorizationCheckpointV1
        const mia = { checkpoint, activity: { id: 'p1', evidence: {} } as TalosLocalToolActivity }
        const presa = vi.spyOn(navigator.locks, 'request')
        const leggi = vi.fn()
        const onReady = vi.fn()
        const repository = { listSessionToolActivities: leggi } as unknown as TalosChatRepository
        const una = creaUnaContinuazione({ repository, open: new Map([['p1', mia]]), leggi, adotta: vi.fn(), onReady })
        expect(await una.rileggi(mia)).toBe(mia)
        await una.continua(checkpoint)
        expect(onReady).toHaveBeenCalledWith(checkpoint)
        expect(presa).not.toHaveBeenCalled()
        expect(leggi).not.toHaveBeenCalled()
    })

    it('CONT-10 attrezzo ancora al lavoro nell app: «Riprova» nella barra non lo ripete, e la scheda se ne va da sola', async () => {
        const banco = await archivio()
        const deposito = banco.deposito()
        let salva: () => void = () => undefined
        const lento = new Promise<void>((risolvi) => { salva = risolvi })
        const app = await apri({ ...deposito, createNote: async (nota) => { await lento; return deposito.createNote(nota) } })
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockResolvedValue(fine)
        await app.send('Salva la nota')
        const sessione = app.chat.activeSession.value!.id
        decidi(app, 'allow_once')
        await fino(async () => expect(await banco.permessi()).toEqual(['recovery_required']))
        const barra = await apri(banco.deposito())
        void barra.retryToolAuthorization(barra.toolAuthorizationRecoveries.value[0]!.checkpoint_id)
        await unPo()
        expect(await banco.note()).toBe(0)
        expect(giri()).toBe(1)
        salva()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        nonFaNiente(barra)
        expect(giri()).toBe(2)
        expect(await banco.note()).toBe(1)
        expect(await risposte(deposito, sessione)).toBe(1)
    })

    it('CONT-11 la prima muore a metà attrezzo: chi aspettava non lo ripete da solo, lo chiede alla persona', async () => {
        const banco = await archivio()
        const deposito = banco.deposito()
        let parti: () => void = () => undefined
        const via = new Promise<void>((risolvi) => { parti = risolvi })
        const app = await apri({
            ...deposito,
            updateToolActivity: async (id, dati) => {
                if (dati.status === 'recovery_required') await via
                return deposito.updateToolActivity(id, dati)
            },
            createNote: () => new Promise(() => undefined),
        })
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockResolvedValue(fine)
        await app.send('Salva la nota')
        decidi(app, 'allow_once')
        await fino(() => expect(app.chat.state.sending).toBe(true))
        const barra = await apri(banco.deposito())
        parti()
        await fino(async () => expect(await banco.permessi()).toEqual(['recovery_required']))
        muoreChiRisponde()
        await fino(() => expect(barra.toolAuthorizationRecoveries.value).toHaveLength(1))
        await unPo()
        expect(giri()).toBe(1)
        expect(await banco.note()).toBe(0)
        await barra.retryToolAuthorization(barra.toolAuthorizationRecoveries.value[0]!.checkpoint_id)
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        expect(await banco.note()).toBe(1)
        nonFaNiente(barra)
    })
})

describe('due schermate, una domanda: finché l attrezzo non è partito vince il No', () => {
    it.each(['allow_once', 'allow_turn'] as const)('CONT-12 «Sì» nell app occupata altrove (%s), «No» nella barra: l attrezzo non parte', async (si) => {
        const { banco, app, barra, altrove, sessione } = await rispostoMaNonPartito(si)
        decidi(barra, 'deny')
        await fino(async () => expect(await banco.decisioni()).toEqual(['deny']))
        await unPo()
        expect(giri()).toBe(2)
        altrove.rispondi(neutra)
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        expect(await banco.note()).toBe(0)
        expect(await banco.decisioni()).toEqual(['deny'])
        expect(giri()).toBe(3)
        expect(await risposte(banco.deposito(), sessione, neutra.text)).toBe(1)
        nonFaNiente(app)
        nonFaNiente(barra)
        expect(avvisi()).toEqual([])
    })

    it('CONT-13 il giro dell app fallisce prima dell attrezzo, poi «No» nella barra: la barra riparte col No', async () => {
        const guasta: Prima = (dati) => dati.status === 'recovery_required' ? Promise.reject(new Error('disco')) : undefined
        const { banco, app, barra, altrove } = await rispostoMaNonPartito('allow_once', { app: guasta })
        altrove.rispondi(neutra)
        await fino(() => expect(app.chat.state.sending).toBe(false))
        await unPo()
        expect(await banco.permessi()).toEqual(['pending'])
        decidi(barra, 'deny')
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        expect(await banco.decisioni()).toEqual(['deny'])
        expect(await banco.note()).toBe(0)
    })

    it('CONT-14 «No» nella barra e poi l app muore: la barra riparte da sola, col No', async () => {
        const { banco, barra } = await rispostoMaNonPartito()
        decidi(barra, 'deny')
        await fino(async () => expect(await banco.decisioni()).toEqual(['deny']))
        await unPo()
        muoreChiRisponde()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        expect(await banco.decisioni()).toEqual(['deny'])
        expect(await banco.note()).toBe(0)
        nonFaNiente(barra)
    })

    it('CONT-15 gara, prima il «No»: l attrezzo aspetta che sia scritto e non parte', async () => {
        const porta = cancello()
        const { banco, app, barra, altrove } = await rispostoMaNonPartito('allow_once', { barra: (dati) => diceNo(dati) ? porta.aperto : undefined })
        decidi(barra, 'deny')
        await unPo()
        altrove.rispondi(neutra)
        await fino(() => expect(app.chat.state.sending).toBe(true))
        await unPo()
        expect(await banco.permessi()).toEqual(['pending'])
        expect(await banco.note()).toBe(0)
        porta.apriti()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        expect(await banco.decisioni()).toEqual(['deny'])
        expect(await banco.note()).toBe(0)
        expect(avvisi()).toEqual([])
    })

    it('CONT-16 gara, prima l attrezzo: il «No» arriva tardi, la persona lo sa, e la barra non riparte', async () => {
        const porta = cancello()
        const { banco, app, barra, altrove } = await rispostoMaNonPartito('allow_once', { app: (dati) => dati.status === 'recovery_required' ? porta.aperto : undefined })
        altrove.rispondi(neutra)
        await fino(() => expect(app.chat.state.sending).toBe(true))
        await unPo()
        decidi(barra, 'deny')
        await unPo()
        expect(await banco.decisioni()).toEqual(['allow_once'])
        expect(avvisi()).toEqual([])
        porta.apriti()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await fino(() => expect(avvisi().filter((testo) => testo === TROPPO_TARDI)).toHaveLength(1))
        await unPo()
        expect(await banco.decisioni()).toEqual(['allow_once'])
        expect(await banco.note()).toBe(1)
        expect(giri()).toBe(3)
        nonFaNiente(barra)
    })

    it('CONT-17 «No» a cose già finite nell altra schermata: la persona lo sa', async () => {
        const { banco, barra, altrove } = await rispostoMaNonPartito()
        altrove.rispondi(neutra)
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        decidi(barra, 'deny')
        await fino(() => expect(avvisi()).toContain(TROPPO_TARDI))
        await unPo()
        expect(await banco.permessi()).toEqual(['succeeded'])
        expect(giri()).toBe(3)
        nonFaNiente(barra)
    })

    it.each(['allow_once', 'allow_turn', 'always_allow'] as const)('CONT-18 «No» già scritto, poi un sì (%s) nella barra: resta No, niente si salva, e la persona lo sa', async (si) => {
        const { banco, barra, altrove } = await rispostoMaNonPartito('deny')
        decidi(barra, si)
        await fino(() => expect(avvisi()).toEqual([GIA_NEGATO]))
        await unPo()
        expect(await banco.decisioni()).toEqual(['deny'])
        expect(barra.sempre()).toEqual([])
        altrove.rispondi(neutra)
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        expect(await banco.note()).toBe(0)
        expect(giri()).toBe(3)
        nonFaNiente(barra)
    })

    it.each(['prima', 'dopo'])('CONT-19 «Sempre» nella barra %s che l attrezzo sia finito nell app: la concessione resta, l attrezzo gira una volta', async (quando) => {
        const { banco, barra, altrove } = await rispostoMaNonPartito()
        const finita = () => fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        if (quando === 'dopo') {
            altrove.rispondi(neutra)
            await finita()
        }
        decidi(barra, 'always_allow')
        await fino(() => expect(barra.sempre()).toEqual(['notes_create']))
        await unPo()
        altrove.rispondi(neutra)
        await finita()
        await unPo()
        expect(await banco.note()).toBe(1)
        expect(giri()).toBe(3)
        expect(avvisi()).toEqual([])
        nonFaNiente(barra)
    })

    it('CONT-20 file di un altra chat: aprire la barra vale «No», e il «Sì» dell app dopo non lo copre', async () => {
        const banco = await archivio()
        const app = await apri(banco.deposito())
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockResolvedValue(fine)
        await app.send('Salva la nota')
        await banco.diUnAltraChat()
        const barra = await apri(banco.deposito())
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        decidi(app, 'allow_once')
        await fino(() => expect(avvisi()).toEqual([GIA_NEGATO]))
        await unPo()
        expect(await banco.decisioni()).toEqual(['deny'])
        expect(await banco.note()).toBe(0)
        nonFaNiente(barra)
    })

    it('CONT-21 l attrezzo fallisce nell app: il primo «Riprova» della barra riparte', async () => {
        let rotto = true
        const rompe: Prima = (dati) => rotto && dati.status === 'pending' && JSON.stringify(dati.payload).includes('"phase":"before_model"')
            ? Promise.reject(new Error('disco')) : undefined
        const { app, banco, porta } = await aMeta(rompe)
        // La barra si apre con l'attrezzo a metà: la sua copia è di prima del fallimento.
        const barra = await apri(banco.deposito())
        expect(barra.toolAuthorizationRecoveries.value).toHaveLength(1)
        porta.apriti()
        await fino(() => expect(app.chat.state.sending).toBe(false))
        await unPo()
        expect(await banco.permessi()).toEqual(['recovery_required'])
        rotto = false
        const chiamate = giri()
        await barra.retryToolAuthorization(barra.toolAuthorizationRecoveries.value[0]!.checkpoint_id)
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        expect(giri()).toBe(chiamate + 1)
    })

    it.each(['allow_once', 'deny'] as const)('CONT-23 risposta (%s) nella barra ad attrezzo già partito, poi l app muore: la barra non lo ripete da sola', async (tocco) => {
        const { banco, barra, altrove } = await rispostoMaNonPartito('allow_once', {
            app: (dati) => JSON.stringify(dati.payload ?? {}).includes('"phase":"before_model"') ? new Promise(() => undefined) : undefined,
        })
        altrove.rispondi(neutra)
        await fino(async () => expect(await banco.note()).toBe(1))
        decidi(barra, tocco)
        await unPo()
        muoreChiRisponde()
        await fino(() => expect(barra.toolAuthorizationRecoveries.value).toHaveLength(1))
        await unPo() // il tempo di sbagliare: l'attrezzo non deve ripartire
        expect(await banco.permessi()).toEqual(['recovery_required'])
        expect(await banco.note()).toBe(1)
        expect(giri()).toBe(2)
    })

    it('CONT-24 stesso «Sì» nella barra ad attrezzo già partito: la scheda se ne va da sola quando l app finisce', async () => {
        const porta = cancello()
        const { banco, barra, altrove } = await rispostoMaNonPartito('allow_once', {
            app: (dati) => JSON.stringify(dati.payload ?? {}).includes('"phase":"before_model"') ? porta.aperto : undefined,
        })
        altrove.rispondi(neutra)
        await fino(async () => expect(await banco.note()).toBe(1))
        decidi(barra, 'allow_once')
        await unPo()
        porta.apriti()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await unPo()
        expect(await banco.note()).toBe(1)
        expect(giri()).toBe(3)
        expect(avvisi()).toEqual([])
        nonFaNiente(barra)
    })

    it('CONT-22 «Annulla» da una scheda vecchia non riscrive un permesso già finito', async () => {
        const { banco, porta } = await aMeta()
        const barra = await apri(banco.deposito())
        const scheda = barra.toolAuthorizationRecoveries.value[0]!.checkpoint_id
        porta.apriti()
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
        await barra.cancelToolAuthorization(scheda)
        expect(await banco.permessi()).toEqual(['succeeded'])
        nonFaNiente(barra)
    })
})

/** L'archivio è occupato nelle letture dei permessi dalla `da`-esima, per `volte` di fila, contando da quando lo dice la prova. */
function occupato(vero: TalosChatRepository, da: number, volte: number) {
    let letture: number | null = null
    const deposito: TalosChatRepository = {
        ...vero,
        listSessionToolActivities: async (id) => {
            if (letture !== null && ++letture >= da && letture < da + volte) throw new Error('database is locked')
            return vero.listSessionToolActivities(id)
        },
    }
    return { deposito, comincia: () => { letture = 0 }, finisci: () => { letture = null }, letture: () => letture ?? 0 }
}
/** Tutto è finito come se l'archivio non fosse mai stato occupato: la nota c'è, una volta sola. */
async function salvataUnaVolta(banco: Awaited<ReturnType<typeof archivio>>, schermata: Schermata) {
    await fino(async () => expect(await banco.permessi()).toEqual(['succeeded']))
    await unPo()
    expect(await banco.note()).toBe(1)
    nonFaNiente(schermata)
}
/** Il permesso concesso è ancora buono sul disco, e la persona vede la scheda con «Riprova». */
async function aspettaRiprova(banco: Awaited<ReturnType<typeof archivio>>, schermata: Schermata) {
    await fino(() => expect(schermata.toolAuthorizationRecoveries.value).toHaveLength(1))
    expect(await banco.permessi()).toEqual(['pending'])
    expect(await banco.decisioni()).toEqual(['allow_once'])
    expect(await banco.note()).toBe(0)
}
describe('l archivio occupato non fa perdere un permesso già dato', () => {
    /** Detto «Sì» nell'app occupata, l'app muore, e la riapertura trova l'archivio occupato alla quarta lettura: quella del turno. */
    async function riaperta(volte: number) {
        const { banco } = await rispostoMaNonPartito()
        muoreChiRisponde()
        controllers.splice(0).forEach((c) => c.dispose())
        conLeSerrature(webLocks())
        provider.complete.mockReset().mockResolvedValue(neutra)
        const disco = occupato(banco.deposito(), 4, volte)
        disco.comincia()
        const app = await apri(disco.deposito)
        expect(disco.letture()).toBeGreaterThanOrEqual(4)
        return { banco, app }
    }
    /** «Sì» nell'app, e l'archivio è occupato dalla lettura `da` in poi: la prima è quella del tocco, poi vengono quelle della chat e del turno. */
    async function appenaConcesso(da: number, volte: number) {
        const banco = await archivio()
        const disco = occupato(banco.deposito(), da, volte)
        const app = await apri(disco.deposito)
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockResolvedValue(neutra)
        await app.send('Salva la nota')
        disco.comincia()
        decidi(app, 'allow_once')
        return { banco, app, disco }
    }

    it('CONT-25 occupato una volta alla riapertura dopo il «Sì»: la risposta riparte da sola', async () => {
        const { banco, app } = await riaperta(1)
        await salvataUnaVolta(banco, app)
    })

    it('CONT-26 occupato a lungo alla riapertura: il permesso resta buono, e «Riprova» lo fa valere', async () => {
        const { banco, app } = await riaperta(3)
        await aspettaRiprova(banco, app)
        await app.retryToolAuthorization(app.toolAuthorizationRecoveries.value[0]!.checkpoint_id)
        await salvataUnaVolta(banco, app)
    })

    it.each([1, 2, 3])('CONT-27 occupato una volta alla lettura %s dopo il tocco: la risposta riparte da sola', async (da) => {
        const { banco, app } = await appenaConcesso(da, 1)
        await salvataUnaVolta(banco, app)
    })

    it('CONT-28 occupato a lungo subito dopo il «Sì»: la scheda lo dice, e «Riprova» fa ripartire la risposta', async () => {
        const { banco, app, disco } = await appenaConcesso(2, Infinity)
        await aspettaRiprova(banco, app)
        disco.finisci()
        await app.retryToolAuthorization(app.toolAuthorizationRecoveries.value[0]!.checkpoint_id)
        await salvataUnaVolta(banco, app)
    })
})

describe('dopo un «No» l attrezzo si richiede fino a fine risposta', () => {
    /** «Sempre» nell'app occupata, «No» nella barra, e il modello richiama lo stesso attrezzo nella stessa risposta. */
    async function negatoERichiamato(...poi: unknown[]) {
        const { banco, app, barra, altrove } = await rispostoMaNonPartito('always_allow')
        decidi(barra, 'deny')
        await fino(async () => expect(await banco.decisioni()).toEqual(['deny']))
        provider.complete.mockReset().mockResolvedValueOnce(chiede('n2', 'Ancora'))
        poi.forEach((giro) => provider.complete.mockResolvedValueOnce(giro))
        provider.complete.mockResolvedValue(neutra)
        altrove.rispondi(neutra)
        await fino(async () => expect(await banco.decisioni()).toEqual(['deny', 'pending']))
        await fino(() => expect(app.pendingToolAuthorizations.value).toHaveLength(1))
        expect(await banco.note()).toBe(0)
        expect(app.sempre()).toEqual(['notes_create'])
        return { banco, app }
    }

    it('CONT-29 richiede ogni volta, anche dopo un «Consenti»; dalla risposta dopo il «Sempre» vale di nuovo', async () => {
        const { banco, app } = await negatoERichiamato(chiede('n3', 'E ancora'))
        decidi(app, 'allow_once')
        await fino(async () => expect(await banco.decisioni()).toEqual(['deny', 'allow_once', 'pending']))
        await fino(() => expect(app.pendingToolAuthorizations.value).toHaveLength(1))
        expect(await banco.note()).toBe(1)
        decidi(app, 'deny')
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded', 'succeeded', 'succeeded']))
        await unPo()
        provider.complete.mockReset().mockResolvedValueOnce(chiede('n4', 'Nuova')).mockResolvedValue(neutra)
        await app.send('Salvane una nuova')
        await unPo()
        expect(await banco.note()).toBe(2)
        nonFaNiente(app)
    })

    it('CONT-30 un «Sempre» detto dopo il «No», nella stessa risposta, vale subito', async () => {
        const { banco, app } = await negatoERichiamato(chiede('n3', 'E ancora'))
        decidi(app, 'always_allow')
        await fino(async () => expect(await banco.permessi()).toEqual(['succeeded', 'succeeded']))
        await unPo()
        expect(await banco.note()).toBe(2)
        nonFaNiente(app)
    })

    it('CONT-32 se l archivio non dice che cosa è stato negato, nessun «Sempre» vale e si chiede', async () => {
        const banco = await archivio()
        const disco = occupato(banco.deposito(), 1, Infinity)
        disco.comincia()
        const negati = await talosNegatiNellaRisposta(disco.deposito, { id: 'p', session_id: 's' } as TalosToolAuthorizationCheckpointV1)
        const sempre = applyTalosToolAuthorizationGrant(TALOS_EMPTY_TOOL_AUTHORIZATIONS, 'notes_create', ['write'], 0, '2026-12-30T12:00:00.000Z')
        expect(Object.keys(sempre.grants)).toEqual(['notes_create'])
        expect(talosConcessioniDopoUnNo(sempre, negati, undefined).grants).toEqual({})
        expect(talosConcessioniDopoUnNo(sempre, new Set(), undefined)).toBe(sempre)
    })
})

describe('la risposta alla domanda non arriva sul disco', () => {
    it.each([['allow_once', 1], ['allow_turn', 1], ['deny', 1], ['always_allow', 2]] as const)('CONT-34 %s: la domanda torna, la persona lo sa, niente parte; la risposta dopo vale', async (decisione, note) => {
        const banco = await archivio()
        let guasto = false
        const app = await apri(rallenta(banco.deposito(), () => {
            if (guasto) throw new Error('disk I/O error')
            return undefined
        }))
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockResolvedValueOnce(chiede('n2', 'Due')).mockResolvedValue(neutra)
        await app.send('Salva la nota')
        const domanda = app.pendingToolAuthorizations.value[0]!.request_id
        guasto = true
        expect(await app.decideToolAuthorization(domanda, decisione)).toBe(false)
        await unPo()
        expect(avvisi()).toEqual([talosTestT('it')('chat.toolAuthorizationNotSaved')])
        expect(app.toolAuthorizationPromptVisible.value).toBe(true)
        expect(app.pendingToolAuthorizations.value.map((riga) => riga.request_id)).toEqual([domanda])
        expect(await banco.decisioni()).toEqual(['pending'])
        expect(await banco.note()).toBe(0)
        expect(giri()).toBe(1)
        expect(talosPlanFor(app.chat.activeSession.value!.id)).toBeNull()

        guasto = false
        void app.decideToolAuthorization(domanda, 'allow_once')
        await fino(async () => expect(await banco.note()).toBe(note))
        await unPo()
        // solo il «Sempre» era già salvato, e copre anche il secondo passo
        expect(await banco.note()).toBe(note)
    })
})

describe('«Per questa risposta»', () => {
    it.each([false, true])('CONT-31 copre anche il secondo passo della risposta (doppio tocco: %s)', async (doppio) => {
        const banco = await archivio()
        const app = await apri(banco.deposito())
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockResolvedValueOnce(chiede('n2', 'Due')).mockResolvedValue(neutra)
        await app.send('Salva la nota')
        const domanda = app.pendingToolAuthorizations.value[0]!.request_id
        void app.decideToolAuthorization(domanda, 'allow_turn')
        if (doppio) void app.decideToolAuthorization(domanda, 'allow_turn')
        await fino(async () => expect(await banco.note()).toBe(2))
        await unPo()
        nonFaNiente(app)
    })

    it('CONT-33 «Revoca autorizzazioni salvate» durante la risposta: il primo passo resta fatto, il secondo chiede', async () => {
        const banco = await archivio()
        const app = await apri(banco.deposito())
        provider.complete.mockResolvedValueOnce(chiede('n1', 'Spesa')).mockImplementationOnce(async () => {
            await talosRevocaPiani() // la persona revoca mentre il modello prepara il passo dopo, che il piano coprirebbe (CONT-31)
            return chiede('n2', 'Due')
        }).mockResolvedValue(neutra)
        await app.send('Salva la nota')
        const domanda = app.pendingToolAuthorizations.value[0]!.request_id
        void app.decideToolAuthorization(domanda, 'allow_turn')
        await fino(async () => expect(app.pendingToolAuthorizations.value.map((p) => p.request_id !== domanda)).toEqual([true]))
        await unPo()
        expect(await banco.note(), 'il secondo passo è partito senza domanda').toBe(1)
    })
})
