import { describe, expect, it } from 'vitest'
import { datiProcessoR4, eventoAttrezzoR4, processiDagliEventiR4, type VoceAttrezzoR4 } from '@/lib/harness/r4/processiR4'

/*
 * Pad, 18/12/2026 (photos A4/A5 of the 0.2.9 APK): in the Code «Processes» panel a shell command the person DENIED on the card
 * showed «Succeeded · exit 0». Since 03/11 (`comeNoDellaPersona`, talosHarness.mjs:770-779) the kernel rewrites the person's no
 * as `DECLINED. …` with `isError: false` and no `exitCode`; the phone only knew `REFUSED`, so the row fell to exit 0 = succeeded.
 * Both sequences below were CAPTURED from the candidate kernel (`talosLavora` with a fake network, `chiediApprovazioneFn` answering
 * no / yes) and passed through the real AG-UI constructors of `harness-ui/src/agui-events.mjs` (`toolCallStart`, `toolCallArgs`,
 * `approvalRequested`, `approvalResolved`, `toolCallResult`). Only `cwd` of the yes run is shortened (a temp folder of the machine).
 */
const NEGATA: Record<string, unknown>[] = [
    { type: 'RunStarted' },
    { type: 'ToolCallStart', toolCallId: 'call_no_1', toolCallName: 'shell' },
    { type: 'ToolCallArgs', toolCallId: 'call_no_1', delta: '{"command":"git status --short"}' },
    { type: 'ApprovalRequested', requestId: 'req_1', azione: { tipo: 'shell', toolCallId: 'call_no_1', comando: 'git status --short', shellDellaCarta: 'cmd' } },
    { type: 'ApprovalResolved', requestId: 'req_1', approvato: false },
    { type: 'ToolCallResult', messageId: 'm1', toolCallId: 'call_no_1', role: 'tool', isError: false,
        content: 'DECLINED. The person said no to this. Do not ask again for it, by a card or a question, unless the person brings it up. Go on without it, or say in one line what you can do instead. The command was not run.' },
]
const APPROVATA: Record<string, unknown>[] = [
    { type: 'RunStarted' },
    { type: 'ToolCallStart', toolCallId: 'call_no_1', toolCallName: 'shell' },
    { type: 'ToolCallArgs', toolCallId: 'call_no_1', delta: '{"command":"echo ciao"}' },
    { type: 'ApprovalRequested', requestId: 'req_1', azione: { tipo: 'shell', toolCallId: 'call_no_1', comando: 'echo ciao', shellDellaCarta: 'cmd' } },
    { type: 'ApprovalResolved', requestId: 'req_1', approvato: true },
    { type: 'ToolCallResult', messageId: 'm1', toolCallId: 'call_no_1', role: 'tool', isError: false, durataMs: 3966, comando: 'echo ciao',
        cwd: 'C:\\Temp\\cattura-no-LYsE3C', exitCode: 0,
        content: 'exit 0 [sandbox: wsl2 (Linux in WSL as root; no isolation: /mnt/c is the Windows disk with the rights of the Windows user running TALOS, and Linux permissions do not apply there)]\n<<<TALOS_DATA id=3038c9cc3394 from="shell">>>\nciao\n<<<END_TALOS_DATA id=3038c9cc3394>>>' },
]

function righe(flusso: Record<string, unknown>[], lingua: string) {
    const voci: VoceAttrezzoR4[] = []
    let giro = 0
    flusso.forEach((e, i) => {
        if (e.type === 'RunStarted') giro += 1
        const v = eventoAttrezzoR4(e, { ricevutoA: 1792065600000 + i * 250, giro })
        if (v) voci.push(v)
    })
    return processiDagliEventiR4(voci, { adesso: 1792065600000 + flusso.length * 250, giroCorrente: giro, giroVivo: false })
        .map((p) => ({ grezzo: p, riga: datiProcessoR4(p, lingua) }))
}

describe('Processes on r4: the person\'s no on the card (Pad 18/12)', () => {
    it('PRC-NO-01 a denied command is «Not run · denied by you», never «Succeeded · exit 0»', () => {
        for (const lingua of ['en', 'it']) {
            const [{ grezzo, riga }] = righe(NEGATA, lingua)
            expect(grezzo.stato).toBe('non-eseguito')
            expect(grezzo.rifiutato).toBe(true)
            expect(grezzo.uscita).toBeNull()
            expect(riga.misura).toBe(lingua === 'it' ? 'negato da te' : 'denied by you')
            expect(JSON.stringify(riga)).not.toMatch(/exit 0|uscita 0|Succeeded|Riuscito/u)
        }
    })

    it('PRC-NO-02 THE OTHER WAY: a command approved and run with exit 0 stays «Succeeded · exit 0»', () => {
        const [{ grezzo, riga }] = righe(APPROVATA, 'en')
        expect(grezzo.stato).toBe('riuscito')
        expect(grezzo.rifiutato).toBeUndefined()
        expect(grezzo.uscita).toBe(0)
        expect(riga.etichetta).toBe('Succeeded')
        expect(riga.misura).toMatch(/exit 0/u)
    })
})
