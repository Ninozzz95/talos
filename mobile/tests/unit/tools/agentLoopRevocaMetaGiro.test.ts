import { describe, expect, it, vi } from 'vitest'
import { talosConGliEsiti } from '@/lib/chat/sequenzaDelTurno'
import { resumeTalosAgentLoop, runTalosAgentLoop, type TalosAgentLoopDeps } from '@/lib/tools/agentLoop'

/**
 * Il permesso c'era alla barriera e non c'è più quando la chiamata parte: l'esecutore risponde «in attesa» senza eseguire. Il ciclo
 * deve tornare a chiedere, mai dire al modello che una scheda c'è quando non c'è.
 */
const attesa = { ok: false, code: 'TALOS_TOOL_AWAITING_AUTHORIZATION', content: 'still waiting for the user\'s authorization' }
const chiamate = (quante: number) => Array.from({ length: quante }, (_, i) => ({
    id: `c${i + 1}`, name: 'time_now', arguments: JSON.stringify({ n: i + 1 }),
}))

/** Un permesso che si chiude dopo `buone` esecuzioni. `riapre`: alla barriera risulta di nuovo valido, e all'esecuzione no. */
function scena(quante: number, buone: number, opzioni: { riapre?: boolean; patch?: Partial<TalosAgentLoopDeps> } = {}) {
    const stato = { aperto: true, eseguite: [] as string[], tentate: [] as string[] }
    const complete = vi.fn()
        .mockResolvedValueOnce({ text: 'Guardo.', toolCalls: chiamate(quante) })
        .mockResolvedValue({ text: 'Fatto.', toolCalls: [] })
    const deps = {
        complete,
        preflight: vi.fn(async (call: { id: string; name: string }) => stato.aperto || opzioni.riapre
            ? { status: 'ready' as const }
            : { status: 'authorization_required' as const, request: { id: `r-${call.id}`, tool: call.name } }),
        execute: vi.fn(async (call: { id: string }) => {
            stato.tentate.push(call.id)
            if (!stato.aperto) return attesa
            stato.eseguite.push(call.id)
            if (stato.eseguite.length === buone) stato.aperto = false
            return { ok: true, content: `ora di ${call.id}` }
        }),
        maxParallel: 1,
        ...opzioni.patch,
    } as unknown as TalosAgentLoopDeps
    return { stato, complete, deps }
}
type Turno = { role: string; content: string; toolCallId?: string; toolCalls?: { id: string }[] }
const risposteDate = (turni: Turno[]) => turni.filter((t) => t.role === 'tool').map((t) => t.toolCallId)
const chiamateDette = (turni: Turno[]) => turni.flatMap((t) => t.toolCalls ?? []).map((c) => c.id)
const utente = [{ role: 'user' as const, content: 'x' }]

describe('revoca a metà giro', () => {
    it('i passi rimasti tornano una domanda, e dopo il sì ogni chiamata ha una risposta sola', async () => {
        const { stato, complete, deps } = scena(6, 4)
        const fermo = await runTalosAgentLoop(utente, deps)
        expect(fermo.suspension?.requests.map((r) => r.id)).toEqual(['r-c5', 'r-c6'])
        expect(complete, 'il modello non riceve niente finché la persona non risponde').toHaveBeenCalledTimes(1)
        expect(stato.eseguite).toEqual(['c1', 'c2', 'c3', 'c4'])

        stato.aperto = true
        const finito = await resumeTalosAgentLoop(fermo.suspension!.checkpoint, deps)
        expect(finito.suspension).toBeUndefined()
        expect(stato.eseguite).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
        const turni = complete.mock.calls[1]![0] as Turno[]
        expect(risposteDate(turni)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
        expect(chiamateDette(turni)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
        expect(JSON.stringify(turni)).not.toMatch(/still waiting|Already/)
        expect(finito.text.match(/Guardo\./g), 'il testo già visto non si ripete').toHaveLength(1)
    })

    it('se non ne è partita nessuna, non resta un turno vuoto e la domanda le comprende tutte', async () => {
        const { complete, deps, stato } = scena(2, 99)
        stato.aperto = false
        deps.preflight = vi.fn(deps.preflight!).mockResolvedValueOnce({ status: 'ready' }).mockResolvedValueOnce({ status: 'ready' }) as never
        const fermo = await runTalosAgentLoop(utente, deps)
        expect(fermo.suspension?.requests).toHaveLength(2)
        stato.aperto = true
        await resumeTalosAgentLoop(fermo.suspension!.checkpoint, deps)
        const turni = complete.mock.calls[1]![0] as Turno[]
        expect(turni.map((t) => t.role)).toEqual(['user', 'assistant', 'tool', 'tool'])
        expect(turni[1]!.content).toBe('Guardo.')
    })

    it('se il permesso va e viene si riprova una volta sola, e la chiamata non finisce fra le ripetizioni', async () => {
        const { stato, complete, deps } = scena(2, 1, { riapre: true })
        complete.mockReset()
            .mockResolvedValueOnce({ text: '', toolCalls: chiamate(2) })
            .mockResolvedValueOnce({ text: '', toolCalls: [{ ...chiamate(2)[1]!, id: 'di-nuovo' }] })
            .mockResolvedValue({ text: 'Fatto.', toolCalls: [] })
        await runTalosAgentLoop(utente, deps)
        expect(stato.eseguite, 'mai eseguita senza permesso').toEqual(['c1'])
        expect(stato.tentate).toEqual(['c1', 'c2', 'c2', 'di-nuovo', 'di-nuovo'])
        expect(JSON.stringify(complete.mock.calls.at(-1)![0])).not.toContain('Already attempted')
    })

    it('dopo Stop non si apre nessuna domanda', async () => {
        const { deps } = scena(2, 1, { patch: { fermato: () => true } })
        expect((await runTalosAgentLoop(utente, deps)).suspension).toBeUndefined()
    })

    /**
     * Lo Stop dopo il primo rifiuto. `quando` lo mette in un punto preciso della finestra; `poi` è ciò che la seconda lettura del
     * permesso risponderebbe. In ogni caso: nessuna scheda, niente che parte, e al modello un esito vero per la chiamata rimasta.
     */
    async function conLoStop(quando: 'persist' | 'preflight' | 'piano', poi: 'chiede' | 'pronto') {
        let fermato = false
        const { stato, complete, deps } = scena(2, 1)
        const barriera = deps.preflight!
        let letture = 0
        deps.preflight = vi.fn(async (call) => {
            letture += 1
            if (letture <= 2) return { status: 'ready' as const }
            if (quando === 'preflight') fermato = true
            if (poi === 'pronto') stato.aperto = true
            return await barriera(call)
        }) as never
        deps.onBeforeModelCheckpoint = vi.fn(async () => {
            if (quando === 'persist') { fermato = true; if (poi === 'pronto') stato.aperto = true }
        })
        let piani = 0
        deps.plan = async (calls) => {
            piani += 1
            if (piani === 2 && quando === 'piano') fermato = true
            return { admitted: calls.map((call) => call.id), cancelled: false }
        }
        deps.fermato = () => fermato
        const fine = await runTalosAgentLoop(utente, deps)
        const turni = complete.mock.calls[1]?.[0] as Turno[] | undefined
        return { fine, stato, letture: () => letture, esito: turni?.find((t) => t.toolCallId === 'c2')?.content }
    }

    it.each(['persist', 'preflight'] as const)('Stop durante %s, e il permesso manca ancora: nessuna scheda', async (quando) => {
        const { fine, stato, esito } = await conLoStop(quando, 'chiede')
        expect(fine.suspension).toBeUndefined()
        expect(stato.eseguite).toEqual(['c1'])
        expect(esito).toMatch(/^Not run: the user stopped/)
    })

    it.each(['persist', 'preflight', 'piano'] as const)('Stop durante %s, e la seconda lettura dà «pronto»: l’azione non parte', async (quando) => {
        const { fine, stato, esito } = await conLoStop(quando, 'pronto')
        expect(fine.suspension).toBeUndefined()
        expect(stato.tentate, 'c2 si tenta una volta sola, prima dello Stop').toEqual(['c1', 'c2'])
        expect(esito).toMatch(/^Not run: the user stopped/)
    })

    it('Stop prima della seconda lettura: il permesso non si rilegge nemmeno', async () => {
        expect((await conLoStop('persist', 'chiede')).letture()).toBe(2)
    })

    it('Stop mentre l’esecutore rifiuta: al modello si dice dello Stop, non di una scheda in attesa', async () => {
        const { complete, deps } = scena(2, 1, { patch: { fermato: () => fermato } })
        let fermato = false
        const esegui = deps.execute
        deps.execute = async (call) => { const esito = await esegui(call); fermato = !esito.ok; return esito }
        await runTalosAgentLoop(utente, deps)
        const testo = JSON.stringify(complete.mock.calls[1]![0])
        expect(testo).toContain('Not run: the user stopped')
        expect(testo).not.toContain('still waiting')
    })

    it.each([false, true])('due chiamate identiche: quella rimandata non è una ripetizione (con la scheda: %s)', async (scheda) => {
        const { stato, complete, deps } = scena(2, 1, { riapre: !scheda })
        const uguali = chiamate(2).map((call) => ({ ...call, arguments: '{}' }))
        complete.mockReset().mockResolvedValueOnce({ text: '', toolCalls: uguali }).mockResolvedValue({ text: 'Fatto.', toolCalls: [] })
        if (!scheda) deps.onBeforeModelCheckpoint = async () => { stato.aperto = true }
        const primo = await runTalosAgentLoop(utente, deps)
        expect(primo.suspension?.requests.map((r) => r.id)).toEqual(scheda ? ['r-c2'] : undefined)
        if (scheda) {
            stato.aperto = true
            await resumeTalosAgentLoop(JSON.parse(JSON.stringify(primo.suspension!.checkpoint)), deps)
        }
        expect(stato.eseguite).toEqual(['c1', 'c2'])
        expect(JSON.stringify(complete.mock.calls[1]![0])).not.toContain('Already')
    })

    it('dopo il rinvio, una ripetizione vera del modello resta una ripetizione', async () => {
        const { stato, complete, deps } = scena(2, 1, { riapre: true })
        complete.mockReset()
            .mockResolvedValueOnce({ text: '', toolCalls: chiamate(2) })
            .mockResolvedValueOnce({ text: '', toolCalls: [{ ...chiamate(2)[0]!, id: 'ancora' }] })
            .mockResolvedValue({ text: 'Fatto.', toolCalls: [] })
        deps.onBeforeModelCheckpoint = async () => { stato.aperto = true }
        await runTalosAgentLoop(utente, deps)
        expect(stato.eseguite).toEqual(['c1', 'c2'])
        expect(JSON.stringify(complete.mock.calls.at(-1)![0])).toContain('Already done')
    })

    it('la persona scrive durante il rinvio: il turno si chiude e la chiamata rimasta ha un esito', async () => {
        const onToolResults = vi.fn()
        const { complete, deps } = scena(2, 1, { patch: { onToolResults, chiudiAlPuntoSicuro: () => true } })
        const fine = await runTalosAgentLoop(utente, deps)
        expect(fine.chiusoPerIndirizzo).toBe(true)
        expect(fine.suspension).toBeUndefined()
        expect(complete).toHaveBeenCalledTimes(1)
        const rimasta = onToolResults.mock.calls[0]![0][1]
        expect(rimasta.content).toMatch(/^Not run: the user sent a new message/)
        expect(rimasta.rimandata, 'nel riepilogo resta la sua riga').toBeUndefined()
    })

    it('al secondo rifiuto di fila si dice che il permesso è cambiato di nuovo', async () => {
        const { complete, deps } = scena(2, 1, { riapre: true })
        await runTalosAgentLoop(utente, deps)
        const testo = JSON.stringify(complete.mock.calls[1]![0])
        expect(testo).toContain('Not run: the permission for this call changed again')
        expect(testo).not.toContain('still waiting')
    })

    it('nel riepilogo la chiamata rimandata non è un errore: si vede solo quando parte', async () => {
        const onToolResults = vi.fn()
        const { deps } = scena(2, 1, { patch: { onToolResults } })
        await runTalosAgentLoop(utente, deps)
        const [esiti] = onToolResults.mock.calls[0]!
        const confini = [{ attrezzi: [{ name: 'uno' }, { name: 'due' }] }] as unknown as Parameters<typeof talosConGliEsiti>[0]
        talosConGliEsiti(confini, 0, esiti)
        expect(confini[0]!.attrezzi).toEqual([expect.objectContaining({ name: 'uno', finita: true })])
        expect(JSON.stringify(confini)).not.toContain('errore')
    })
})
