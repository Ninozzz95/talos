/**
 * The opaque reasoning of the engine (`talos_nucleo_replay`) along its whole road: an answer of the engine, the agent loop, the message
 * on disk, the history built again from disk, the next request. No block here is written by hand: they come out of the loop.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const s = vi.hoisted(() => ({ cliente: null as unknown, partiti: [] as Array<{ providerBlocks?: unknown }> }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => s.cliente }))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: async () => true, talosR4Disponibile: async () => true }))
vi.mock('@/services/secureKeyStore', () => ({ getProviderKey: async () => 'credenziale-fittizia' }))
// the eight adapters of the chat are frozen: here they keep everything of their own, and only write down what they are asked to send
vi.mock('@/lib/chat/providerRegistry', async (originale) => {
    const vero = await originale<typeof import('@/lib/chat/providerRegistry')>()
    return { ...vero, providerAdapterFor: (id: string) => {
        const adattatore = vero.providerAdapterFor(id)
        if (!(id in vero.TALOS_MOBILE_PROVIDER_ADAPTERS)) return adattatore
        return { ...adattatore, streamComplete: undefined, complete: async (input: { turns: typeof s.partiti }) => {
            s.partiti = input.turns
            return { text: 'ok', model: 'm', finishReason: 'stop' }
        } }
    } }
})

import { buildChatCompletion } from '@/lib/chat/chatCompletion'
import { ADATTATORI_DEL_NUCLEO, TALOS_MOBILE_PROVIDER_ADAPTERS } from '@/lib/chat/providerRegistry'
import { nucleoAdapter } from '@/lib/chat/providers/nucleoAdapter'
import { metadatiDellaRisposta } from '@/lib/chat/rispostaInterrotta'
import { talosTurniDallaStoria } from '@/lib/chat/storiaConLeChiamate'
import { resumeTalosAgentLoop, runTalosAgentLoop, type TalosAgentLoopCheckpointV1 } from '@/lib/tools/agentLoop'
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'
import type { ChatTurn } from '@/stores/chat'
import { nucleoFinto } from '../../helpers/nucleoFinto'
import statoAnthropicDelNucleo from '../../fixtures/stato-anthropic-del-nucleo.json'

type Dati = Record<string, unknown>
const SEGNO = 'pensiero-che-resta-a-chi-lo-ha-scritto'
const numerati = (...eventi: Dati[]) => eventi.map((e, i) => ({ seq: i + 1, ...e }))
const attrezzo = (id: string) => ({ id, type: 'function', function: { name: 'notes_find', arguments: '{"q":"x"}' } })

/** One round of the engine as a provider with OpenAI's shape answers it. */
const giroCompatibile = (testo: string, id?: string) => ({ eventi: numerati(
    { type: 'text', delta: testo }, ...(id ? [{ type: 'tool_calls', calls: [attrezzo(id)] }] : []),
    { type: 'done', finishReason: id ? 'tool_calls' : 'stop', replay: { reasoning_content: `${SEGNO} ${testo}` } },
) })
/**
 * The content of one round with Anthropic's shape, as the engine keeps it. D1: the shape is the one RECORDED from the real engine
 * (`NV-04` compares the file with it), only the words and the id change here; written by hand, it hid that no state ever went back.
 */
const contenutoAnthropic = (testo: string, id?: string): Dati[] => (JSON.parse(JSON.stringify(statoAnthropicDelNucleo.content)) as Dati[]).flatMap((parte) => {
    if (parte.type === 'reasoning') return [{ ...parte, text: SEGNO }]
    if (parte.type === 'text') return [{ ...parte, text: testo }]
    return id ? [{ ...parte, toolCallId: id }] : []
})
/** One round as a provider with Anthropic's shape answers it: the state holds the WHOLE content of that round. */
const giroAnthropic = (testo: string, id?: string) => ({ eventi: numerati(
    { type: 'text', delta: testo }, ...(id ? [{ type: 'tool_calls', calls: [attrezzo(id)] }] : []),
    { type: 'done', finishReason: id ? 'tool_calls' : 'stop', replay: { talos_provider_state: { ...statoAnthropicDelNucleo, model: 'm', content: contenutoAnthropic(testo, id) } } },
) })

function completa(fornitore: string) {
    const provider = fornitore as TalosMobileProviderId
    return buildChatCompletion(() => ({
        profile: { id: `${fornitore}:m`, provider, model: 'm', display_name: 'M', status: 'healthy', has_secret: true, effort_levels: [], supports_thinking: false, show_in_composer: true, capabilities: null, probe_ok: null },
        providerModel: { id: 'm', provider, displayName: 'M', chatCompatibility: 'supported', inputModalities: ['text'], outputModalities: ['text'], supportedParameters: ['tools'] },
        apiKey: 'credenziale-fittizia', endpoint: 'http://127.0.0.1:9', effort: 'off', thinking: false,
    }) as never, { request: async () => { throw new Error('no request leaves this test') } } as never)
}
function motore(...collegamenti: Array<{ eventi: Dati[] }>) {
    const nucleo = nucleoFinto({ collegamenti })
    s.cliente = nucleo.cliente
    return nucleo
}
const ciclo = (fornitore: string, turni: ChatTurn[], altro: Dati = {}) => runTalosAgentLoop(turni, {
    complete: (t: ChatTurn[]) => completa(fornitore)(t),
    execute: async () => ({ content: 'trovata', ok: true }),
    ...altro,
} as never)

/** What the next request of this chat reads from disk, once the answer has been saved. */
async function daDisco(esito: Awaited<ReturnType<typeof ciclo>>, giri: number, metadata: Dati = {}): Promise<ChatTurn[]> {
    const confini = Array.from({ length: giri }, (_, i) => ({ testo: i + 1, ragionamento: 0, attrezzi: [{ name: 'notes_find', detail: null }] }))
    const salvati = { ...await metadatiDellaRisposta(esito as never, giri ? confini as never : [], esito.text, '', ((k: string) => k) as never), ...metadata }
    return talosTurniDallaStoria({ messaggi: [
        { id: 'u1', role: 'user', content: 'cerca' },
        { id: 'a1', role: 'assistant', content: esito.text, metadata: JSON.parse(JSON.stringify(salvati)) as Dati },
        { id: 'u2', role: 'user', content: 'e poi?' },
    ] as never, conAllegati: new Set() })
}
const assistenti = (corpo: { messages: Dati[] }) => corpo.messages.filter((m) => m.role === 'assistant')

beforeEach(() => {
    ADATTATORI_DEL_NUCLEO.clear()
    for (const id of ['zai', 'zai-anthropic']) ADATTATORI_DEL_NUCLEO.set(id, nucleoAdapter(id as TalosMobileProviderId, { dorme: async () => {} }))
})

describe('T1: the reasoning of the engine never leaves toward anyone else', () => {
    it('T1-01 none of the eight providers of the chat receives it, and the one who wrote it does', async () => {
        const nucleo = motore(giroCompatibile('Prima.'), giroCompatibile('Seconda.'))
        const turni = await daDisco(await ciclo('zai', [{ role: 'user', content: 'cerca' }]), 0)
        expect(JSON.stringify(turni)).toContain(SEGNO)
        for (const [id, adattatore] of Object.entries(TALOS_MOBILE_PROVIDER_ADAPTERS)) {
            expect(adattatore.provider).toBe(id)
            s.partiti = []
            await completa(id)(turni)
            const partiti = s.partiti
            expect(partiti, id).toHaveLength(3)
            expect(partiti.map((t) => t.providerBlocks), id).toEqual([undefined, undefined, undefined])
            expect(JSON.stringify(partiti), id).not.toContain(SEGNO)
        }
        await completa('zai')(turni)
        expect(assistenti(nucleo.corpoDelGiro(1))[0]).toMatchObject({ content: 'Prima.', reasoning_content: `${SEGNO} Prima.` })
    })

    it('T1-02 the blocks of Anthropic keep going to Anthropic', async () => {
        const cerca = { type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }
        await completa('anthropic')([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b', providerBlocks: [cerca] }, { role: 'user', content: 'c' }])
        expect(s.partiti[1]!.providerBlocks).toEqual([cerca])
    })

    it('T1-03 another provider of the engine does not receive it either', async () => {
        const nucleo = motore(giroCompatibile('Prima.'), giroAnthropic('Seconda.'))
        const turni = await daDisco(await ciclo('zai', [{ role: 'user', content: 'cerca' }]), 0)
        await completa('zai-anthropic')(turni)
        expect(JSON.stringify(nucleo.corpoDelGiro(1))).not.toContain(SEGNO)
    })
})

describe('T2 and T6: the state of a round belongs to that round only', () => {
    it('T2-01 an answer of one round gives its state back in the next message', async () => {
        const nucleo = motore(giroAnthropic('Unica.'), giroAnthropic('Dopo.'))
        await completa('zai-anthropic')(await daDisco(await ciclo('zai-anthropic', [{ role: 'user', content: 'cerca' }]), 0))
        const [prima] = assistenti(nucleo.corpoDelGiro(1))
        expect(prima!.talos_provider_state).toMatchObject({ content: contenutoAnthropic('Unica.') })
    })

    it.each([1, 2])('T2-02 after %i rounds of tools the saved answer keeps its whole text and no state', async (giri) => {
        const risposte = Array.from({ length: giri }, (_, i) => giroAnthropic(`Giro ${i}.`, `call_${i}`))
        const nucleo = motore(...risposte, giroAnthropic('Fine.'), giroAnthropic('Dopo.'))
        const esito = await ciclo('zai-anthropic', [{ role: 'user', content: 'cerca' }])
        expect(esito.executed).toHaveLength(giri)
        expect(esito.providerBlocks).toBeUndefined()
        await completa('zai-anthropic')(await daDisco(esito, giri))
        const prima = assistenti(nucleo.corpoDelGiro(giri + 1))
        expect(JSON.stringify(prima)).not.toContain('talos_provider_state')
        for (let i = 0; i < giri; i += 1) expect(JSON.stringify(prima)).toContain(`Giro ${i}.`)
        expect(JSON.stringify(prima)).toContain('Fine.')
    })

    it('T2-03 a chat saved before this rule loses the state, not its text', async () => {
        const nucleo = motore(giroAnthropic('Dopo.'))
        const blocco = (testo: string) => ({ type: 'talos_nucleo_replay', provider: 'zai-anthropic', replay: { talos_provider_state: { version: 1, content: [{ type: 'text', text: testo }] } } })
        const vecchio = { text: 'Giro 0.\n\nFine.', executed: [] } as never
        for (const [giri, blocchi] of [[0, [blocco('Giro 0.'), blocco('Fine.')]], [1, [blocco('Fine.')]]] as const) {
            const turni = await daDisco(vecchio, giri, { provider_blocks: blocchi })
            expect(JSON.stringify(turni)).not.toContain('talos_provider_state')
            expect(JSON.stringify(turni)).toContain('Giro 0.')
        }
        expect(nucleo.giri()).toHaveLength(0)
    })

    it.each(['zai', 'zai-anthropic'])('T6-01 %s: between one tool and the next each round takes back its own reasoning', async (id) => {
        const giro = id === 'zai' ? giroCompatibile : giroAnthropic
        const nucleo = motore(giro('Uno.', 'call_0'), giro('Due.', 'call_1'), giro('Fine.'))
        await ciclo(id, [{ role: 'user', content: 'cerca' }])
        const corpo = nucleo.corpoDelGiro(2)
        const chiesti = assistenti(corpo)
        expect(chiesti).toHaveLength(2)
        chiesti.forEach((m, i) => {
            const testo = ['Uno.', 'Due.'][i]!
            if (id === 'zai') expect(m.reasoning_content).toBe(`${SEGNO} ${testo}`)
            else expect((m.talos_provider_state as { content: Dati[] } | undefined)?.content).toEqual(contenutoAnthropic(testo, `call_${i}`))
            expect((m.tool_calls as Dati[]).map((c) => c.id)).toEqual([`call_${i}`])
        })
        // every call has its result, right after it
        expect(corpo.messages.filter((m) => m.role === 'tool').map((m) => m.tool_call_id)).toEqual(['call_0', 'call_1'])
    })

    it('T6-02 a state whose calls are not the ones answered is not given back', async () => {
        const giro = giroAnthropic('Uno.', 'call_0')
        ;((giro.eventi.at(-1) as Dati).replay as { talos_provider_state: { content: Dati[] } }).talos_provider_state.content.push(contenutoAnthropic('', 'call_perduta').at(-1)!)
        const nucleo = motore(giro, giroAnthropic('Fine.'))
        await ciclo('zai-anthropic', [{ role: 'user', content: 'cerca' }])
        expect(JSON.stringify(nucleo.corpoDelGiro(1))).not.toContain('talos_provider_state')
    })

    it('T6-03 a turn resumed from its checkpoint gives the state back too, and the blocks of the eight stay where they were', async () => {
        const salvati: TalosAgentLoopCheckpointV1[] = []
        motore(giroAnthropic('Uno.', 'call_0'), giroAnthropic('Fine.'))
        await ciclo('zai-anthropic', [{ role: 'user', content: 'cerca' }], { onBeforeModelCheckpoint: async (c: TalosAgentLoopCheckpointV1) => { salvati.push(JSON.parse(JSON.stringify(c)) as TalosAgentLoopCheckpointV1) } })
        const prima = salvati.find((c) => c.stage === 'before_model')
        expect(prima).toBeDefined()
        const nucleo = motore(giroAnthropic('Fine.'))
        const esito = await resumeTalosAgentLoop(prima!, { complete: (t: ChatTurn[]) => completa('zai-anthropic')(t), execute: async () => ({ content: '', ok: true }) } as never)
        expect(JSON.stringify(nucleo.corpoDelGiro(0))).toContain('talos_provider_state')
        expect(esito.providerBlocks).toBeUndefined()

        const cerca = { type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }
        const visti: ChatTurn[][] = []
        const altro = await runTalosAgentLoop([{ role: 'user', content: 'cerca' }], {
            complete: async (t: ChatTurn[]) => {
                visti.push(t)
                return visti.length === 1 ? { text: 'Uno.', toolCalls: [{ id: 'c', name: 'notes_find', arguments: '{}' }], providerBlocks: [cerca] } : { text: 'Fine.' }
            },
            execute: async () => ({ content: '', ok: true }),
        } as never)
        expect(visti[1]!.some((t) => 'providerBlocks' in t)).toBe(false)
        expect(altro.providerBlocks).toEqual([cerca])
    })
})
