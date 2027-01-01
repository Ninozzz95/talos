// @vitest-environment jsdom
/**
 * Owner, 31/12/2026: the key of Z.AI was saved and the sheet of the models showed only OpenRouter. The real controller and the real
 * registry of the adapters; only the bridge to the engine and the key store are stand-ins.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

const s = vi.hoisted(() => ({ cliente: null as unknown, disponibile: true, conLaChat: true, segniAllaRimozione: [] as Array<string | null> }))
// the card of Hugging Face uses the key store directly, not through the controller
vi.mock('@/services/secureKeyStore', async (originale) => ({
    ...await originale<typeof import('@/services/secureKeyStore')>(),
    getProviderKey: async () => null, setProviderKey: async () => {},
    clearProviderKey: async () => { s.segniAllaRimozione.push(localStorage.getItem('talos.r4.chiavi-tolte')) },
}))
vi.mock('@/lib/harness/r4/fornitoriR4', async (originale) => {
    const vero = await originale<typeof import('@/lib/harness/r4/fornitoriR4')>()
    return { ...vero, get NUCLEO_CON_LA_CHAT() { return s.conLaChat } }
})
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => s.cliente }))
vi.mock('@/lib/harness/terminalePonte', async (originale) => ({
    ...await originale<typeof import('@/lib/harness/terminalePonte')>(),
    talosR4Pronto: async () => s.disponibile, talosR4Disponibile: async () => s.disponibile,
}))
vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))

import { createChatController, type ChatControllerDeps } from '@/stores/chatController'
import { createMemoryChatRepository } from '@/repositories/memoryChatRepository'
import { TALOS_EMPTY_TOOL_AUTHORIZATIONS } from '@/lib/tools/toolAuthorizations'
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import { sincronizzaFornitoreR4 } from '@/lib/harness/r4/modelloR4'
import { talosTestT } from '../../helpers/talosTestI18n'
import { busta, nucleoFinto, rifiuto, type RichiestaVista } from '../../helpers/nucleoFinto'

const ZAI = 'zai' as TalosMobileProviderId
const CHIAVE = 'credenziale-fittizia-del-controllore'
const SEGNI = 'talos.r4.chiavi-tolte'
const controllers: Array<ReturnType<typeof createChatController>> = []

function setup(chiavi: Map<string, string>, hasKey = async (id: string) => chiavi.has(id)) {
    const state = reactive({
        composer_defaults: { model_profile_id: null, effort: 'off', thinking: false },
        model_lab: { schema_version: 1, manual_models: [], model_overrides: {}, provider_runtime: {}, probe_results: {} },
        tone: { preset: 'balanced' }, shell: { library_context_enabled: false, library_autosave_generated: false },
        search: { source: null, endpoint: null }, tools: { read: 'allow', write: 'ask', outbound: 'deny' },
        agent_tools: {}, tool_authorizations: TALOS_EMPTY_TOOL_AUTHORIZATIONS, local_engine_probe: { consent: 'declined' },
    })
    const controller = createChatController({
        translate: talosTestT('en'), chatRepository: createMemoryChatRepository(),
        transport: { request: vi.fn(async () => { throw new Error('No network in this test') }) },
        hasKey, getKey: async (id: string) => chiavi.get(id) ?? null,
        setKey: async (id: string, chiave: string) => { chiavi.set(id, chiave) }, clearKey: async (id: string) => { await chiavi.delete(id) },
        getEndpoint: async () => null,
        settings: {
            state, hydrate: async () => {},
            setComposerDefaults: vi.fn(async (patch) => Object.assign(state.composer_defaults, patch)),
            setShell: vi.fn(async (patch) => Object.assign(state.shell, patch)), effectiveToolPermissions: () => state.tools,
        },
    } as unknown as ChatControllerDeps)
    controllers.push(controller)
    const diZai = () => controller.profiles.value.filter((p) => p.provider === ZAI)
    return { controller, state, diZai, catalogo: () => (controller.catalogs as Record<string, { status: string, error: string | null } | undefined>).zai }
}
const elencoDiZai = (...id: string[]) => (r: RichiestaVista) => (r.percorso === '/api/v1/providers/zai/models'
    ? { stato: 200, corpo: busta({ modelli: id.map((i) => ({ id: `zai:${i}`, nome: i.toUpperCase() })) }) } : undefined)
function monta(risponde?: (r: RichiestaVista) => { stato: number, corpo: string } | undefined, collegamenti = {}) {
    const nucleo = nucleoFinto({ risponde, ...collegamenti })
    s.cliente = nucleo.cliente
    return nucleo
}

beforeEach(() => { localStorage.clear(); s.disponibile = true; s.conLaChat = true; s.segniAllaRimozione = [] })
afterEach(() => { controllers.splice(0).forEach((c) => c.dispose()) })

describe('NUCLEO-CTRL: a saved key brings its provider into the chat', () => {
    it('NK-01 the group appears with the models of the engine, can be chosen, and answers', async () => {
        const nucleo = monta(elencoDiZai('glm-5', 'glm-5-air'), { collegamenti: [{ eventi: [
            { seq: 1, type: 'text', delta: 'Ciao dal nucleo' }, { seq: 2, type: 'done', finishReason: 'stop', replay: null },
        ] }] })
        const { controller, diZai } = setup(new Map())
        await controller.init()
        expect(diZai()).toEqual([])
        await controller.saveKey(ZAI, CHIAVE)
        expect(diZai().map((p) => p.model)).toEqual(['glm-5', 'glm-5-air'])
        await controller.selectModel(diZai()[0].id)
        await controller.send('ciao')
        expect(nucleo.giri()).toHaveLength(1)
        expect(nucleo.corpoDelGiro().model).toBe('zai:glm-5')
        expect(controller.chat.messages.at(-1)?.content).toBe('Ciao dal nucleo')
        expect(JSON.stringify(controller.chat.messages)).not.toContain(CHIAVE)
    })

    it('NK-02 a key already saved: the group is there at the start, before any list is read', async () => {
        monta()
        const { controller, diZai } = setup(new Map([['zai', CHIAVE]]))
        await controller.refreshSecrets()
        await vi.waitFor(() => expect(diZai().length).toBeGreaterThan(0))
    })

    it('NK-03 a list that does not arrive: the group stays, the sheet has the reason, and a retry clears it', async () => {
        let guasto = true
        monta((r) => (guasto && r.percorso.endsWith('/models') ? { stato: 502, corpo: rifiuto('PROVIDER_REQUEST_ERROR', 'down') } : elencoDiZai('glm-5')(r)))
        const { controller, diZai, catalogo } = setup(new Map())
        await controller.init()
        await controller.saveKey(ZAI, CHIAVE).catch(() => {})
        expect(catalogo()?.status).toBe('error')
        expect(diZai().length).toBeGreaterThan(0)
        expect(controller.discoveryProblems.value.map((p) => p.message).join(' ')).toContain('Z.AI')
        guasto = false
        await controller.refreshProvider(ZAI)
        expect(catalogo()?.status).toBe('ready')
        // the other providers of the chat have no network in this test: only the problem of Z.AI has to go away
        expect(controller.discoveryProblems.value.map((p) => p.message).join(' ')).not.toContain('Z.AI')
        expect(diZai().map((p) => p.model)).toEqual(['glm-5'])
    })

    it('NK-04 an engine without the route: no model is offered, the reason is said, also at the next start', async () => {
        monta((r) => (r.percorso === '/api/v1/chat-turns' ? { stato: 404, corpo: rifiuto('NOT_FOUND') } : undefined))
        const chiavi = new Map<string, string>()
        const primo = setup(chiavi)
        await primo.controller.init()
        await primo.controller.saveKey(ZAI, CHIAVE).catch(() => {})
        expect(primo.diZai()).toEqual([])
        expect(primo.catalogo()?.error).toContain('Update TALOS')
        const dopo = setup(chiavi)
        await dopo.controller.refreshSecrets()
        await vi.waitFor(() => expect(dopo.catalogo()?.error).toContain('Update TALOS'))
        expect(dopo.diZai()).toEqual([])
    })

    it('NK-05 without an engine in the app nothing is promised', async () => {
        monta()
        s.disponibile = false
        const { controller, catalogo } = setup(new Map([['zai', CHIAVE]]))
        await controller.refreshSecrets()
        await new Promise((fatto) => { setTimeout(fatto, 50) }) // the engine is looked for after the eight of always
        expect(catalogo()).toBeUndefined()
    })

    it('NK-07 the engine of the PC already out, without the chat turns: a key saved before or now changes nothing, the engine is not asked', async () => {
        const nucleo = monta()
        s.conLaChat = false
        const { controller, diZai, catalogo } = setup(new Map([['zai', CHIAVE]]))
        await controller.init()
        await controller.refreshSecrets()
        await controller.saveKey(ZAI, CHIAVE)
        expect(catalogo()).toBeUndefined()
        expect(diZai()).toEqual([])
        expect(nucleo.richieste).toEqual([])
    })

    it('NK-06 a removed key takes the group away; a key store that does not answer does not', async () => {
        monta(elencoDiZai('glm-5'))
        const chiavi = new Map([['zai', CHIAVE]])
        let muto = false
        const { controller, diZai } = setup(chiavi, async (id) => { if (muto && id === 'zai') throw new Error('locked'); return chiavi.has(id) })
        await controller.refreshSecrets()
        await vi.waitFor(() => expect(diZai().length).toBeGreaterThan(0))
        muto = true
        await controller.refreshSecrets()
        await new Promise((fatto) => { setTimeout(fatto, 50) }) // the engine is asked after the eight of always: let it fail
        expect(diZai().length).toBeGreaterThan(0)
        muto = false
        await controller.removeKey(ZAI)
        expect(diZai()).toEqual([])
        expect(chiavi.has('zai')).toBe(false)
    })

    it('NK-08 the providers the chat always had never wait for the engine, and a chosen model of the engine comes back when it is there', async () => {
        monta()
        let libera: (si: boolean) => void = () => {}
        s.disponibile = new Promise<boolean>((si) => { libera = si }) as unknown as boolean
        const modello = (id: string, provider: string) => ({
            id, provider, displayName: id, chatCompatibility: 'supported', inputModalities: ['text'], outputModalities: ['text'],
            supportedParameters: [], contextLength: 100_000,
        })
        localStorage.setItem('talos.nucleo.modelli', JSON.stringify({ zai: [modello('glm-5', 'zai')] }))
        const { controller, diZai, state } = setup(new Map([['zai', CHIAVE], ['openrouter', CHIAVE]]))
        // `controller.catalogs` is read only: the model of a provider the chat always had comes in as one added by hand.
        ;(state.model_lab as { manual_models: unknown[] }).manual_models = [{
            provider: 'openrouter', model: 'acme/uno', display_name: 'acme/uno', context_length: 100_000, max_output_tokens: null,
            input_modalities: ['text'], output_modalities: ['text'], supported_parameters: [],
        }]
        ;(state.shell as Record<string, unknown>).composer_model = 'zai:glm-5'
        const esito = await Promise.race([
            controller.refreshSecrets().then(() => 'done'), new Promise((si) => { setTimeout(() => si('waiting for the engine'), 1_500) }),
        ])
        expect(esito).toBe('done')
        expect(diZai()).toEqual([])
        expect(controller.selectedModelId.value).toBe('openrouter:acme/uno')
        libera(true)
        await vi.waitFor(() => expect(controller.selectedModelId.value).toBe('zai:glm-5'))
    })

    it('NK-09 a removed key leaves the encrypted store of the engine too: at once, or before its next use', async () => {
        let acceso = false
        let custodita = true
        const nucleo = monta((r) => {
            if (!acceso) throw new Error('TALOS_R4_IRRAGGIUNGIBILE')
            if (r.percorso === '/api/v1/providers') {
                return { stato: 200, corpo: busta({ items: ['zai', 'mistral'].map((id) => ({ id, requiresKey: true, keyConfigured: id === 'zai' && custodita, origineChiave: 'custodia' })) }) }
            }
            if (r.percorso === '/api/v1/providers/zai/key/remove') custodita = false
            return undefined
        })
        const { controller } = setup(new Map([['zai', CHIAVE], ['mistral', CHIAVE]]))
        await controller.refreshSecrets()
        await controller.removeKey(ZAI)
        await vi.waitFor(() => expect(nucleo.richieste.length).toBeGreaterThan(0))
        expect(custodita).toBe(true)
        // the engine starts later, for another provider: the key of Z.AI goes away before anything else is written
        acceso = true
        nucleo.richieste.length = 0
        await sincronizzaFornitoreR4(nucleo.cliente, 'mistral', { chiave: CHIAVE, indirizzo: null })
        expect(custodita).toBe(false)
        const scritture = () => nucleo.richieste.filter((r) => r.metodo === 'POST').map((r) => r.percorso)
        expect(scritture()).toEqual(['/api/v1/providers/zai/key/remove', '/api/v1/providers/mistral/key'])
        // done once: nothing is asked again
        nucleo.richieste.length = 0
        await sincronizzaFornitoreR4(nucleo.cliente, 'mistral', { chiave: CHIAVE, indirizzo: null })
        expect(scritture()).toEqual(['/api/v1/providers/mistral/key'])
        // with the engine on, it goes away at once
        custodita = true
        await controller.removeKey(ZAI)
        await vi.waitFor(() => expect(custodita).toBe(false))
        // a new key SAVED for the same provider is not taken away by the old removal
        acceso = false
        custodita = true
        nucleo.richieste.length = 0
        await controller.removeKey(ZAI)
        await vi.waitFor(() => expect(nucleo.richieste.length).toBeGreaterThan(0))
        expect(localStorage.getItem(SEGNI)).toBe('["zai"]')
        acceso = true
        await controller.saveKey(ZAI, CHIAVE)
        expect(localStorage.getItem(SEGNI)).toBeNull()
        expect(scritture()).toContain('/api/v1/providers/zai/key')
        expect(scritture()).not.toContain('/api/v1/providers/zai/key/remove')
        nucleo.richieste.length = 0
        await sincronizzaFornitoreR4(nucleo.cliente, ZAI, { chiave: CHIAVE, indirizzo: null })
        expect(scritture()).toEqual(['/api/v1/providers/zai/key'])
    })

    /** An engine with a store of its own, and what it holds. */
    function motoreConCustodia(...conChiave: string[]) {
        const custodia = new Set(conChiave)
        const opzioni = { togliRifiutato: false, primaDiRispondere: (_r: RichiestaVista): unknown => undefined, collegamenti: {} }
        const nucleo = monta((r) => {
            const propria = opzioni.primaDiRispondere(r)
            if (propria) return propria as never
            if (r.percorso === '/api/v1/providers') {
                return { stato: 200, corpo: busta({ items: ['zai', 'mistral', 'huggingface'].map((id) => ({ id, requiresKey: true, keyConfigured: custodia.has(id), origineChiave: custodia.has(id) ? 'custodia' : null })) }) }
            }
            const [, id, atto] = /^\/api\/v1\/providers\/([^/]+)\/(key(?:\/remove)?)$/.exec(r.percorso) ?? []
            if (atto === 'key/remove' && opzioni.togliRifiutato) return { stato: 500, corpo: rifiuto('INTERNAL') }
            if (atto === 'key') custodia.add(id!)
            if (atto === 'key/remove') custodia.delete(id!)
            return undefined
        }, { collegamenti: [
            { eventi: [
                { seq: 1, type: 'text', delta: 'Guardo.' },
                { seq: 2, type: 'tool_calls', calls: [{ id: 'call_0', type: 'function', function: { name: 'get_current_time', arguments: '{}' } }] },
                { seq: 3, type: 'done', finishReason: 'tool_calls', replay: null },
            ] },
            { eventi: [{ seq: 1, type: 'text', delta: 'Fine.' }, { seq: 2, type: 'done', finishReason: 'stop', replay: null }] },
        ] })
        return { nucleo, custodia, opzioni, fatte: (fine: string) => nucleo.richieste.filter((r) => r.percorso.endsWith(fine)).length }
    }

    it('NK-10 a key removed while a round is under way: the next round does not put it back into the engine, and says why it stops', async () => {
        const { nucleo, custodia, opzioni, fatte } = motoreConCustodia()
        const { controller, diZai } = setup(new Map())
        await controller.init()
        await controller.saveKey(ZAI, CHIAVE)
        await controller.selectModel(diZai()[0].id)
        const consegne = fatte('/zai/key')
        let tolta: Promise<void> | null = null
        opzioni.primaDiRispondere = (r) => {
            if (r.percorso === '/api/v1/chat-turns' && r.corpo !== '{}' && !tolta) tolta = controller.removeKey(ZAI)
            return undefined
        }
        const esito = await controller.send('che ore sono?').then(() => null, (e: unknown) => e as Error)
        await tolta
        expect(tolta).not.toBeNull()
        await vi.waitFor(() => expect(custodia.has('zai')).toBe(false))
        expect(nucleo.giri()).toHaveLength(1)
        expect(fatte('/zai/key')).toBe(consegne + 1) // the one of the first round
        expect(`${esito?.message} ${controller.chat.messages.map((m) => m.content).join(' ')}`).toMatch(/Add your .*API key/)
    })

    it('NK-11 only a new key saved takes the mark away: a use with the old one does not, and the delivery is refused', async () => {
        const { nucleo, opzioni, fatte } = motoreConCustodia('zai')
        opzioni.togliRifiutato = true // the engine does not manage to remove it: the mark has to stay
        localStorage.setItem(SEGNI, '["zai"]')
        await sincronizzaFornitoreR4(nucleo.cliente, ZAI, { chiave: CHIAVE, indirizzo: null }).catch(() => {})
        expect(fatte('/zai/key')).toBe(0)
        expect(localStorage.getItem(SEGNI)).toBe('["zai"]')
    })

    it('NK-12 a delivery under way ends before the removal starts: the last word is the removal', async () => {
        const { nucleo, custodia, opzioni, fatte } = motoreConCustodia()
        let libera: () => void = () => {}
        const consegna = new Promise<void>((fatto) => { libera = fatto })
        opzioni.primaDiRispondere = (r) => (r.percorso.endsWith('/zai/key')
            ? consegna.then(() => { custodia.add('zai'); return { stato: 200, corpo: busta({}) } }) : undefined)
        const chiavi = new Map([['zai', CHIAVE]])
        const { controller } = setup(chiavi)
        const uso = sincronizzaFornitoreR4(nucleo.cliente, ZAI, { chiave: CHIAVE, indirizzo: null })
        await vi.waitFor(() => expect(fatte('/zai/key')).toBe(1))
        await controller.removeKey(ZAI) // the screen does not wait for the engine
        expect(chiavi.has('zai')).toBe(false)
        const elenchi = fatte('/api/v1/providers')
        await new Promise((fatto) => { setTimeout(fatto, 50) })
        expect(fatte('/api/v1/providers')).toBe(elenchi)
        libera()
        await uso
        await vi.waitFor(() => expect(localStorage.getItem(SEGNI)).toBeNull())
        expect(custodia.has('zai')).toBe(false)
    })

    it('NK-13 the removal is written down BEFORE the key store is touched, and a key store that REFUSES leaves nothing written', async () => {
        monta(() => { throw new Error('TALOS_R4_IRRAGGIUNGIBILE') })
        const chiavi = new Map([['zai', CHIAVE]])
        const cancella = chiavi.delete.bind(chiavi)
        const scritto: Array<string | null> = []
        let rifiuta = true
        chiavi.delete = (id) => {
            scritto.push(localStorage.getItem(SEGNI))
            if (rifiuta) throw new Error('locked')
            return cancella(id)
        }
        const { controller } = setup(chiavi)
        await expect(controller.removeKey(ZAI)).rejects.toThrow('locked')
        expect(scritto).toEqual(['["zai"]'])
        expect(localStorage.getItem(SEGNI)).toBeNull()
        rifiuta = false
        await controller.removeKey(ZAI)
        expect(scritto).toEqual(['["zai"]', '["zai"]'])
        expect(chiavi.has('zai')).toBe(false)
        expect(localStorage.getItem(SEGNI)).toBe('["zai"]')
    })

    it.each([
        ['the phone completes it later: the copy leaves the engine', true], ['the key is still there: it is delivered again', false],
    ])('NK-15 a removal whose outcome is unknown stays written down; %s', async (_nome, completata) => {
        const { nucleo, custodia, fatte } = motoreConCustodia('zai')
        const chiavi = new Map([['zai', CHIAVE]])
        const cancella = chiavi.delete.bind(chiavi)
        chiavi.delete = () => { throw new Error('TALOS_KEYSTORE_REMOVE_TIMEOUT') }
        const { controller } = setup(chiavi)
        await expect(controller.removeKey(ZAI)).rejects.toThrow('TIMEOUT')
        expect(localStorage.getItem(SEGNI)).toBe('["zai"]')
        if (completata) cancella('zai')
        const consegnata = await sincronizzaFornitoreR4(nucleo.cliente, ZAI, { chiave: async () => chiavi.get('zai') ?? null, indirizzo: null })
        expect(consegnata).toBe(!completata)
        expect(custodia.has('zai')).toBe(!completata)
        expect(fatte('/zai/key/remove')).toBe(1)
        expect(localStorage.getItem(SEGNI)).toBeNull()
    })

    it('NK-16 the same for a provider the chat always had: the end of the removal does not leave the new key shown as missing', async () => {
        motoreConCustodia('zai')
        const chiavi = new Map([['gemini', CHIAVE]])
        const { controller } = setup(chiavi)
        await controller.init()
        const cancella = chiavi.delete.bind(chiavi)
        let finisci: () => void = () => {}
        const lenta = new Promise<void>((fatto) => { finisci = fatto })
        chiavi.delete = ((id: string) => { cancella(id); return lenta }) as never
        const tolta = controller.removeKey('gemini')
        await vi.waitFor(() => expect(chiavi.has('gemini')).toBe(false))
        const salvata = controller.saveKey('gemini', 'credenziale-fittizia-nuova').catch(() => {}) // its list has no network here
        await vi.waitFor(() => expect(chiavi.has('gemini')).toBe(true))
        finisci()
        await tolta
        await salvata
        expect(controller.secrets.gemini).toBe(true)
        expect(localStorage.getItem(SEGNI)).toBeNull()
    })

    it.each([['on', true], ['off until the next message', false]])('NK-16 a key saved while the old one is being removed, engine %s: it works at the first message and no mark is left', async (_nome, acceso) => {
        const { nucleo, custodia, opzioni } = motoreConCustodia('zai')
        const NUOVA = 'credenziale-fittizia-nuova'
        const chiavi = new Map([['zai', CHIAVE]])
        const { controller, diZai } = setup(chiavi)
        await controller.init()
        const cancella = chiavi.delete.bind(chiavi)
        let finisci: () => void = () => {}
        const lenta = new Promise<void>((fatto) => { finisci = fatto })
        // the key store works in order: the old key goes first, its answer arrives late
        chiavi.delete = ((id: string) => { cancella(id); return lenta }) as never
        const tolta = controller.removeKey(ZAI)
        await vi.waitFor(() => expect(chiavi.has('zai')).toBe(false))
        const salvata = controller.saveKey(ZAI, NUOVA)
        await vi.waitFor(() => expect(chiavi.get('zai')).toBe(NUOVA))
        await new Promise((fatto) => { setTimeout(fatto, 20) })
        expect(localStorage.getItem(SEGNI)).toBe('["zai"]')
        if (!acceso) opzioni.primaDiRispondere = () => { throw new Error('TALOS_R4_IRRAGGIUNGIBILE') }
        finisci()
        await tolta
        opzioni.primaDiRispondere = () => undefined
        await salvata
        expect(controller.secrets[ZAI]).toBe(true)
        await controller.selectModel(diZai()[0].id)
        await controller.send('che ore sono?')
        expect(nucleo.giri().length).toBeGreaterThan(0)
        expect(nucleo.richieste.filter((r) => r.percorso.endsWith('/zai/key')).at(-1)?.corpo).toBe(JSON.stringify({ key: NUOVA }))
        expect(nucleo.richieste.filter((r) => r.percorso.endsWith('/zai/key')).map((r) => r.corpo)).not.toContain(JSON.stringify({ key: CHIAVE }))
        expect(custodia.has('zai')).toBe(true)
        expect(localStorage.getItem(SEGNI)).toBeNull()
    })

    it.each([['first', 0], ['second', 1]])('NK-17 the key store does not answer at the %s round: the round stops with a clear sentence, never «missing key»', async (_nome, prima) => {
        const { nucleo, opzioni } = motoreConCustodia()
        const chiavi = new Map<string, string>()
        const { controller, diZai } = setup(chiavi)
        await controller.init()
        await controller.saveKey(ZAI, CHIAVE)
        await controller.selectModel(diZai()[0].id)
        const guasta = () => { chiavi.get = () => { throw new Error('TALOS_KEYSTORE_GET_TIMEOUT') } }
        if (prima === 0) guasta()
        opzioni.primaDiRispondere = (r) => { if (r.percorso === '/api/v1/chat-turns' && r.corpo !== '{}') guasta(); return undefined }
        const esito = await controller.send('che ore sono?').then(() => null, (e: unknown) => e as Error)
        expect(nucleo.giri()).toHaveLength(prima)
        const detto = `${esito?.message} ${controller.chat.messages.map((m) => m.content).join(' ')}`
        expect(detto).toContain('The Z.AI key could not be read from this device')
        expect(detto).not.toMatch(/TALOS_|Add your|missing/)
    })

    it('NK-14 the token of Hugging Face forgotten from its own card leaves the engine too; a new one takes the mark away', async () => {
        const { custodia, opzioni } = motoreConCustodia('huggingface')
        const { talosForgetHuggingFaceToken, talosSetHuggingFaceToken } = await import('@/stores/localModels')
        await talosForgetHuggingFaceToken()
        expect(s.segniAllaRimozione).toEqual(['["huggingface"]'])
        await vi.waitFor(() => expect(custodia.has('huggingface')).toBe(false))
        opzioni.togliRifiutato = true
        custodia.add('huggingface')
        await talosForgetHuggingFaceToken()
        expect(localStorage.getItem(SEGNI)).toBe('["huggingface"]')
        await talosSetHuggingFaceToken('credenziale-fittizia-hf')
        expect(localStorage.getItem(SEGNI)).toBeNull()
    })
})
