/**
 * A stand-in for the engine inside the app, for the chat: it speaks the contract of `harness-ui/src/turni-chat.mjs` and answers over
 * the same bridge as the native plugin (`r4Pezzo`, `r4Fine`, `r4Errore`). `nucleoVero.test.ts` runs the same adapter on the real one.
 */
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

export interface RichiestaVista { metodo: string, percorso: string, corpo?: string }
type Risposta = { stato: number, corpo: string }
/** What one connection to the events says; `caduta` closes it with a network failure, `aperta` leaves it open. */
export interface Collegamento { eventi?: Array<Record<string, unknown>>, caduta?: boolean, aperta?: boolean, stato?: number }

export const busta = (data: unknown): string => JSON.stringify({ data })
export const rifiuto = (code: string, message = code): string => JSON.stringify({ error: { code, message } })
export const sse = (eventi: Array<Record<string, unknown>>): string =>
    eventi.map((e) => `id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')

export function nucleoFinto({ collegamenti = [], risponde }: {
    collegamenti?: Collegamento[]
    /** Answers before the defaults; `undefined` leaves the default, a throw is a lost connection. */
    risponde?: (r: RichiestaVista) => Risposta | undefined
} = {}) {
    const richieste: RichiestaVista[] = []
    const flussi: string[] = []
    const chiusi: string[] = []
    const ascolti = new Map<string, Set<(d: Record<string, unknown>) => void>>()
    const di = (evento: string, d: Record<string, unknown>) => { for (const f of [...(ascolti.get(evento) ?? [])]) f(d) }
    const cliente = {
        async richiesta(o: { metodo: 'GET' | 'POST', percorso: string, corpo?: string }): Promise<Risposta> {
            const vista = { metodo: o.metodo, percorso: o.percorso, ...(o.corpo === undefined ? {} : { corpo: o.corpo }) }
            richieste.push(vista)
            const propria = risponde?.(vista)
            if (propria) return propria
            if (o.percorso === '/api/v1/providers') {
                return { stato: 200, corpo: busta({ items: ['zai', 'mistral', 'groq'].map((id) => ({ id, requiresKey: true, keyConfigured: false })) }) }
            }
            if (o.percorso === '/api/v1/chat-turns') {
                if (o.corpo === '{}') return { stato: 400, corpo: rifiuto('QUERY_INVALID') }
                return { stato: 202, corpo: busta({ turnId: (JSON.parse(o.corpo ?? '{}') as { turnId: string }).turnId }) }
            }
            if (o.percorso.endsWith('/models')) return { stato: 404, corpo: rifiuto('NOT_FOUND') }
            return { stato: 200, corpo: busta({}) }
        },
        async apriFlusso({ id, percorso }: { id: string, percorso: string }) {
            flussi.push(percorso)
            const questo = collegamenti[flussi.length - 1] ?? { caduta: true }
            queueMicrotask(() => {
                if (questo.stato) { di('r4Errore', { id, motivo: `HTTP ${questo.stato}` }); return }
                // the frames arrive cut in the middle, as a socket cuts them
                const testo = `:ok\n\n${sse(questo.eventi ?? [])}`
                for (let i = 0; i < testo.length; i += 37) di('r4Pezzo', { id, testo: testo.slice(i, i + 37) })
                if (questo.caduta) di('r4Errore', { id, motivo: 'SocketException' })
                else if (!questo.aperta) di('r4Fine', { id })
            })
        },
        async chiudiFlusso({ id }: { id: string }) { chiusi.push(id) },
        async addListener(evento: string, f: (d: Record<string, unknown>) => void) {
            if (!ascolti.has(evento)) ascolti.set(evento, new Set())
            ascolti.get(evento)!.add(f)
            return { remove: async () => { ascolti.get(evento)!.delete(f) } }
        },
    } as unknown as TalosR4ClientePonte
    const giri = () => richieste.filter((r) => r.percorso === '/api/v1/chat-turns' && r.corpo !== '{}')
    return {
        cliente, richieste, flussi, chiusi, giri,
        corpoDelGiro: (i = 0) => JSON.parse(giri()[i].corpo ?? '{}') as Record<string, unknown> & { messages: Array<Record<string, unknown>> },
        ascoltatori: () => [...ascolti.values()].reduce((n, s) => n + s.size, 0),
    }
}
