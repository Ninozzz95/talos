// @vitest-environment jsdom
/**
 * L'app e la barra sono due WebView: moduli separati, un disco solo. Qui sono due importazioni separate dello stesso codice, e
 * fra le due non passa nessun evento: è il caso della barra sospesa, che un avviso non lo riceve.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const disco = vi.hoisted(() => ({
    voci: new Map<string, string>(), rotto: false, rifiuta: false, dopoLaLettura: null as null | ((key: string) => void),
}))
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: async ({ key }: { key: string }) => {
            // Guasti solo i segni: le altre voci del disco servono alla scheda stessa.
            if (disco.rotto && key.startsWith('talos.planRevocations')) throw new Error('LETTURA_ROTTA')
            const value = disco.voci.get(key) ?? null
            disco.dopoLaLettura?.(key)
            return { value }
        },
        set: async ({ key, value }: { key: string; value: string }) => {
            if (disco.rifiuta) throw new Error('SCRITTURA_ROTTA')
            disco.voci.set(key, value)
        },
    },
}))
const provider = vi.hoisted(() => ({ complete: vi.fn() }))
vi.mock('@/lib/chat/providerRegistry', async (importOriginal) => ({
    loadOpenAiCompatible: (await importOriginal<typeof import('@/lib/chat/providerRegistry')>()).loadOpenAiCompatible,
    providerAdapterFor: (id: string) => ({
        provider: id, requiresSecret: false, requiresEndpoint: false,
        listModels: async () => ({ provider: id, models: [{
            id: 'calm-test', provider: id, displayName: 'Calm test', chatCompatibility: 'supported',
            inputModalities: ['text'], outputModalities: ['text'], supportedParameters: ['tools'],
        }] }),
        complete: provider.complete,
    }),
}))
vi.mock('@/services/localEngine', () => ({ talosWarmLocalModel: vi.fn(async () => ({ opened: true, ms: 0 })) }))

import type { ChatControllerDeps } from '@/stores/chatController'
import type { TalosPlan } from '@/lib/tools/plan'
import { TALOS_EMPTY_CHAIN } from '@/lib/tools/security'
import { talosTestT } from '../../helpers/talosTestI18n'

type Pagina = typeof import('@/lib/tools/planStore') & typeof import('@/lib/tools/planRevocations')
/** I moduli già caricati adesso: gli stessi che usa la chat della stessa pagina. */
const questaPagina = async (): Promise<Pagina> => ({ ...await import('@/lib/tools/planStore'), ...await import('@/lib/tools/planRevocations') })
async function pagina(): Promise<Pagina> {
    vi.resetModules()
    return questaPagina()
}

const piano = (...tools: string[]): TalosPlan => ({
    id: 'piano', state: 'approved', scope: 'conversation', matchArguments: false, risk: 'R2', approvedChain: TALOS_EMPTY_CHAIN,
    steps: tools.map((tool) => ({ id: tool, tool, title: tool, input: {}, digest: tool, state: 'pending' })),
}) as unknown as TalosPlan
/** Come nell'app: i segni si leggono, la domanda si vede, la persona dice sì. */
async function approva(p: Pagina, chat: string | null, ...tools: string[]): Promise<void> {
    p.talosSetPlan(chat, piano(...tools), await p.segniPrimaDellaDomanda(tools))
}
/** Gli strumenti che al passo dopo partirebbero senza chiedere. */
const passi = async (p: Pagina, chat = 'chat') => (await p.talosPlanForTurn(chat, 'invio'))?.steps.map((step) => step.tool) ?? null

beforeEach(() => {
    disco.voci.clear()
    disco.rotto = false
    disco.rifiuta = false
    disco.dopoLaLettura = null
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('una revoca vale anche nell’altra pagina', () => {
    it.each([['app → barra', false], ['barra → app', true]])('«Revoca tutto» chiude i piani di tutte le chat, anche se l’altra pagina era sospesa (%s)', async (_verso, scambia) => {
        const nate = [await pagina(), await pagina()]
        const [una, altra] = (scambia ? nate.reverse() : nate) as [Pagina, Pagina]
        expect(una.talosSetPlan, 'le due pagine devono avere moduli separati').not.toBe(altra.talosSetPlan)
        await approva(altra, 'chat', 'note')
        await approva(altra, null, 'mail')
        expect(await passi(altra), 'prima della revoca il piano vale: la prova ha i denti').toEqual(['note'])
        await una.talosRevocaPiani()
        expect(await passi(altra)).toBeNull()
        expect(await altra.talosPlanForTurn(null, 'invio')).toBeNull()
        expect(altra.talosPianoAttivo.value).toBe(false)
    })

    it('«Chiedi di nuovo» su uno strumento toglie solo quello', async () => {
        const app = await pagina()
        const barra = await pagina()
        await approva(barra, 'chat', 'note', 'mail', 'note')
        await approva(barra, 'sola', 'mail')
        await app.talosTogliDaiPiani('mail')
        expect(await passi(barra)).toEqual(['note', 'note'])
        expect(await passi(barra, 'sola'), 'senza passi il piano si chiude').toBeNull()
        await app.talosTogliDaiPiani('altro')
        expect(await passi(barra)).toEqual(['note', 'note'])
    })

    it('un piano approvato dopo la revoca vale, e la revoca seguente lo chiude', async () => {
        const app = await pagina()
        const barra = await pagina()
        await app.talosRevocaPiani()
        await app.talosTogliDaiPiani('note')
        await approva(barra, 'chat', 'note')
        expect(await passi(barra)).toEqual(['note'])
        await app.talosRevocaPiani()
        expect(await passi(barra)).toBeNull()
        expect(await passi(barra), 'un piano chiuso non torna').toBeNull()
    })

    it('una pagina ricaricata non perde le revoche dell’altra', async () => {
        const barra = await pagina()
        await approva(barra, 'chat', 'note')
        await (await pagina()).talosRevocaPiani()
        await pagina()
        expect(await passi(barra)).toBeNull()
    })

    it('l’ora di sistema all’indietro non riapre niente e non chiude il piano nuovo', async () => {
        const app = await pagina()
        const barra = await pagina()
        vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-30T12:00:00Z') })
        await approva(barra, 'chat', 'note')
        vi.setSystemTime(Date.parse('2020-01-01T00:00:00Z'))
        await app.talosRevocaPiani()
        expect(await passi(barra)).toBeNull()
        await approva(barra, 'chat', 'note')
        vi.setSystemTime(Date.parse('2019-01-01T00:00:00Z'))
        expect(await passi(barra)).toEqual(['note'])
    })

    it('Diagnostica: un piano revocato nell’altra pagina non risulta più in vigore', async () => {
        const altra = await pagina()
        const questa = await pagina()
        const { talosAgentPlanDoctorRows } = await import('@/services/agentPlanDoctor')
        const riga = async () => (await talosAgentPlanDoctorRows({ sessionId: 'chat', scope: 'turn' }))
            .find((r) => r.id === 'agent-plan-current')?.value
        await approva(questa, 'chat', 'note')
        expect(await riga()).toBe('approved · 1 · R2')
        await altra.talosRevocaPiani()
        expect(await riga()).toBe('doctor.agent.planNone')
    })
})

describe('quando il disco non risponde bene', () => {
    it('lettura guasta: si torna a chiedere, e il piano mai revocato rivale quando il disco torna', async () => {
        const barra = await pagina()
        await approva(barra, 'chat', 'note')
        disco.rotto = true
        expect(await passi(barra)).toBeNull()
        disco.rotto = false
        expect(await passi(barra)).toEqual(['note'])
    })

    it('lettura guasta prima della domanda: il piano non si concede', async () => {
        const barra = await pagina()
        disco.rotto = true
        await approva(barra, 'chat', 'note')
        disco.rotto = false
        expect(barra.talosPianoAttivo.value).toBe(false)
        expect(await passi(barra)).toBeNull()
    })

    it('scrittura guasta: si dice, e in questa pagina il piano è chiuso lo stesso', async () => {
        const app = await pagina()
        disco.rifiuta = true
        for (const revoca of [() => app.talosRevocaPiani(), () => app.talosTogliDaiPiani('note')]) {
            await approva(app, 'chat', 'note')
            await expect(revoca()).rejects.toThrow()
            expect(await passi(app)).toBeNull()
        }
    })

    it('una pagina fermata a metà lettura non decide su un disco vecchio: rilegge', async () => {
        const app = await pagina()
        const barra = await pagina()
        await approva(barra, 'chat', 'note')
        let ora = 0
        vi.spyOn(performance, 'now').mockImplementation(() => ora)
        // Letto il segno vecchio la pagina si ferma; intanto l'altra revoca, poi la pagina riparte.
        disco.dopoLaLettura = () => { disco.dopoLaLettura = null; ora += 60_000; void app.talosRevocaPiani() }
        expect(await passi(barra)).toBeNull()
    })
})

describe('nella chat vera', () => {
    const CHIAVE = 'talos.planRevocations.v1'
    const chiama = (...chiamate: [id: string, name: string, args: object][]) => ({
        text: '', model: 'calm-test', finishReason: 'tool_calls',
        toolCalls: chiamate.map(([id, name, args]) => ({ id, name, arguments: JSON.stringify(args) })),
    })
    const orari = (quanti: number) => Array.from({ length: quanti }, (_, i) => [`ora-${i + 1}`, 'time_now', { n: i + 1 }] as [string, string, object])
    /** Dopo l'ennesima lettura di un segno. */
    const allaLettura = (numero: number, fai: () => void, segno = CHIAVE) => {
        let viste = 0
        disco.dopoLaLettura = (key) => { if (key === segno && ++viste === numero) fai() }
    }
    /** Il messaggio del modello al giro `n`: le risposte degli strumenti che ha ricevuto. */
    const ricevute = (n: number): { id: string; testo: string }[] => {
        const visti: { id: string; testo: string }[] = []
        const cerca = (v: unknown): void => {
            if (Array.isArray(v)) { v.forEach(cerca); return }
            const turno = v as { role?: string; toolCallId?: string; content?: string } | null
            if (turno && typeof turno === 'object' && turno.role === 'tool') visti.push({ id: turno.toolCallId!, testo: String(turno.content) })
        }
        for (const valore of Object.values(provider.complete.mock.calls[n]![0] as object)) cerca(valore)
        return visti
    }

    async function chat() {
        const altra = await pagina()
        vi.resetModules()
        const { createChatController } = await import('@/stores/chatController')
        const { createMemoryChatRepository } = await import('@/repositories/memoryChatRepository')
        const { useSettingsStore } = await import('@/stores/settings')
        const questa = await questaPagina()
        const settings = useSettingsStore()
        await settings.setToolPermissions({ read: 'ask', write: 'ask' })
        const controller = createChatController({
            translate: talosTestT('it'), chatRepository: createMemoryChatRepository(),
            transport: { request: vi.fn(async () => { throw new Error('Rete vietata in questa prova') }) },
            hasKey: async () => true, getKey: async () => 'fake-key', getEndpoint: async () => null, settings,
        } as unknown as ChatControllerDeps)
        await controller.init()
        await controller.selectModel('openai:calm-test')
        provider.complete.mockReset().mockResolvedValue({ text: 'Fatto.', model: 'calm-test', finishReason: 'stop' })
        const domande = () => controller.pendingToolAuthorizations.value
        return { altra, questa, settings, controller, domande, giri: () => provider.complete.mock.calls.length }
    }
    type Chat = Awaited<ReturnType<typeof chat>>
    async function conLaChat(prova: (c: Chat) => Promise<void>) {
        const c = await chat()
        try { await prova(c) } finally { c.controller.dispose() }
    }
    /** Il modello chiama `time_now`, che da regola chiede; il piano approvato in questa pagina lo coprirebbe. */
    const colPiano = (c: Chat, chiamate: ReturnType<typeof orari>, poi: () => Promise<void> | void) => {
        provider.complete.mockImplementationOnce(async () => {
            await approva(c.questa, c.controller.chat.activeSession.value!.id, 'time_now')
            await poi()
            return chiama(...chiamate)
        })
    }

    it('senza revoche il passo del piano parte da solo: la prova ha i denti', () => conLaChat(async (c) => {
        colPiano(c, orari(1), () => undefined)
        await c.controller.send('Che ore sono adesso?')
        expect([c.domande().length, c.giri()]).toEqual([0, 2])
    }), 30_000)

    it.each([
        ['tutto', (altra: Pagina) => altra.talosRevocaPiani()],
        ['solo quello strumento', (altra: Pagina) => altra.talosTogliDaiPiani('time_now')],
    ] as const)('revocato nell’altra pagina durante la risposta, il passo torna una domanda (%s)', (_caso, revoca) => conLaChat(async (c) => {
        colPiano(c, orari(1), () => revoca(c.altra))
        await c.controller.send('Che ore sono adesso?')
        expect([c.domande().length, c.giri()]).toEqual([1, 1])
    }), 30_000)

    // Sei chiamate: 6 letture alla barriera, 1 al cancello del piano, poi una per esecuzione, quattro insieme.
    it.each([
        ['revoca', () => { disco.voci.set(CHIAVE, 'revocato') }],
        ['disco guasto', () => { disco.rotto = true }],
    ] as const)('sei chiamate e un guasto dopo le prime quattro (%s): le ultime due tornano una domanda, poi il giro finisce', (_caso, guasto) => conLaChat(async (c) => {
        colPiano(c, orari(6), () => allaLettura(11, guasto, `${CHIAVE}.time_now`))
        await c.controller.send('Che ore sono adesso?')
        disco.dopoLaLettura = null
        expect([c.domande().map((d) => d.tool), c.giri()]).toEqual([['time_now', 'time_now'], 1])

        disco.rotto = false
        for (const domanda of [...c.domande()]) await c.controller.decideToolAuthorization(domanda.request_id, 'allow_once')
        await vi.waitFor(() => expect(c.giri()).toBe(2), { timeout: 5_000 })
        expect(ricevute(1).map((r) => r.id)).toEqual(['ora-1', 'ora-2', 'ora-3', 'ora-4', 'ora-5', 'ora-6'])
        expect(ricevute(1).filter((r) => /waiting|Already|Not run/.test(r.testo))).toEqual([])
    }), 30_000)

    /** «Per questa richiesta» sulla scheda; poi il modello richiama lo stesso strumento. */
    async function perQuestaRichiesta(c: Chat, traLaDomandaEIlSi: () => Promise<void> | void) {
        provider.complete
            .mockResolvedValueOnce(chiama(['ora-1', 'time_now', { n: 1 }]))
            .mockResolvedValueOnce(chiama(['ora-2', 'time_now', { n: 2 }]))
        await c.controller.send('Che ore sono adesso?')
        expect(c.domande()).toHaveLength(1)
        await traLaDomandaEIlSi()
        const prima = c.domande()[0]!.request_id
        await c.controller.decideToolAuthorization(prima, 'allow_turn')
        await vi.waitFor(() => expect([c.giri() === 3, c.domande().some((d) => d.request_id !== prima)]).toContain(true), { timeout: 5_000 })
        return { domande: c.domande().length, giri: c.giri() }
    }
    /** La prima lettura dopo il sì dura due secondi: un dispositivo occupato. */
    const primaLetturaLenta = () => {
        const vera = performance.now.bind(performance)
        let ritardo = 0
        vi.spyOn(performance, 'now').mockImplementation(() => vera() + ritardo)
        allaLettura(1, () => { ritardo += 2_000 })
    }

    it.each([
        ['nel mezzo non succede niente', () => undefined, { domande: 0, giri: 3 }],
        ['dopo il sì il disco è lento', () => primaLetturaLenta(), { domande: 0, giri: 3 }],
        ['revoca nell’altra pagina', (c: Chat) => c.altra.talosRevocaPiani(), { domande: 1, giri: 2 }],
    ] as const)('«Per questa richiesta», fra la scheda e il sì: %s', (_caso, traLaDomandaEIlSi, atteso) => conLaChat(async (c) => {
        expect(await perQuestaRichiesta(c, () => traLaDomandaEIlSi(c))).toEqual(atteso)
    }), 30_000)

    it('segni illeggibili prima della scheda: «Per questa richiesta» vale una volta', () => conLaChat(async (c) => {
        disco.dopoLaLettura = null
        provider.complete.mockImplementationOnce(async () => { disco.rotto = true; return chiama(['ora-1', 'time_now', { n: 1 }]) })
            .mockResolvedValueOnce(chiama(['ora-2', 'time_now', { n: 2 }]))
        await c.controller.send('Che ore sono adesso?')
        disco.rotto = false
        await c.controller.decideToolAuthorization(c.domande()[0]!.request_id, 'allow_turn')
        await vi.waitFor(() => expect(c.giri()).toBeGreaterThan(1), { timeout: 5_000 })
        await vi.waitFor(() => expect(c.domande()).toHaveLength(1), { timeout: 5_000 })
        expect(c.giri()).toBe(2)
    }), 30_000)

    /** Il foglio del piano: due scritture con un permesso salvato, così la barriera passa e il foglio si apre. */
    it.each([
        ['nel mezzo non succede niente', () => undefined, true],
        ['dopo il sì il disco è lento', () => primaLetturaLenta(), true],
        ['revoca nell’altra pagina', (c: Chat) => c.altra.talosRevocaPiani(), false],
    ] as const)('foglio del piano, fra la domanda e il sì: %s', (_caso, traLaDomandaEIlSi, vale) => conLaChat(async (c) => {
        await c.settings.setShell({ plan_scope: 'conversation', library_access: 'allow' })
        await c.settings.setAgentToolEnabled('library_export', true)
        await c.settings.grantToolAuthorization('library_export', ['read', 'write'])
        provider.complete.mockResolvedValueOnce(chiama(['m-1', 'library_export', { reference: 'uno' }], ['m-2', 'library_export', { reference: 'due' }]))
        const invio = c.controller.send('Ricorda queste due cose')
        await vi.waitFor(() => expect(c.controller.planRequest.value).not.toBeNull(), { timeout: 10_000 })
        const chatDelPiano = c.controller.chat.activeSession.value!.id
        await traLaDomandaEIlSi(c)
        c.controller.answerPlan(['m-1', 'm-2'])
        await invio
        expect((await c.questa.talosPianoInVigore(chatDelPiano)) !== null).toBe(vale)
    }), 30_000)
})
