// @vitest-environment jsdom
/** Le fonti dell'attrezzo: le funzioni dei bottoni, chiamate davvero, e mai un «fatto» che lo schermo non mostra. */
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, reactive, ref } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const finti = vi.hoisted(() => ({
    rotta: { name: 'chat' as string, query: {} as Record<string, string> },
    dirotta: null as string | null,
    file: [] as { path: string, name: string, bytes: number }[],
    tolti: [] as string[],
    scarichi: [] as object[],
    consegna: (async () => 'shared') as () => Promise<string>,
}))
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {} } }))
vi.mock('@/router', () => ({
    router: {
        push: async (dove: { name: string, query?: Record<string, string> }) => {
            finti.rotta = { name: finti.dirotta ?? dove.name, query: dove.query ?? {} }
        },
        currentRoute: { get value() { return finti.rotta } },
    },
}))
vi.mock('@/services/localEngine', async (originale) => ({
    ...await originale<typeof import('@/services/localEngine')>(),
    talosLocalInstalledModels: async () => ({ models: finti.file, unreadable: [] }),
}))
vi.mock('@/lib/models/eliminaModelloLocale', () => ({ talosEliminaModelloLocale: async (_: unknown, path: string) => { finti.tolti.push(path); return true } }))
vi.mock('@/services/sessionExportDelivery', () => ({ deliverTalosSessionExport: () => finti.consegna() }))
vi.mock('@/lib/chat/sessionExport', () => ({ buildTalosMobileMarkdownExport: () => ({ content: '', content_type: 'text/markdown' }) }))
vi.mock('@/services/localEngineDoctor', () => ({ talosLocalEngineDoctorRows: async () => [{ id: 'a', labelKey: 'riga.motore', value: 'pronto', ok: true }] }))
vi.mock('@/services/dictationCasa', () => ({ talosLingueDichiarate: async () => ({ languages: ['it', 'sw-KE'], preferred: '', system: '' }) }))
vi.mock('@/services/kernelDoctor', () => ({ talosKernelDoctorRows: async () => { throw new Error('rotto') } }))
vi.mock('@/stores/modelTransfers', async (originale) => ({
    ...await originale<typeof import('@/stores/modelTransfers')>(),
    talosRefreshModelTransfer: async () => {},
    talosModelTransfers: { get items() { return finti.scarichi } },
}))

import { provideTalosTemporaryExit } from '@/composables/useTalosTemporaryExit'
import { talosEphemeralSessionId } from '@/lib/chat/ephemeralSession'
import { creaFontiAzioni, type TalosPrestitoDellaChat } from '@/lib/tools/azioniTalos/fonti'
import { TALOS_LUOGHI } from '@/lib/tools/azioniTalos/azioni'
import { createTalosAzioniTools } from '@/lib/tools/azioniTalos/attrezzi'
import { __resetTalosSpeechServiceForTests } from '@/services/speech'
import { useSettingsStore } from '@/stores/settings'

const una = (id: string, altro: object = {}) => ({ id, title: id, updated_at: '', metadata: {}, persistence_mode: 'persistent', ...altro })
const stato = reactive({ sending: true, persistenceStatus: 'ready', persistenceError: null })
const attiva = ref<{ id: string }>({ id: 'qui' })
const sospesa = ref(false)
const compatta = vi.fn(async () => ({ ok: true, compattato: true }))
const scegli = vi.fn(async () => {})
const nuova = vi.fn(async () => {})
const smonta: Array<() => void> = []

const profilo = (id: string, provider: string) => ({ id, provider, model: `${provider}:${id}`, provider_model_id: id, display_name: id, show_in_composer: true, has_secret: true })
/** Come li scrive `modelliDelPc.ts`: l'id col segno del computer, il modello vero accanto. */
const sulPc = (model: string, provider: string) => ({ ...profilo(`pc:${model}`, provider), model, display_name: model })
const CLAUDE = 'pc:esterno:abbonamento-claude'
const ANTIGRAVITY = 'pc:esterno:antigravity'
const profili = [
    profilo('gemma', 'local'), profilo('mimo', 'deepseek'), profilo('mimo2', 'deepseek'), profilo('gpt', 'openai'),
    sulPc('esterno:abbonamento-claude', 'esterno'), sulPc('esterno:antigravity', 'esterno'), sulPc('local:qwen', 'computer'), sulPc('local:llama', 'computer'), sulPc('openai:gpt-6', 'openai'),
]
const messaggi = reactive([
    { id: 'u1', role: 'user', content: 'prima' }, { id: 'a1', role: 'assistant', content: 'sì' }, { id: 'u2', role: 'user', content: 'adesso' },
])
const nascondi = vi.fn((_id: string): string | null => 'gettone')
const salva = vi.fn(async () => ({ ok: true as const }))
let scelto = 'gemma'
const attivita = (operation: string, status: string, id: string) => ({ operation, status, evidence: { id, title: `T ${id}` } })

function fonti() {
    const sessions = [una('qui'), una('altra'), una('codice', { metadata: { codice: true } }), una('effimera', { persistence_mode: 'temporary' })]
    return creaFontiAzioni({
        sessione: 'qui',
        sospesa: () => sospesa.value,
        controllore: {
            chat: { sessions, history: sessions, state: stato, activeSession: attiva, compattaOra: compatta, messages: messaggi, hideMessageTurn: nascondi, undoMessageTurn: () => true,
                exportSnapshot: async () => ({ messages: [], activities: [attivita('tool.artifact_create', 'succeeded', 'buono'), attivita('tool.artifact_create', 'failed', 'rotto'), attivita('tool.note_create', 'succeeded', 'nota')] }),
            },
            sessionLifecycle: { newSession: nuova, selectSession: async (id: string) => { if (id !== 'sparita') attiva.value = { id } } },
            saveArtifactToLibrary: salva, setModelVisibility: async () => {}, setModelDisplayName: async () => {},
            profiles: ref(profili), selectedModelId: { get value() { return scelto } }, selectedProfile: ref(null), selectModel: scegli,
            effort: ref('high'), effortLadder: ref(['high']), selectEffort: async () => {}, thinking: ref(false), setThinking: async () => {},
        },
        deposito: {
            searchMessages: async (termine: string) => [{ messageId: 'm1', sessionId: 'altra', excerpt: 'uno' }, { messageId: termine, sessionId: 'qui', excerpt: termine }],
            measureSession: async (id: string) => ({ messages: id === 'altra' ? 2 : 0, last_at: '2026-12-29T11:00:00Z' }),
        },
        modelloLocaleInUso: () => '/m/uno/gemma.gguf',
    } as unknown as TalosPrestitoDellaChat)
}

const visibile = (valore: DocumentVisibilityState) => vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(valore)

beforeEach(() => {
    Object.assign(finti, { rotta: { name: 'chat', query: {} }, dirotta: null, tolti: [], consegna: async () => 'shared' })
    stato.sending = true
    sospesa.value = false
    attiva.value = { id: 'qui' }
    compatta.mockClear()
    scegli.mockClear()
    nascondi.mockClear()
    salva.mockClear()
    scelto = 'gemma'
    visibile('visible')
})
afterEach(() => {
    while (smonta.length) smonta.pop()!()
    nuova.mockClear()
    vi.restoreAllMocks()
})

it('⛔ apre la scheda giusta; con l’app nascosta o una rotta che devia non dice di averla aperta', async () => {
    expect(await fonti().apri(TALOS_LUOGHI['settings.privacy'])).toBe('visibile')
    expect(finti.rotta).toEqual({ name: 'settings', query: { tab: 'privacy' } })
    finti.dirotta = 'setup'
    expect(await fonti().apri(TALOS_LUOGHI.notes)).toBe('no')
    finti.dirotta = null
    visibile('hidden')
    expect(await fonti().apri(TALOS_LUOGHI.notes)).toBe('no')
    expect(finti.rotta.name).toBe('setup')
})

it('⛔ le sessioni di Codice e le chat temporanee non si vedono', () => {
    expect(fonti().chat().map((voce) => voce.id)).toEqual(['qui', 'altra'])
})

it('una conversazione che non si apre non è «mostrata»', async () => {
    expect(await fonti().mostraChat('altra')).toBe('visibile')
    expect(await fonti().mostraChat('sparita')).toBe('no')
})

/** La domanda vera della shell, montata come in `App.vue`: si risponde da `uscita`. */
function conLaShell(messaggi = true) {
    const bloccata = ref(false)
    let uscita!: ReturnType<typeof provideTalosTemporaryExit>
    const pagina = mount(defineComponent({
        setup() {
            uscita = provideTalosTemporaryExit({
                activeId: () => attiva.value.id, hasMessages: () => messaggi, blocked: () => bloccata.value, route: () => '/',
            })
            return () => h('div')
        },
    }))
    smonta.push(() => pagina.unmount())
    return { uscita, bloccata }
}

it('⛔ dalla chat temporanea si esce solo se la persona dice di sì: se resta, niente è cambiato', async () => {
    const temporanea = talosEphemeralSessionId('segreta')
    attiva.value = { id: temporanea }
    const { uscita } = conLaShell()
    for (const [chiedi, destinazione] of [
        [() => fonti().nuovaChat(), { kind: 'new' }],
        [() => fonti().mostraChat('altra'), { kind: 'open', id: 'altra', title: 'altra' }],
    ] as const) {
        const esito = chiedi()
        await vi.waitFor(() => expect(uscita.pending.value?.target).toEqual(destinazione))
        expect(attiva.value.id).toBe(temporanea)
        uscita.stay()
        expect(await esito).toBe('rimasta')
        expect(attiva.value.id).toBe(temporanea)
    }
    expect(nuova).not.toHaveBeenCalled()
    const esito = fonti().mostraChat('altra')
    await vi.waitFor(() => expect(uscita.pending.value).not.toBeNull())
    uscita.leave()
    expect(await esito).toBe('visibile')
    expect(attiva.value.id).toBe('altra')
})

it('⛔ se la domanda non si può fare (app chiusa dal PIN, un’altra domanda aperta, nessuna shell) si resta', async () => {
    attiva.value = { id: talosEphemeralSessionId('segreta') }
    expect(await fonti().nuovaChat()).toBe('rimasta')
    const { uscita, bloccata } = conLaShell()
    const prima = fonti().nuovaChat()
    await vi.waitFor(() => expect(uscita.pending.value).not.toBeNull())
    expect(await fonti().mostraChat('altra')).toBe('rimasta')
    bloccata.value = true
    expect(await prima).toBe('rimasta')
    expect(await fonti().nuovaChat()).toBe('rimasta')
    expect(nuova).not.toHaveBeenCalled()
})

it('una chat temporanea ancora vuota si lascia senza domanda, come dai bottoni', async () => {
    attiva.value = { id: talosEphemeralSessionId('vuota') }
    conLaShell(false)
    expect(await fonti().nuovaChat()).toBe('visibile')
    expect(nuova).toHaveBeenCalledTimes(1)
})

it('⛔ con l’app chiusa dal PIN niente è «aperto»: si vedrà dopo lo sblocco', async () => {
    const { bloccata } = conLaShell()
    bloccata.value = true
    expect(await fonti().apri(TALOS_LUOGHI.notes)).toBe('dopo-sblocco')
    expect(await fonti().nuovaChat()).toBe('dopo-sblocco')
    bloccata.value = false
    expect(await fonti().apri(TALOS_LUOGHI.notes)).toBe('visibile')
})

it('⛔ il modello non cambia se la persona sta guardando un’altra conversazione', async () => {
    await fonti().impostazione('set.model').scrivi('x')
    expect(scegli).toHaveBeenCalledTimes(1)
    attiva.value = { id: 'altra' }
    await expect(fonti().impostazione('set.model').scrivi('x')).rejects.toThrow('another chat')
    expect(scegli).toHaveBeenCalledTimes(1)
})

it('⛔ la compattazione aspetta la fine della risposta e parte una volta sola', async () => {
    fonti().compattaDopo('qui')
    await nextTick()
    expect(compatta).not.toHaveBeenCalled()
    for (const occupato of [false, true, false]) { stato.sending = occupato; await nextTick() }
    expect(compatta).toHaveBeenCalledTimes(1)
})

it('⛔ due modelli con lo stesso nome di file si distinguono: si elimina quello chiesto', async () => {
    finti.file = ['/m/uno/gemma.gguf', '/m/due/gemma.gguf', '/m/qwen.gguf'].map((path) => ({ path, name: path, bytes: 1 }))
    const { modelli } = await fonti().modelli()
    expect(modelli.map((voce) => [voce.id, voce.inUso])).toEqual([['/m/uno/gemma.gguf', true], ['/m/due/gemma.gguf', true], ['qwen.gguf', false]])
    expect(await fonti().eliminaModello('gemma.gguf')).toBe(false)
    expect(await fonti().eliminaModello('/m/due/gemma.gguf')).toBe(true)
    expect(finti.tolti).toEqual(['/m/due/gemma.gguf'])
})

it('⛔ il foglio di condivisione chiuso è un annullo, un guasto resta un guasto', async () => {
    finti.consegna = async () => { throw new Error('Share canceled') }
    expect(await fonti().esporta('qui')).toBe('annullato')
    finti.consegna = async () => { throw new Error('disk full') }
    await expect(fonti().esporta('qui')).rejects.toThrow('disk full')
})

it('la diagnosi dà le etichette della schermata, e una parte che non si legge lo dice', async () => {
    const righe = await fonti().diagnosi()
    expect(righe).toContainEqual({ nome: 'riga.motore', valore: 'pronto', ok: true })
    expect(righe).toContainEqual({ nome: 'Agent core', valore: 'could not be read', ok: false })
})

it('⛔ fra i turni che si possono togliere non c’è quello presente, e da un’altra chat nessuno', () => {
    expect(fonti().turni()).toEqual([{ id: 'u1', testo: 'prima' }])
    attiva.value = { id: 'altra' }
    expect(fonti().turni()).toBeNull()
})

it('⛔ un turno si toglie solo a risposta finita, e chi ci ripensa prima lo tiene', async () => {
    fonti().togliTurnoDopo('u1')
    await nextTick()
    expect(nascondi).not.toHaveBeenCalled()
    expect(fonti().lasciaTurno('u1')).toBe(true)
    stato.sending = false
    await nextTick()
    expect(nascondi).not.toHaveBeenCalled()
    stato.sending = true
    fonti().togliTurnoDopo('u1')
    stato.sending = false
    await nextTick()
    expect(nascondi.mock.calls).toEqual([['u1']])
    expect(fonti().lasciaTurno('u1')).toBe(false)
})

it('⛔ dal modello del dispositivo a uno in rete: sempre il sì, e la scheda dice dove va la chat', () => {
    const voce = () => fonti().impostazione('set.model')
    expect(voce().confermaSempre!('mimo')).toBe(true)
    expect(voce().frase!('mimo')).toContain('DeepSeek')
    expect(voce().frase!('mimo')).toMatch(/already written|già scritti/u)
})

it('⛔ ogni cambio di fornitore chiede sempre e lo nomina; dentro lo stesso fornitore vale il permesso normale', () => {
    const voce = () => fonti().impostazione('set.model')
    scelto = 'mimo'
    expect(voce().confermaSempre!('gpt')).toBe(true)
    expect(voce().frase!('gpt')).toContain('OpenAI')
    expect(voce().confermaSempre!('gemma')).toBe(true)
    expect(voce().frase!('gemma')).toMatch(/on this device|su questo dispositivo/u)
    expect(voce().confermaSempre!('mimo2')).toBe(false)
    expect(voce().frase!('mimo2')).toContain('DeepSeek')
    for (const id of ['gpt', 'gemma', 'mimo2']) expect(voce().frase!(id)).toMatch(/next chats|prossime chat/u)
})

it('⛔ conta il destinatario vero, non il gruppo: da Claude ad Antigravity si chiede, e la carta nomina chi riceve', () => {
    const voce = fonti().impostazione('set.model')
    scelto = CLAUDE
    expect(voce.confermaSempre!(ANTIGRAVITY)).toBe(true)
    expect(voce.frase!(ANTIGRAVITY)).toMatch(/goes to Antigravity \(through your computer\)|Antigravity \(attraverso il tuo computer\) riceve/u)
    expect(voce.frase!(ANTIGRAVITY)).not.toMatch(/keeps going|riceve sempre/u)
    // Lo stesso fornitore ma attraverso il computer: in mezzo c'è una macchina in più, e un altro accesso.
    scelto = 'gpt'
    expect(voce.confermaSempre!('pc:openai:gpt-6')).toBe(true)
    expect(voce.frase!('pc:openai:gpt-6')).toMatch(/OpenAI \((?:through your|attraverso il tuo) computer\)/u)
    // Due modelli dello stesso computer sono la stessa casa: vale il permesso normale.
    scelto = 'pc:local:qwen'
    expect(voce.confermaSempre!('pc:local:llama')).toBe(false)
    expect(voce.confermaSempre!(CLAUDE)).toBe(true)
    scelto = 'gemma'
    expect(voce.frase!('pc:local:qwen')).toMatch(/sent to your computer|il tuo computer riceve/u)
})

it('⛔ la carta del modello della chat dice se cambia anche quello delle nuove sessioni Codice', async () => {
    const carta = (id: string) => fonti().impostazione('set.model').frase!(id)
    const ANCHE = /New Code sessions will use it too|anche le nuove sessioni Codice/u
    const NO = /New Code sessions will not use this model|nuove sessioni Codice non useranno/u
    const parteDa = (codice_model: string | null) => useSettingsStore().setShell({ codice_model })
    try {
        await parteDa(null)
        expect(carta('gpt')).toMatch(ANCHE)
        // Un agente esterno del computer non è un fornitore del Codice del dispositivo.
        expect(carta(CLAUDE)).toMatch(NO)
        await parteDa('mimo')
        expect(carta('gpt')).toMatch(NO)
        expect(carta('mimo')).toMatch(ANCHE)
    } finally { await parteDa(null) }
})

it('⛔ «animazioni di serie» si rileggono: vero solo se lo sono davvero', async () => {
    const settings = useSettingsStore()
    await settings.setMotionPreferences({ speed: 150 })
    expect(await fonti().animazioniDiSerie()).toBe(true)
    await settings.setMotionPreferences({ speed: 150 })
    const sorda = vi.spyOn(settings, 'resetMotionPreferences').mockResolvedValue(undefined)
    try { expect(await fonti().animazioniDiSerie()).toBe(false) } finally { sorda.mockRestore() }
    await settings.resetMotionPreferences()
})

it('⛔ le velocità e le larghezze sono numeri interi, la voce no', () => {
    expect(fonti().impostazione('set.motion_speed').valori()).toMatchObject({ intero: true })
    expect(fonti().impostazione('set.sidebar_width').valori()).toMatchObject({ intero: true })
    expect(fonti().impostazione('set.voice_speed').valori()).not.toHaveProperty('intero')
})

it('⛔ quanto manca a uno scaricamento si dice solo quando il totale si sa', async () => {
    const voce = (id: string, totalBytes: number) => ({ id, modelName: id, paths: [], phase: 'paused', totalBytes, haveBytes: 400 })
    finti.scarichi = [voce('noto', 1_000), voce('ignoto', 0)]
    try {
        expect((await fonti().scaricamenti()).map((riga) => riga.mancano)).toEqual([600, null])
    } finally { finti.scarichi = [] }
})

it('⛔ il modello delle sessioni Codice: la carta dice a quale fornitore andranno', () => {
    const voce = fonti().impostazione('set.code_model')
    expect(voce.frase!('gpt')).toContain('OpenAI')
    scelto = 'mimo'
    expect(voce.frase!('same-as-chat')).toContain('DeepSeek')
})

it('⛔ anche per le sessioni Codice un destinatario nuovo si chiede sempre, e uno già scelto no', async () => {
    const voce = fonti().impostazione('set.code_model')
    const parteDa = (codice_model: string | null) => useSettingsStore().setShell({ codice_model })
    try {
        scelto = 'mimo'
        await parteDa(null)
        expect(voce.confermaSempre!('gpt')).toBe(true)
        expect(voce.confermaSempre!('mimo2')).toBe(false)
        expect(voce.confermaSempre!('same-as-chat')).toBe(false)
        await parteDa('gpt')
        expect(voce.confermaSempre!('same-as-chat')).toBe(true)
        expect(voce.confermaSempre!('mimo')).toBe(true)
        expect(voce.confermaSempre!('gpt')).toBe(false)
        // Il modello di prima non c'è più: non si sa a chi andavano, quindi si chiede.
        await parteDa('sparito')
        expect(voce.confermaSempre!('mimo')).toBe(true)
    } finally { await parteDa(null) }
})

it('⛔ la lingua della dettatura offre quelle che il dispositivo dichiara, come il menu della schermata Voce', async () => {
    const [azione] = createTalosAzioniTools(async () => fonti())
    const trovato = await azione!.run({ op: 'search', name: 'set.dictation_language' } as never)
    expect(trovato.content).toContain('sw-KE')
    const scritto = await azione!.run({ op: 'run', name: 'set.dictation_language', value: 'sw-KE' } as never)
    expect(scritto.content).toContain('set.dictation_language is now sw-KE')
    await useSettingsStore().setVoicePreferences({ dictation_language: 'auto' })
})

it('⛔ le voci arrivano dopo: si aspettano come fa il menu, e «default» rimette la voce di serie', async () => {
    let letture = 0
    vi.stubGlobal('SpeechSynthesisUtterance', function Frase() {})
    vi.stubGlobal('speechSynthesis', {
        getVoices: () => ++letture < 3 ? [] : [{ voiceURI: 'it-voce-1', name: 'uno', lang: 'it-IT' }],
        addEventListener: () => {},
    })
    __resetTalosSpeechServiceForTests()
    try {
        const [azione] = createTalosAzioniTools(async () => fonti())
        expect((await azione!.run({ op: 'run', name: 'set.voice', value: 'it-voce-1' } as never)).content).toContain('set.voice is now it-voce-1')
        expect(useSettingsStore().state.voice.voice_uri).toBe('it-voce-1')
        expect((await azione!.run({ op: 'run', name: 'set.voice', value: 'default' } as never)).content).toContain('set.voice is now default')
        expect(useSettingsStore().state.voice).toMatchObject({ engine: 'system', voice_uri: null })
    } finally {
        vi.unstubAllGlobals()
        __resetTalosSpeechServiceForTests()
    }
})

it('⛔ i file della dettatura non sono modelli: né in elenco né da eliminare', async () => {
    finti.file = ['/m/silero_vad.onnx', '/m/whisper.bin', '/m/qwen.gguf'].map((path) => ({ path, name: path, bytes: 1 }))
    expect((await fonti().modelli()).modelli.map((voce) => voce.id)).toEqual(['qwen.gguf'])
    expect(await fonti().eliminaModello('whisper.bin')).toBe(false)
    expect(finti.tolti).toEqual([])
})

it('⛔ una carta in sospeso non è la fine della risposta: turno e compattazione aspettano anche quella', async () => {
    stato.sending = false
    sospesa.value = true
    fonti().togliTurnoDopo('u1')
    fonti().compattaDopo('qui')
    await nextTick()
    expect(nascondi).not.toHaveBeenCalled()
    expect(compatta).not.toHaveBeenCalled()
    stato.sending = true
    sospesa.value = false
    await nextTick()
    expect(nascondi).not.toHaveBeenCalled()
    stato.sending = false
    await nextTick()
    expect(nascondi).toHaveBeenCalledTimes(1)
    expect(compatta).toHaveBeenCalledTimes(1)
})

it('la misura di una chat conta i messaggi scritti e letti, non quelli di servizio', async () => {
    expect(await fonti().misuraChat('altra')).toEqual({ messaggi: 2, ultimo: '2026-12-29T11:00:00Z' })
})

it('⛔ gli artefatti sono solo quelli riusciti, e si salvano solo dalla chat a schermo', async () => {
    expect(await fonti().artefatti()).toEqual([{ id: 'buono', titolo: 'T buono' }])
    expect((await fonti().salvaArtefatto('buono', 'X')).ok).toBe(true)
    attiva.value = { id: 'altra' }
    expect((await fonti().salvaArtefatto('buono', 'X')).ok).toBe(false)
    expect(salva).toHaveBeenCalledTimes(1)
})

it('un messaggio trovato con due parole conta una volta', async () => {
    const trovati = await fonti().cercaNeiMessaggi('pizza napoli')
    expect(trovati.filter((voce) => voce.chat === 'altra')).toHaveLength(1)
    expect(trovati).toHaveLength(3)
})
