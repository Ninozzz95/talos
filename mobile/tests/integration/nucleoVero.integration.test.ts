/**
 * The adapter of the chat on the REAL `turni-chat.mjs`, run as a process of its own with a fake provider on this machine: no network,
 * no real key. The engine of this tree may still be the one of the released computer, without the route: then the folder comes from
 * `TALOS_NUCLEO_VERO`, and without it the test is skipped and says so.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const s = vi.hoisted(() => ({ cliente: null as unknown }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => s.cliente }))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Pronto: async () => true, talosR4Disponibile: async () => true }))
vi.mock('@/services/secureKeyStore', () => ({ getProviderKey: async () => 'credenziale-fittizia-vera-strada' }))

import { nucleoAdapter } from '@/lib/chat/providers/nucleoAdapter'
import { runTalosAgentLoop } from '@/lib/tools/agentLoop'
import statoAnthropicDelNucleo from '../fixtures/stato-anthropic-del-nucleo.json'
import type { TalosMobileCompletionInput } from '@/lib/chat/providerContracts'
import type { TalosMobileProviderId } from '@/components/chat/mobileChatTypes'

const NUCLEO = [path.resolve(__dirname, '../../../harness-ui'), process.env.TALOS_NUCLEO_VERO ?? '']
    .find((cartella) => cartella && existsSync(path.join(cartella, 'src/turni-chat.mjs')))
const GETTONE = 'gettone-di-prova'
const CHIAVE = 'credenziale-fittizia-vera-strada'
const MISTRAL = 'mistral' as TalosMobileProviderId

type Riga = { porta?: number, chiusa?: boolean, richiesta?: { autorizzazione: string | null, corpo: { model: string, messages: Array<Record<string, unknown>>, tools?: unknown[] } } }
type Ascolto = (d: Record<string, unknown>) => void
let processo: ChildProcess | null = null
const righe: Riga[] = []
let nuova: () => void = () => {}
const aspetta = async (quale: (r: Riga) => boolean): Promise<Riga> => {
    for (;;) {
        const trovata = righe.find(quale)
        if (trovata) return trovata
        await new Promise<void>((fatto) => { nuova = fatto })
    }
}

/** The same events the native plugin gives, over a real socket. */
function ponte(porta: number, chiamate: Array<{ percorso: string, corpo?: string }>) {
    const ascolti = new Map<string, Set<Ascolto>>()
    const flussi = new Map<string, AbortController>()
    const di = (evento: string, d: Record<string, unknown>) => { for (const f of [...(ascolti.get(evento) ?? [])]) f(d) }
    const testate = { cookie: `talos_token=${GETTONE}`, 'sec-fetch-site': 'same-origin' }
    const base = `http://127.0.0.1:${porta}`
    return {
        async richiesta(o: { metodo: string, percorso: string, corpo?: string }) {
            chiamate.push({ percorso: o.percorso, corpo: o.corpo })
            const r = await fetch(base + o.percorso, { method: o.metodo, headers: { ...testate, ...(o.corpo ? { 'content-type': 'application/json' } : {}) }, body: o.corpo })
            return { stato: r.status, corpo: await r.text() }
        },
        async apriFlusso({ id, percorso }: { id: string, percorso: string }) {
            const taglio = new AbortController()
            flussi.set(id, taglio)
            void (async () => {
                const r = await fetch(base + percorso, { headers: testate, signal: taglio.signal })
                if (r.status >= 400) { di('r4Errore', { id, motivo: `HTTP ${r.status}` }); return }
                const lettore = new TextDecoder()
                for await (const pezzo of (r.body ?? []) as AsyncIterable<Uint8Array>) di('r4Pezzo', { id, testo: lettore.decode(pezzo, { stream: true }) })
                di('r4Fine', { id })
            })().catch(() => di('r4Errore', { id, motivo: 'IOException' }))
        },
        async chiudiFlusso({ id }: { id: string }) { flussi.get(id)?.abort() },
        async addListener(evento: string, f: Ascolto) {
            if (!ascolti.has(evento)) ascolti.set(evento, new Set())
            ascolti.get(evento)!.add(f)
            return { remove: async () => { ascolti.get(evento)!.delete(f) } }
        },
    }
}
const chiamate: Array<{ percorso: string, corpo?: string }> = []
const chiedi = (turns: unknown[], altro: Record<string, unknown> = {}, provider = MISTRAL) => nucleoAdapter(provider).streamComplete!({
    model: { id: `${provider}-prova`, provider, displayName: 'Prova', chatCompatibility: 'unknown', inputModalities: ['text'], outputModalities: ['text'], supportedParameters: ['tools'] },
    turns, effort: 'off', thinking: false,
} as unknown as TalosMobileCompletionInput, { apiKey: CHIAVE } as never, { onChunk: () => {}, ...altro } as never, {} as never)

describe.skipIf(!NUCLEO)('NUCLEO VERO: the phone and the real engine', () => {
    beforeAll(async () => {
        processo = spawn(process.execPath, [path.resolve(__dirname, '../helpers/nucleoVero.mjs'), NUCLEO as string, GETTONE], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true })
        createInterface({ input: processo.stdout! }).on('line', (riga) => {
            try { righe.push(JSON.parse(riga) as Riga) } catch { return }
            nuova()
        })
        s.cliente = ponte((await aspetta((r) => r.porta !== undefined)).porta as number, chiamate)
    }, 60_000)
    afterAll(() => { processo?.kill() })

    it('NV-01 a whole tool round: call, result, answer; the key never travels with the turn', async () => {
        const domanda = { role: 'user', content: 'cerca' }
        const primo = await chiedi([domanda])
        expect(primo).toMatchObject({ text: 'Guardo.', finishReason: 'tool_calls', toolCalls: [{ id: 'abc123def', name: 'notes_find', arguments: '{"q":"x"}' }] })
        expect(primo.usage).toMatchObject({ prompt_tokens: 7, completion_tokens: 5 })
        expect(primo.usage).not.toHaveProperty('cost')
        const secondo = await chiedi([
            domanda,
            { role: 'assistant', content: primo.text, toolCalls: primo.toolCalls, providerBlocks: primo.providerBlocks },
            { role: 'tool', content: 'una nota', toolCallId: 'abc123def', toolName: 'notes_find' },
        ])
        expect(secondo.text).toBe('Visto: una nota')
        const viste = righe.flatMap((r) => r.richiesta ?? [])
        expect(viste).toHaveLength(2)
        expect(viste[0].corpo.model).toBe('mistral-prova')
        expect(viste.every((v) => v.autorizzazione === `Bearer ${CHIAVE}`)).toBe(true)
        expect(chiamate.filter((c) => c.corpo?.includes(CHIAVE)).every((c) => c.percorso === '/api/v1/providers/mistral/key')).toBe(true)
    })

    it('NV-02 Stop closes the request to the provider', async () => {
        const ferma = new AbortController()
        await expect(chiedi([{ role: 'user', content: 'aspetta' }], { signal: ferma.signal, onChunk: () => ferma.abort() })).rejects.toMatchObject({ name: 'AbortError' })
        expect(await aspetta((r) => r.chiusa === true)).toEqual({ chiusa: true })
    })

    it('NV-03 a provider without credit: its words, not a code', async () => {
        await expect(chiedi([{ role: 'user', content: 'senza credito' }])).rejects.toThrow('credit on your Mistral')
    })

    // D1: the shape of the state is the engine's own (AI SDK: `tool-call`, `toolCallId`); the other tests take it from the fixture checked here
    it.each(['zai-anthropic', 'minimax-anthropic'])('NV-04 %s: each round of tools takes back its own signed reasoning', async (id) => {
        const provider = id as TalosMobileProviderId
        const prima = righe.length
        const stati: unknown[] = []
        const esito = await runTalosAgentLoop([{ role: 'user', content: 'cerca' }], {
            complete: async (turni: unknown[]) => {
                const risposta = await chiedi(turni, {}, provider)
                stati.push((risposta.providerBlocks?.[0] as { replay?: { talos_provider_state?: unknown } } | undefined)?.replay?.talos_provider_state)
                return risposta
            },
            execute: async () => ({ content: 'una nota', ok: true }),
        } as never)
        expect(esito.text).toContain('Giro 2.')
        expect.soft(stati[0]).toEqual({ ...statoAnthropicDelNucleo, provider, model: `${id}-prova` })
        const partite = righe.slice(prima).flatMap((r) => r.richiesta ?? [])
        expect(partite).toHaveLength(3)
        const blocchi = partite[2]!.corpo.messages.flatMap((m) => (Array.isArray(m.content) ? m.content as Array<Record<string, unknown>> : []))
        expect(blocchi.filter((b) => b.type === 'thinking').map((b) => [b.thinking, b.signature])).toEqual([['Penso 0.', 'firma-0'], ['Penso 1.', 'firma-1']])
        expect(blocchi.filter((b) => b.type === 'tool_use').map((b) => b.id)).toEqual(['toolu_0', 'toolu_1'])
        expect(blocchi.filter((b) => b.type === 'tool_result').map((b) => b.tool_use_id)).toEqual(['toolu_0', 'toolu_1'])
    })
})
