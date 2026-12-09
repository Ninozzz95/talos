import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'
import { applicaEventoR4, conversazioneDaEventi, creaConversazioneR4 } from '@/lib/harness/r4/eventiR4'
import { TALOS_METADATA_SEQUENZA } from '@/lib/chat/sequenzaDelTurno'
import type { TalosR4ClientePonte } from '@/lib/harness/r4/clienteR4'

/**
 * ⛔ Pad 0.1.52 (foto-0152-r4 15-21; the defect is old, already in 0.1.51): Code › new session › `sleep 20` › the app force-stopped
 * after 6 s › reopened. The r4 server of the device starts again and restores the session as interrupted
 * (`harness-ui/src/session-registry.mjs`, `ripristina`: `interrotta: !conclusa`); the list reads «Interrupted». In the middle the
 * session stayed «Writing» with the `sleep 20` step running and Stop lit for over 4.5 minutes, and a new message went to the queue,
 * which the server refuses for an interrupted session («This session was interrupted by a server restart … Start a new session»).
 *
 * What the 0.2.6 core sends on reopening (read in its code): the replay of the stored events, where the interrupted turn has its
 * `RunStarted` and no end (`iscrizione-sessione.mjs:41-55`), then `talos.fine-rigiocata`, `talos.coda`, `talos.obiettivo`; every
 * 15 s a `:battito` comment on the local stream (`http-app.mjs:11191`), never a `talos.battito` event; and in `GET /api/v1/sessions`
 * the row `{ conclusa: false, interrotta: true, daRiprendere: 'interrotta' }` (`session-registry.mjs:4740-4754`, `:4903`).
 * The turn: the real stored events of an interrupted turn (`giro-interrotto-b377932e7.sse`, lines 1-82: `shell` «sleep 60; npm test»
 * started, then the restart).
 */
const FIXTURE = resolve(__dirname, '..', '..', 'fixtures', 'r4', 'giro-interrotto-b377932e7.sse')
const righe = readFileSync(FIXTURE, 'utf8').split('\n')
const giroInterrotto = `${righe.slice(0, righe.findIndex((r, i) => i > 0 && r.includes('"type":"RunStarted"'))).join('\n').trimEnd()}\n\n`
const runIdInterrotto = 'edab49a0-a031-4e5f-8845-b7f96d75df35'

const sse = (evento: Record<string, unknown>) => `data: ${JSON.stringify(evento)}\n\n`
/** The tail the core adds after every replay (`iscriviConRigiocata`). */
const codaDelNucleo = sse({ type: 'CUSTOM', name: 'talos.fine-rigiocata', value: null })
    + sse({ type: 'CUSTOM', name: 'talos.coda', value: { voci: [], inPausa: false } })
    + sse({ type: 'CUSTOM', name: 'talos.obiettivo', value: { obiettivo: null } })
const battitoLocale = ':battito\n\n'
const RIGA_INTERROTTA = { conclusa: false, interrotta: true, daRiprendere: 'interrotta' }

type Ascoltatore = (dati: Record<string, unknown>) => void
function clienteFinto(riga: () => Record<string, unknown> | Promise<Record<string, unknown>>) {
    const ascoltatori: Record<string, Ascoltatore[]> = {}
    const flussi: { id: string; percorso: string }[] = []
    const richieste: { metodo: string; percorso: string; corpo?: string }[] = []
    const ponte: TalosR4ClientePonte = {
        richiesta: async (r) => {
            richieste.push({ metodo: r.metodo, percorso: r.percorso, ...(r.corpo ? { corpo: r.corpo } : {}) })
            if (r.metodo === 'GET' && r.percorso === '/api/v1/sessions') {
                const campi = await riga()
                return { stato: 200, corpo: JSON.stringify({ ok: true, data: { items: [{ sessionId: 's1', nome: 'Run sleep 20', ...campi }] } }) }
            }
            if (r.percorso.endsWith('/queue')) {
                return { stato: 409, corpo: JSON.stringify({ ok: false, error: { code: 'SESSION_NOT_READY', reason: 'interrupted-by-restart-queue', message: 'This session was interrupted by a server restart: a queued message here would never be delivered. Start a new session.' } }) }
            }
            return { stato: 200, corpo: '{"ok":true,"data":{}}' }
        },
        apriFlusso: async (f) => { flussi.push(f) },
        chiudiFlusso: async () => undefined,
        addListener: async (evento, ascoltatore) => {
            ;(ascoltatori[evento] ??= []).push(ascoltatore)
            return { remove: async () => { ascoltatori[evento] = (ascoltatori[evento] ?? []).filter((a) => a !== ascoltatore) } }
        },
    }
    const pezzo = (testo: string) => { for (const a of [...(ascoltatori['r4Pezzo'] ?? [])]) a({ id: flussi.at(-1)!.id, testo }) }
    return { ponte, pezzo, flussi, richieste }
}

let scope = effectScope()
beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] }) })
afterEach(() => { scope.stop(); scope = effectScope(); vi.useRealTimers() })
const monta = (cliente: TalosR4ClientePonte) => scope.run(() => useConversazioneR4({ cliente, cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 0 }))!
const aspetta = async () => {
    for (let i = 0; i < 6; i++) {
        await new Promise((fatto) => setTimeout(fatto, 0))
        await nextTick()
    }
}

type Attrezzo = { name?: string; esito?: string; argomenti?: string }
const righeDi = (m: { metadata: Record<string, unknown> }): Attrezzo[] =>
    ((m.metadata[TALOS_METADATA_SEQUENZA] ?? []) as { attrezzi?: Attrezzo[] }[]).flatMap((s) => s.attrezzi ?? [])

/** The app reopened: the stream replays the interrupted session, as the core sends it. */
async function riaperta(riga: () => Record<string, unknown> | Promise<Record<string, unknown>> = () => RIGA_INTERROTTA) {
    const c = clienteFinto(riga)
    const conv = monta(c.ponte)
    await conv.apri()
    c.pezzo(giroInterrotto + codaDelNucleo)
    await aspetta()
    return { c, conv }
}

describe('Pad 0.1.52: a Code session interrupted by a restart of its server, reopened', () => {
    it('RIAV-01 ⛔ the session reads stopped at once: no «Writing», no Stop, the `shell` step interrupted', async () => {
        const { conv } = await riaperta()
        expect(conv.sorgente.sending.value).toBe(false)
        expect(conv.inCorso.value).toBeNull()
        expect(conv.interrottaDaUnRiavvio.value).toBe(true)
        const risposta = conv.messaggi.value.find((m) => m.role === 'assistant' && m.run_id === runIdInterrotto)!
        const shell = righeDi(risposta).find((r) => r.name === 'shell')!
        expect(shell.esito).toBe('interrotta')
        expect(shell.argomenti).toMatch(/sleep 60/u)
        // the turn index of the ▤ panel does not keep it running either
        expect(conv.pannello.value.giri.some((g) => g.inCorso)).toBe(false)
    })

    it('RIAV-02 ⛔ 4.5 minutes of `:battito` on the local stream change nothing: it stays stopped (before: «Writing» throughout)', async () => {
        const { c, conv } = await riaperta()
        for (let fatti = 0; fatti < 270_000; fatti += 15_000) {
            vi.advanceTimersByTime(15_000)
            c.pezzo(battitoLocale)
            await aspetta()
            expect(conv.sorgente.sending.value).toBe(false)
        }
        expect(conv.errore.value).toBeNull()
    })

    it('RIAV-03 ⛔ the next message goes to `resume`, which the server accepts for an interrupted session, never to the queue', async () => {
        const { c, conv } = await riaperta()
        expect(await conv.invia('Continue from where you stopped')).toBe(true)
        const posti = c.richieste.filter((r) => r.metodo === 'POST').map((r) => r.percorso)
        expect(posti).toEqual(['/api/v1/sessions/s1/resume'])
        expect(JSON.parse(c.richieste.find((r) => r.percorso.endsWith('/resume'))!.corpo!)).toMatchObject({ messaggio: 'Continue from where you stopped' })
        expect(conv.errore.value).toBeNull()
        // the turn of the resume starts: the session is no longer the interrupted one
        c.pezzo(sse({ type: 'RunStarted', runId: 'nuovo', input: { consegna: 'Continue from where you stopped', seguito: true }, _sequenza: 1200 }))
        await aspetta()
        expect(conv.interrottaDaUnRiavvio.value).toBe(false)
        expect(conv.sorgente.sending.value).toBe(true)
    })

    it('RIAV-04 AL CONTRARIO a session the server says alive (a long command on a running server): the turn stays open', async () => {
        const { conv } = await riaperta(() => ({ conclusa: false, interrotta: false }))
        expect(conv.sorgente.sending.value).toBe(true)
        expect(conv.inCorso.value).not.toBeNull()
        expect(conv.interrottaDaUnRiavvio.value).toBe(false)
    })

    it('RIAV-05 AL CONTRARIO a turn that starts LIVE after the replay is never closed by the row, even one that says interrupted', async () => {
        const c = clienteFinto(() => RIGA_INTERROTTA)
        const conv = monta(c.ponte)
        await conv.apri()
        c.pezzo(codaDelNucleo + sse({ type: 'RunStarted', runId: 'vivo', input: { consegna: 'Ciao' }, _sequenza: 5 }))
        await aspetta()
        expect(conv.sorgente.sending.value).toBe(true)
        expect(conv.inCorso.value).not.toBeNull()
        expect(conv.interrottaDaUnRiavvio.value).toBe(false)
    })

    it('RIAV-06 AL CONTRARIO the row answers after a newer turn has started (a resume from another device): the newer turn stays open', async () => {
        let rispondi: (riga: Record<string, unknown>) => void = () => {}
        let letture = 0
        const { c, conv } = await riaperta(() => (++letture === 1 ? { conclusa: false, interrotta: false } : new Promise((ok) => { rispondi = ok })))
        // the title read answered first; the check after the replay is still waiting
        expect(conv.sorgente.sending.value).toBe(true)
        c.pezzo(sse({ type: 'RunStarted', runId: 'altrove', input: { consegna: 'Da un altro dispositivo', seguito: true }, _sequenza: 1200 }))
        await aspetta()
        rispondi(RIGA_INTERROTTA)
        await aspetta()
        expect(conv.inCorso.value).not.toBeNull()
        expect(conv.sorgente.sending.value).toBe(true)
    })
})

/**
 * Pad 0.1.53: after a force-stop the message queued while the turn ran comes back paused (`session-registry.mjs`, a restored queue
 * is `codaInPausa`), and the strip said «Paused by Stop» though nobody pressed Stop. The pause of the restart is told apart.
 */
describe('Pad 0.1.53: the queue paused by the restart, not by Stop', () => {
    const codaInPausa = sse({ type: 'CUSTOM', name: 'talos.coda', value: { voci: [{ id: 'q1', testo: 'Then run the tests' }], inPausa: true } })

    it('PAUSA-01 ⛔ reopened after a force-stop: the paused queue is the pause of the closed app', async () => {
        const { c, conv } = await riaperta()
        expect(conv.codaPausaPerChiusura.value).toBe(false) // interrupted, but nothing queued: no pause to explain
        c.pezzo(codaInPausa)
        await aspetta()
        expect(conv.coda.value.inPausa).toBe(true)
        expect(conv.codaPausaPerChiusura.value).toBe(true)
        // the person resumes: from here a pause is again the one of Stop
        c.pezzo(sse({ type: 'RunStarted', runId: 'nuovo', input: { consegna: 'Go on', seguito: true }, _sequenza: 1200 }))
        await aspetta()
        expect(conv.codaPausaPerChiusura.value).toBe(false)
    })

    it('PAUSA-02 AL CONTRARIO a session the server says alive: a paused queue there was paused by Stop', async () => {
        const { c, conv } = await riaperta(() => ({ conclusa: false, interrotta: false }))
        c.pezzo(codaInPausa)
        await aspetta()
        expect(conv.coda.value.inPausa).toBe(true)
        expect(conv.codaPausaPerChiusura.value).toBe(false)
    })
})

/**
 * Side note of the same Pad test: a message the person queued while a turn ran was taken by the turn but never appeared as her
 * bubble. The core delivers it inside the turn (`QueuedMessageDelivered` without `origine`, `session-registry.mjs` `codaMessaggiFn`);
 * the PC draws it as her follow-up (`legacy/app.js:26748-26761`, `appendUserFollowUp`), what the turn had said stays above it.
 */
describe('Pad 0.1.52: a queued message of the person, delivered inside the turn', () => {
    const eventi = [
        { type: 'RunStarted', runId: 'g', input: { consegna: 'Leggi il file' } },
        { type: 'TextMessageStart', messageId: 'm1', role: 'assistant' },
        { type: 'TextMessageContent', messageId: 'm1', delta: 'Il file dice Riga 1.' },
        { type: 'QueuedMessageDelivered', testo: 'Ora esegui echo due', codaId: 'q1', _sequenza: 9 },
        { type: 'TextMessageStart', messageId: 'm2', role: 'assistant' },
        { type: 'TextMessageContent', messageId: 'm2', delta: 'Fatto: due.' },
        { type: 'RunFinished', runId: 'g', result: { detto: 'Fatto: due.' } },
    ]

    it('CODA-01 ⛔ her bubble is in the conversation, between the answer it followed and the answer to it', () => {
        const c = conversazioneDaEventi(eventi)
        expect(c.messaggi.map((m) => [m.role, m.content])).toEqual([
            ['user', 'Leggi il file'], ['assistant', 'Il file dice Riga 1.'], ['user', 'Ora esegui echo due'], ['assistant', 'Fatto: due.'],
        ])
    })

    it('CODA-02 the bubble shows what she wrote (`bolla`), not the text for the model', () => {
        const c = conversazioneDaEventi([eventi[0]!, { type: 'QueuedMessageDelivered', testo: 'Ora esegui echo due\n\n[allegato: nota.md]', codaId: 'q1', bolla: { testo: 'Ora esegui echo due' } }])
        expect(c.messaggi.filter((m) => m.role === 'user').map((m) => m.content)).toEqual(['Leggi il file', 'Ora esegui echo due'])
    })

    it('CODA-03 AL CONTRARIO a delivery that is not the person (a workflow, the background) is no bubble of hers', () => {
        for (const origine of ['workflow', 'sfondo', 'dialogo']) {
            const c = applicaEventoR4(applicaEventoR4(creaConversazioneR4(), eventi[0]!), { type: 'QueuedMessageDelivered', testo: 'Esito', origine })
            expect(c.messaggi.filter((m) => m.role === 'user')).toHaveLength(1)
        }
    })

    it('CODA-04 the same delivery applied twice (a replay over the live stream) is one bubble', () => {
        let c = creaConversazioneR4()
        for (const e of [...eventi.slice(0, 4), eventi[3]!]) c = applicaEventoR4(c, e)
        expect(c.messaggi.filter((m) => m.role === 'user')).toHaveLength(2)
    })
})
