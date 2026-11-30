import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { runTalosAgentLoop, TALOS_NOTA_CHIAMATA_NEL_TESTO } from '@/lib/tools/agentLoop'
import type { ChatTurn, TalosToolCall } from '@/stores/chat'

/**
 * PAR-087, decisione 44 dell'owner: una chiamata scritta come testo da un modello di rete non si esegue mai. Si chiede una volta di rifarla,
 * come `NOTA_CHIAMATA_NEL_TESTO` del nucleo. ⛔ Ramo a parte: la conferma dell'owner arriva al mattino insieme a quella del PC.
 */
const domanda: ChatTurn[] = [{ role: 'user', content: 'Cosa ho in Libreria?' }]
const chiamata: TalosToolCall = { id: 'c1', name: 'library_list', arguments: '{}' }
const execute = () => vi.fn(async () => ({ content: 'fatto', ok: true }))

describe('una chiamata scritta come testo da un modello di rete', () => {
    it('CT-01 non parte: si chiede una volta di rifarla con una chiamata vera', async () => {
        const esegui = execute()
        const complete = vi.fn()
            .mockResolvedValueOnce({ text: 'Cerco.', chiamataNelTesto: true })
            .mockResolvedValueOnce({ text: 'Ecco la risposta.' })
        const esito = await runTalosAgentLoop(domanda, { complete, execute: esegui })
        expect(complete).toHaveBeenCalledTimes(2)
        expect(esegui).not.toHaveBeenCalled()
        expect((complete.mock.calls[1]![0] as ChatTurn[]).at(-1)).toEqual({ role: 'user', content: TALOS_NOTA_CHIAMATA_NEL_TESTO })
        expect(esito.text).toContain('Ecco la risposta.')
        expect(esito.azioneNonEseguita).toBeFalsy()
    })

    it('CT-02 una volta sola: alla seconda non si insiste e si avvisa', async () => {
        const complete = vi.fn().mockResolvedValue({ text: '', chiamataNelTesto: true })
        const esito = await runTalosAgentLoop(domanda, { complete, execute: execute() })
        expect(complete).toHaveBeenCalledTimes(2)
        expect(esito.azioneNonEseguita).toBe(true)
    })

    it('CT-03 senza testo non si manda un messaggio vuoto del modello', async () => {
        const complete = vi.fn()
            .mockResolvedValueOnce({ text: '', chiamataNelTesto: true })
            .mockResolvedValueOnce({ text: 'Fatto.' })
        await runTalosAgentLoop(domanda, { complete, execute: execute() })
        expect((complete.mock.calls[1]![0] as ChatTurn[]).map((t) => t.role)).toEqual(['user', 'user'])
    })

    it('CT-04 di fila: dopo una chiamata vera la ripresa torna disponibile', async () => {
        const esegui = execute()
        const complete = vi.fn()
            .mockResolvedValueOnce({ text: '', chiamataNelTesto: true })
            .mockResolvedValueOnce({ text: '', toolCalls: [chiamata] })
            .mockResolvedValueOnce({ text: '', chiamataNelTesto: true })
            .mockResolvedValueOnce({ text: 'Finito.' })
        const esito = await runTalosAgentLoop(domanda, { complete, execute: esegui })
        expect(complete).toHaveBeenCalledTimes(4)
        expect(esegui).toHaveBeenCalledTimes(1)
        expect(esito.azioneNonEseguita).toBeFalsy()
    })

    it('CT-06 il segnale attraversa il ponte costruito campo per campo', () => {
        const ponte = readFileSync(resolve(process.cwd(), 'src/lib/chat/chatCompletion.ts'), 'utf8')
        expect(ponte).toContain('chiamataNelTesto: result.chiamataNelTesto')
    })

    it('CT-05 verso contrario: una risposta normale non chiede niente', async () => {
        const complete = vi.fn().mockResolvedValueOnce({ text: 'Ciao.' })
        await runTalosAgentLoop(domanda, { complete, execute: execute() })
        expect(complete).toHaveBeenCalledTimes(1)
    })
})
