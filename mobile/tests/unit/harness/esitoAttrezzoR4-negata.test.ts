import { describe, expect, it } from 'vitest'
import { esitoDellaChiamataR4 } from '@/lib/harness/r4/esitoAttrezzoR4'
import { parolaDellEsitoR4 } from '@/lib/harness/r4/paroleEsitoR4'
import { fallimentiDelGruppoR4 } from '@/lib/harness/r4/corpoAttrezzoR4'

/*
 * Pad, 18/12/2026 (photo A2 of the 0.2.9 APK): after Deny on the card the chat row read «1 command failed». The kernel sends the
 * person's no as `DECLINED. …` with a receipt `status: 'denied'` (talosHarness.mjs:12827), and the phone took the receipt for a
 * failure. The two results below were CAPTURED from the candidate kernel (`talosLavora`, fake network, approval answered no),
 * with the receipt attached as agent-service.mjs:1604 does, through `toolCallResult` of agui-events.mjs.
 */
const RICEVUTA = { schema_version: 1, percorso: null, toolCallId: 'call_no_1', consentito: false, via: 'livello-su-richiesta',
    motivo: 'the owner did not approve this action.', status: 'denied', trifecta: false, hashContenuto: null, evidence: null,
    postcondizione: 'nessuna', verified: null, error: null, signature: null, keyId: null }
const SHELL_NEGATA = { type: 'ToolCallResult', messageId: 'm1', toolCallId: 'call_no_1', role: 'tool', isError: false,
    content: 'DECLINED. The person said no to this. Do not ask again for it, by a card or a question, unless the person brings it up. Go on without it, or say in one line what you can do instead. The command was not run.',
    receipt: { ...RICEVUTA, azione: 'shell', comando: 'git status --short', risk: 'R2', action: 'execute', requiredActions: ['execute', 'outbound', 'write'] } }
const SCRIVI_NEGATA = { type: 'ToolCallResult', messageId: 'm1', toolCallId: 'call_no_1', role: 'tool', isError: false,
    content: 'DECLINED. The person said no to this. Do not ask again for it, by a card or a question, unless the person brings it up. Go on without it, or say in one line what you can do instead. Nothing was written.',
    receipt: { ...RICEVUTA, azione: 'scrivi', percorso: 'a.txt', comando: null, risk: 'R1', action: 'write', requiredActions: ['write'] } }

describe('the chat row after Deny on the card (Pad 18/12)', () => {
    it('ESN-01 shell and scrivi denied: not run, the row says «denied by you», the group says no «failed»', () => {
        for (const [nome, evento] of [['shell', SHELL_NEGATA], ['scrivi', SCRIVI_NEGATA]] as const) {
            const esito = esitoDellaChiamataR4(nome, evento)
            expect(esito).toBe('non-eseguita')
            const attrezzo = { name: nome, detail: null, esito, risultato: { contenuto: evento.content } }
            expect(parolaDellEsitoR4(attrezzo, 'Command', 'en')).toBe('Command: denied by you')
            expect(parolaDellEsitoR4(attrezzo, 'Comando', 'it')).toBe('Comando: negato da te')
            expect(fallimentiDelGruppoR4([esito], 'en')).toBeNull()
        }
    })

    it('ESN-02 THE OTHER WAY: a security REFUSED with a denied receipt is still a failure', () => {
        const rifiuto = { ...SHELL_NEGATA, content: 'REFUSED. "x" is inside a folder the person blocked. The command was not run.' }
        expect(esitoDellaChiamataR4('shell', rifiuto)).toBe('errore')
        expect(parolaDellEsitoR4({ name: 'shell', detail: null, esito: 'errore', risultato: { contenuto: rifiuto.content } }, 'Command', 'en')).toBe('1 command failed')
    })
})
