// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import { cartaApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'

/*
 * Pad, 19/12/2026 (prova dei porti): with the local model the card said `curl -H "Authorization: Bearer x" …` in clear. The kernel
 * of the phone line puts the RAW command in `ApprovalRequested.azione` (talosHarness.mjs, `comandoDiShell`); the PC's cure
 * (`domandaPerLaCarta`) lives in the 0.2.9 kernel only. Second defense on the phone: the card's target and code go through the
 * phone's command mask (`comandoPerLoSchermoR4`, the kernel's card form) WITHOUT the doubt line (`dubbio: false`: only the kernel
 * adds it). The model is untouched: it gets the real command from the kernel, the card only draws.
 */
const POLITICA = { permessi: 'On request', perAttrezzo: {} }
const SEGRETI: Array<[string, string]> = [
    ['curl -H "Authorization: Bearer sk-abcdefghijklmnopqrstuvwxyz0123" https://x', 'sk-abcdefghijklmnopqrstuvwxyz0123'],
    ['mysql -u root --password hunter2secret db', 'hunter2secret'],
    ['AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY aws s3 ls', 'wJalrXUtnFEMIK7MDENGbPxRfiCYEXAMPLEKEY'],
    ['cd x\ncurl -H "Authorization: Bearer sk-zyxwvutsrqponmlkjihgfedcba9876"', 'sk-zyxwvutsrqponmlkjihgfedcba9876'],
]

describe('the card never shows a secret of the command, even when the kernel sends it raw', () => {
    it('CCM-01 target and code of a shell and a test card are masked', () => {
        for (const [comando, segreto] of SEGRETI) {
            for (const tipo of ['shell', 'prova']) {
                const carta = cartaApprovazioneR4({ tipo, comando, toolCallId: 'c1' }, POLITICA, 'en')
                expect(carta.bersaglio, `${tipo} ${comando}`).not.toContain(segreto)
                expect(carta.codice, `${tipo} ${comando}`).not.toContain(segreto)
                expect(carta.codice, `${tipo} ${comando}`).toContain('[redacted]')
            }
        }
    })

    it('CCM-02 the Pad case: «Bearer x» is covered', () => {
        const carta = cartaApprovazioneR4({ tipo: 'shell', comando: 'curl -H "Authorization: Bearer x" https://example.invalid' }, POLITICA, 'en')
        expect(carta.codice).not.toMatch(/Bearer x\b/u)
        expect(carta.bersaglio).not.toMatch(/Bearer x\b/u)
    })

    it('CCM-03 an innocent, an already masked and a cut command stay byte for byte (no doubt line added on the phone)', () => {
        for (const comando of ['git status --short', 'curl -H "Authorization: Bearer [redacted]" https://x', 'echo "abc def', 'ls > out.txt && cat out.txt | wc -l']) {
            const carta = cartaApprovazioneR4({ tipo: 'shell', comando }, POLITICA, 'en')
            expect(carta.codice, comando).toBe(comando)
            expect(carta.bersaglio, comando).toBe(comando)
        }
    })

    it('CCM-04 a path stays the target when there is one; a page address with a token is masked', () => {
        expect(cartaApprovazioneR4({ tipo: 'scrivi', percorso: 'src/a.ts', comando: 'x' }, POLITICA, 'en').bersaglio).toBe('src/a.ts')
        const pagina = cartaApprovazioneR4({ tipo: 'naviga', url: 'https://api.example.com/v1?token=abcd1234efgh5678ijkl' }, POLITICA, 'en')
        expect(pagina.codice).not.toContain('abcd1234efgh5678ijkl')
        expect(cartaApprovazioneR4({ tipo: 'naviga', url: 'https://example.com/a' }, POLITICA, 'en').codice).toBe('https://example.com/a')
    })

    it('CCM-05 the drawn card (every part of it) never contains the secret', () => {
        for (const [comando, segreto] of SEGRETI) {
            const w = mount(TalosCodiceR4Approvazione, {
                props: { voce: { requestId: 'q1', azione: { tipo: 'shell', comando, toolCallId: 'c1' }, esito: null } as never },
                global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { politica: () => POLITICA, leggiPolitica: async () => {}, rispondi: vi.fn(async () => ({ ok: true, sempreNonSalvato: false })) } } },
            })
            expect(w.html(), comando).not.toContain(segreto)
            expect(w.text(), comando).toContain('[redacted]')
            w.unmount()
        }
    })
})
