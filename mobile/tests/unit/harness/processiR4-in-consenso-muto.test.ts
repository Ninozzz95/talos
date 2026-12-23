import { describe, expect, it } from 'vitest'
import { datiProcessoR4, eventoAttrezzoR4, processiDagliEventiR4, type VoceAttrezzoR4 } from '@/lib/harness/r4/processiR4'

/*
 * Pad, 19/12/2026 (prova dei porti): a command waiting on the permission card said «No output for 95 s» in Processes. Nothing runs
 * while the person decides: silence there is the person thinking, not a stuck command. The silence counter starts again at the yes
 * (`ApprovalResolved` resets `ricevutoA`, processiR4.ts), so the waiting row shows only «Awaiting approval», and after the yes a real
 * silence is still told. The event sequence is the one captured from the kernel in processiR4-no-della-persona.test.ts.
 */
const T0 = 1792065600000
const IN_ATTESA: Record<string, unknown>[] = [
    { type: 'RunStarted' },
    { type: 'ToolCallStart', toolCallId: 'call_1', toolCallName: 'shell' },
    { type: 'ToolCallArgs', toolCallId: 'call_1', delta: '{"command":"git status --short"}' },
    { type: 'ApprovalRequested', requestId: 'req_1', azione: { tipo: 'shell', toolCallId: 'call_1', comando: 'git status --short', shellDellaCarta: 'cmd' } },
]

function processi(flusso: Record<string, unknown>[], adesso: number, quando = (i: number) => T0 + i * 250) {
    const voci: VoceAttrezzoR4[] = []
    let giro = 0
    flusso.forEach((e, i) => {
        if (e.type === 'RunStarted') giro += 1
        const v = eventoAttrezzoR4(e, { ricevutoA: quando(i), giro })
        if (v) voci.push(v)
    })
    return processiDagliEventiR4(voci, { adesso, giroCorrente: giro, giroVivo: true })
}

describe('Processes on r4: a command waiting on the card is not «silent» (Pad 19/12)', () => {
    it('PRC-CONS-01 95 s on the card: still awaiting approval, no «No output» in either language', () => {
        const [p] = processi(IN_ATTESA, T0 + 95_000)
        expect(p.stato).toBe('in-consenso')
        // the raw row stays equal to the desktop's (processiR4.test.ts PRC-02 compares it): only what the row SAYS changes
        expect(p.fermoDaMs).toBeGreaterThanOrEqual(90_000)
        for (const lingua of ['en', 'it']) {
            const riga = datiProcessoR4(p, lingua)
            expect(riga.stato).toBe('in-consenso')
            expect(JSON.stringify(riga)).not.toMatch(/No output|Nessun output|95/u)
        }
    })

    it('PRC-CONS-02 the row itself never tells silence for a card wait, even if a counter came in from elsewhere', () => {
        const [p] = processi(IN_ATTESA, T0 + 1000)
        const riga = datiProcessoR4({ ...p, stato: 'in-consenso', fermoDaMs: 95_000 }, 'en')
        expect(JSON.stringify(riga)).not.toMatch(/No output|95 s/u)
    })

    it('PRC-CONS-03 guard: after the yes a real silence is told again, counted from the yes', () => {
        const dopo = [...IN_ATTESA, { type: 'ApprovalResolved', requestId: 'req_1', approvato: true }]
        // card shown at T0, yes at T0+60 s, now T0+60 s+95 s: 95 s of silence after the yes
        const quando = (i: number) => (i < 4 ? T0 + i * 250 : T0 + 60_000)
        const [p] = processi(dopo, T0 + 155_000, quando)
        expect(p.stato).toBe('in-attesa')
        expect(p.fermoDaMs).toBe(95_000)
        expect(JSON.stringify(datiProcessoR4(p, 'en'))).toMatch(/95/u)
        const fresco = processi(dopo, T0 + 61_000, quando)[0]
        expect(fresco.stato).toBe('in-corso')
        expect(JSON.stringify(datiProcessoR4(fresco, 'en'))).not.toMatch(/No output/u)
    })
})
