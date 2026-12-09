import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// The shipped Code server imports the kernel with the phone path: `vitest.config.ts` maps it onto the copy inside the APK.
import { avviaSessione } from '../../../android/app/src/main/assets/talos-harness-ui/harness-ui/src/agent-service.mjs'
import { createSessionRegistry } from '../../../android/app/src/main/assets/talos-harness-ui/harness-ui/src/session-registry.mjs'
import { talosLavora } from '../../../android/app/src/main/assets/talos-harness-ui/kernel/talosHarness.mjs'

/**
 * Q1 of the phone 0.1.53 (Pad, 08/12/2026 23:45 and 23:47, photos foto-0152-uscita-2 12-17): in Code, two messages written while
 * a turn ran showed «Messaggio in coda… posizione 2» and then were never run nor shown. The path the Pad runs is the Code server
 * shipped in the APK (port 4174: `talos-harness-ui/harness-ui`), which hands `codaMessaggiFn` to the phone kernel
 * (`scripts/harness-talos/talosHarness.mjs`, copied into `talos-harness-ui/kernel/`): that kernel never read it. The queue filled
 * on the server and nobody drained it.
 * These tests run that path whole: the shipped registry, the shipped agent-service, the shipped kernel; only the model is fake.
 */

type Evento = Record<string, unknown> & { type: string }
type Corpo = { messages: Array<{ role: string, content?: unknown, tool_call_id?: string }> }

const cartelle: string[] = []
afterEach(() => { for (const c of cartelle.splice(0)) rmSync(c, { recursive: true, force: true }) })

function sse(delta: Record<string, unknown>): Response {
    return new Response(`data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\n\ndata: [DONE]\n\n`, { status: 200 })
}
/** Without `onDelta` the kernel asks without streaming: a plain JSON answer. */
function json(message: Record<string, unknown>): Response {
    return Response.json({ choices: [{ index: 0, message }], usage: { prompt_tokens: 1, completion_tokens: 1 } })
}
const leggi = { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'leggi', arguments: '{"percorso":"prova2.txt"}' } }] }

function banco(risposte: Array<(corpo: Corpo) => Promise<Response>>) {
    const cartella = mkdtempSync(join(tmpdir(), 'codice-coda-'))
    const cartellaStore = mkdtempSync(join(tmpdir(), 'codice-coda-store-'))
    cartelle.push(cartella, cartellaStore)
    writeFileSync(join(cartella, 'prova2.txt'), 'Riga 1\n')
    const corpi: Corpo[] = []
    const registro = createSessionRegistry({
        cartellaStore, chiave: 'chiave-finta-mai-usata-in-rete',
        preparaEsecuzioneLiberaFn: () => ({ cartella, task: { consegna: 'Esegui echo ok, poi leggi il file prova2.txt' }, comandoProva: null }),
        avviaSessioneFn: (argomenti: Record<string, unknown>) => avviaSessione({
            ...argomenti,
            creaFetchMultiProviderFn: () => async (_url: unknown, init: { body: string }) => {
                const corpo = JSON.parse(init.body) as Corpo
                corpi.push(corpo)
                const risposta = risposte[corpi.length - 1] ?? (async () => sse({ content: `ok ${corpi.length}` }))
                return risposta(corpo)
            },
            politicaRagionamentoFn: async () => null,
            leggiContestoWorkspaceFn: () => ({}),
        }),
    } as never)
    return { registro, corpi }
}

async function finoA(condizione: () => boolean, cosa: string) {
    const fino = Date.now() + 10_000
    while (Date.now() < fino) {
        if (condizione()) return
        await new Promise((ok) => setTimeout(ok, 10))
    }
    throw new Error(`never happened: ${cosa}`)
}

const eventiDi = (registro: { esporta: (id: string) => { eventi: Evento[] } | null }, id: string) => registro.esporta(id)?.eventi ?? []
const testiDellaPersona = (corpo: Corpo) => corpo.messages.filter((m) => m.role === 'user').map((m) => String(m.content))

describe('Code on the phone: messages queued during a turn run, in order (Q1, 0.1.53)', () => {
    it('CODA-GIRO-01 two messages queued while the model writes its last answer run after it, in the order written, and are shown', async () => {
        let sblocca: () => void = () => {}
        const barriera = new Promise<void>((ok) => { sblocca = ok })
        const { registro, corpi } = banco([
            async () => sse(leggi),
            async () => { await barriera; return sse({ content: 'Il file contiene Riga 1' }) },
        ])
        const { sessionId } = registro.avviaLibero({ cartellaId: 'workspace', consegna: 'Esegui echo ok, poi leggi il file prova2.txt', modello: 'x', mobile: true } as never) as { sessionId: string }
        await finoA(() => corpi.length === 2, 'the second model call')
        expect(registro.accodaMessaggio(sessionId, 'Ora esegui echo due')).toMatchObject({ ok: true, posizione: 1 })
        expect(registro.accodaMessaggio(sessionId, 'Ora esegui echo tre')).toMatchObject({ ok: true, posizione: 2 })
        sblocca()
        await finoA(() => eventiDi(registro, sessionId).some((e) => e.type === 'RunFinished' || e.type === 'RunError'), 'the end of the turn')

        const consegnati = eventiDi(registro, sessionId).filter((e) => e.type === 'QueuedMessageDelivered').map((e) => e.testo)
        expect(consegnati, 'the queued messages never reached the kernel: the turn ended with them still in the server queue').toEqual(['Ora esegui echo due', 'Ora esegui echo tre'])
        const ultimo = corpi.at(-1) as Corpo
        expect(testiDellaPersona(ultimo).slice(-2)).toEqual(['Ora esegui echo due', 'Ora esegui echo tre'])
        expect(eventiDi(registro, sessionId).at(-1)?.type).toBe('RunFinished')
    })

    it('CODA-GIRO-02 a message queued while a tool runs reaches the model with the tool result, not at the end of the work', async () => {
        let sblocca: () => void = () => {}
        const barriera = new Promise<void>((ok) => { sblocca = ok })
        const { registro, corpi } = banco([
            async () => { await barriera; return sse(leggi) },
            async () => sse({ content: 'fatto' }),
        ])
        const { sessionId } = registro.avviaLibero({ cartellaId: 'workspace', consegna: 'leggi prova2.txt', modello: 'x', mobile: true } as never) as { sessionId: string }
        await finoA(() => corpi.length === 1, 'the first model call')
        expect(registro.accodaMessaggio(sessionId, 'poi dimmi quante righe ha')).toMatchObject({ ok: true })
        sblocca()
        await finoA(() => eventiDi(registro, sessionId).some((e) => e.type === 'RunFinished' || e.type === 'RunError'), 'the end of the turn')

        const secondo = corpi[1] as Corpo
        const dopoLEsito = secondo.messages.slice(secondo.messages.findIndex((m) => m.role === 'tool'))
        expect(dopoLEsito.map((m) => m.role)).toEqual(['tool', 'user'])
        expect(String(dopoLEsito[1]?.content)).toBe('poi dimmi quante righe ha')
        expect(corpi).toHaveLength(2)
    })

    it('CODA-GIRO-04 AL CONTRARIO a Stop during the tools does not drain the queue: the message stays with the person', async () => {
        const cartella = mkdtempSync(join(tmpdir(), 'codice-coda-stop-'))
        cartelle.push(cartella)
        writeFileSync(join(cartella, 'prova2.txt'), 'Riga 1\n')
        const fermo = new AbortController()
        let chieste = 0
        let esiti = 0
        await talosLavora({
            cartella, task: { consegna: 'leggi prova2.txt' }, modello: 'x', chiave: 'y', segnaleStop: fermo.signal,
            codaMessaggiFn: () => { chieste += 1; return chieste === 1 ? 'non dovrebbe entrare' : null },
            onGiro: (e: { tipo: string }) => { if (e.tipo === 'tool-esito') esiti += 1 },
            fetchDiRete: async () => { fermo.abort(); return json({ role: 'assistant', content: null, tool_calls: leggi.tool_calls }) },
        } as never).catch(() => null)
        expect(esiti, 'premise: the tool ran, so the drain point after the tools was reached').toBe(1)
        expect(chieste).toBe(0)
    })

    it('CODA-GIRO-05 AL CONTRARIO a queue that throws, or gives an empty text, counts as empty: the turn ends as before', async () => {
        const cartella = mkdtempSync(join(tmpdir(), 'codice-coda-vuota-'))
        cartelle.push(cartella)
        for (const codaMessaggiFn of [() => { throw new Error('queue channel down') }, () => '   ', () => null]) {
            let chiamate = 0
            const esito = await talosLavora({
                cartella, task: { consegna: 'ciao' }, modello: 'x', chiave: 'y', codaMessaggiFn,
                fetchDiRete: async () => { chiamate += 1; return json({ role: 'assistant', content: 'fatto' }) },
            } as never) as { comeFinita: string }
            expect(chiamate).toBe(1)
            expect(esito.comeFinita).toBe('concluso')
        }
    })

    it('CODA-GIRO-03 AL CONTRARIO with an empty queue the turn is the same as before: no extra model call, nothing delivered', async () => {
        const { registro, corpi } = banco([async () => sse(leggi), async () => sse({ content: 'fatto' })])
        const { sessionId } = registro.avviaLibero({ cartellaId: 'workspace', consegna: 'leggi prova2.txt', modello: 'x', mobile: true } as never) as { sessionId: string }
        await finoA(() => eventiDi(registro, sessionId).some((e) => e.type === 'RunFinished' || e.type === 'RunError'), 'the end of the turn')
        expect(corpi).toHaveLength(2)
        expect(eventiDi(registro, sessionId).some((e) => e.type === 'QueuedMessageDelivered')).toBe(false)
    })
})
