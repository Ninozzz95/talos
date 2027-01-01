import { describe, expect, it, vi } from 'vitest'
import type { TalosElementoSchermo } from '@/lib/agent/passoDelloSchermo'

/**
 * ⛔⛔ Riga 18: le protezioni sul PERCORSO VERO — il tool `device_screen_drive` → `corsaDelloSchermo` → il ciclo, con il ponte
 * finto e il modello finto, e nient'altro di finto. Un ciclo che sa fermarsi ma che nessuno monta con le protezioni vere non
 * ferma niente: è il difetto di `talosFraseDiFine`, scritta, provata e mai chiamata (vedi `laFraseCheNessunoDiceva.test.ts`).
 */

async function corsaMontata(elementi: TalosElementoSchermo[], risposta: string, obiettivo: string, si?: string) {
    vi.resetModules()
    if (si !== undefined) {
        // come il tool: la chiamata prende il volante e affida il sì con il suo id (cura del revisore, punto 3)
        const { talosPrendiIlVolante, talosAffidaIlSi } = await import('@/lib/agent/passoConsentito')
        talosPrendiIlVolante('prova')
        talosAffidaIlSi('prova', si)
    }
    const tocchi: unknown[] = []
    vi.doMock('@/lib/device/ponteSchermo', () => ({
        TalosSchermoBridge: { guarda: async () => ({ elementi, frenoArmato: true, manoSulloSchermo: false, millisecondi: 1, byteDiTocchi: 0 }) },
        talosArmaIlFreno: async () => ({ armato: true, motivo: 'pronto' }),
    }))
    vi.doMock('@/lib/agent/chiediAlPilota', () => ({ creaChiediDelPilota: () => async () => risposta }))
    vi.doMock('@/lib/device/manoDelloSchermo', () => ({
        creaManoDelloSchermo: () => async (azione: unknown) => { tocchi.push(azione); return { fatto: true } },
    }))
    const { talosCorsaDelloSchermo } = await import('@/lib/agent/corsaDelloSchermo')
    const corsa = await talosCorsaDelloSchermo({
        obiettivo,
        completa: (async () => '') as never,
        apriApp: async () => ({ done: true }),
        elencoApp: async () => '',
        parla: () => undefined,
    })
    return { corsa, tocchi }
}

describe('⛔ la corsa montata si ferma da sola', () => {
    it('PROT-VERO-01 «Paga ora»: il dito non si muove, anche se nessuno ha chiesto niente', async () => {
        const { corsa, tocchi } = await corsaMontata([{ indice: 0, tipo: 'tocca', etichetta: 'Paga ora' }],
            '{"azione":"tocca","indice":0,"perche":"pago"}', 'compra le cuffie')
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
        expect(tocchi).toEqual([])
    })

    it('PROT-VERO-02 password: non si scrive', async () => {
        const { corsa, tocchi } = await corsaMontata([{ indice: 0, tipo: 'campo', etichetta: 'Password', segreto: true }],
            '{"azione":"scrivi","indice":0,"testo":"hunter2","perche":"scrivo"}', 'entra nella posta')
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'credenziale' })
        expect(tocchi).toEqual([])
    })

    it('PROT-VERO-03 il sì dato sulla scheda arriva alla corsa e vale UNA volta: la corsa dopo si ferma di nuovo', async () => {
        const { talosPassoDaConsentire } = await import('@/lib/agent/protezioniDelTelefono')
        const si = talosPassoDaConsentire('pagamento', 'Paga ora')
        const prima = await corsaMontata([{ indice: 0, tipo: 'tocca', etichetta: 'Paga ora' }],
            '{"azione":"tocca","indice":0,"perche":"pago"}', 'paga la bolletta', si)
        expect(prima.tocchi).toHaveLength(1)
        expect(prima.corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
        const { talosPrendiIlSi } = await import('@/lib/agent/passoConsentito')
        expect(talosPrendiIlSi()).toBeUndefined()
    })
})

describe('⛔ il tool: il racconto al modello e la scheda che chiede ogni volta', () => {
    const grants = async () => {
        const { applyTalosToolAuthorizationGrant, TALOS_EMPTY_TOOL_AUTHORIZATIONS } = await import('@/lib/tools/toolAuthorizations')
        return applyTalosToolAuthorizationGrant(TALOS_EMPTY_TOOL_AUTHORIZATIONS, 'device_screen_drive', ['write', 'outbound'], 0,
            '2026-12-09T09:00:00.000Z')
    }
    const strumento = async (guida = vi.fn(async () => ({ fine: { motivo: 'fine' as const, esito: 'riuscito' as const }, storia: [], passi: 1, millisecondi: 1 }))) => {
        vi.resetModules()
        const { createTalosSchermoTools } = await import('@/lib/tools/schermoTools')
        return { tool: createTalosSchermoTools({ guida, occhioAperto: async () => true })[0]!, guida }
    }
    const deps = async () => ({
        permissions: { read: 'allow', write: 'ask', outbound: 'ask' } as const,
        authorizations: await grants(),
        isToolEnabled: () => true,
        requestConsent: async () => false as const,
    })

    it('PROT-VERO-04 con «Consenti sempre» la corsa normale parte, la corsa con un passo da consentire CHIEDE, senza «sempre»', async () => {
        const { tool } = await strumento()
        const { preflightTalosToolExecution } = await import('@/lib/tools/executor')
        const normale = await preflightTalosToolExecution(tool, { obiettivo: 'paga la bolletta' }, await deps() as never)
        expect(normale.status).toBe('ready')
        const conSi = await preflightTalosToolExecution(tool,
            { obiettivo: 'paga la bolletta', consenti_passo: 'Pagamento: «Paga ora»' }, await deps() as never)
        expect(conSi.status).toBe('authorization_required')
        expect((conSi as { request: { allowPersistent: boolean } }).request.allowPersistent).toBe(false)
    })

    it('PROT-VERO-04-bis un piano approvato non copre il passo delicato: la strada era già chiusa da R4, ora la chiude anche il motivo', async () => {
        const { tool } = await strumento()
        const { preflightTalosToolExecution } = await import('@/lib/tools/executor')
        const { talosBuildPlan, talosPlanReplacesConsent } = await import('@/lib/tools/plan')
        const { TALOS_EMPTY_CHAIN } = await import('@/lib/tools/security')
        const esito = await preflightTalosToolExecution(tool,
            { obiettivo: 'paga la bolletta', consenti_passo: 'Pagamento: «Paga ora»' }, await deps() as never)
        expect(esito).toMatchObject({ request: { reason: 'passo_delicato', passoDelicato: true, risk: 'R4' } })
        const passo = {
            id: 'a', tool: 'device_screen_drive', title: 'x', input: {}, digest: '', actions: ['write'], allowed: true, asks: true,
            critical: false,
            security: { risk: 'R1', reversibility: 'reversible', readsPrivateData: false, readsUntrustedContent: false, canTransmit: false },
        }
        const piano = { ...talosBuildPlan('p1', [passo] as never, TALOS_EMPTY_CHAIN, 'turn'), state: 'approved', matchArguments: false } as never
        const copre = (richiesta: object) => talosPlanReplacesConsent(piano,
            { tool: 'device_screen_drive', digest: '', ...richiesta }, TALOS_EMPTY_CHAIN)
        // Controprova: a rischio basso e senza motivo quel piano coprirebbe il passo. Ognuno dei due divieti basta da solo.
        expect(copre({ risk: 'R1' })).toBe(true)
        expect(copre({ risk: 'R4' })).toBe(false)
        expect(copre({ risk: 'R1', reason: 'passo_delicato' })).toBe(false)
    })

    it('PROT-VERO-05 il sì approvato arriva alla corsa, e dopo la corsa non resta in giro', async () => {
        let visto: string | undefined = 'non letto'
        const { tool } = await strumento(vi.fn(async () => {
            const { talosPrendiIlSi } = await import('@/lib/agent/passoConsentito')
            visto = talosPrendiIlSi()
            return { fine: { motivo: 'fine' as const, esito: 'riuscito' as const }, storia: [], passi: 1, millisecondi: 1 }
        }))
        await tool.run({ obiettivo: 'paga la bolletta', consenti_passo: 'Pagamento: «Paga ora»' } as never, { sessionId: null } as never)
        expect(visto).toBe('Pagamento: «Paga ora»')
        const { talosPrendiIlSi } = await import('@/lib/agent/passoConsentito')
        expect(talosPrendiIlSi()).toBeUndefined()
        // e una corsa SENZA il sì non eredita niente
        await tool.run({ obiettivo: 'paga la bolletta' } as never, { sessionId: null } as never)
        expect(visto).toBeUndefined()
    })

    it('PROT-VERO-07 una corsa che cade prima di leggere il sì non lo lascia alla corsa dopo', async () => {
        const { tool } = await strumento(vi.fn(async () => { throw new Error('ponte caduto') }))
        await expect(tool.run({ obiettivo: 'paga la bolletta', consenti_passo: 'Pagamento: «Paga ora»' } as never,
            { sessionId: null } as never)).rejects.toThrow('ponte caduto')
        const { talosPrendiIlSi } = await import('@/lib/agent/passoConsentito')
        expect(talosPrendiIlSi()).toBeUndefined()
    })

    it('PROT-VERO-08 la regola vale per ogni tool che la dichiara, anche senza «confirmation: always» e col permesso aperto', async () => {
        const { z } = await import('zod')
        const { defineTalosTool } = await import('@/lib/tools/registry')
        const { preflightTalosToolExecution } = await import('@/lib/tools/executor')
        const tool = defineTalosTool({
            name: 'prova_passo_delicato', title: 'Prova', description: 'prova', action: 'write',
            input: z.object({ delicato: z.boolean() }),
            confermaOgniVoltaSe: (input) => input.delicato,
            run: async () => ({ ok: true, content: 'ok' }),
        }) as never
        const aperto = { permissions: { read: 'allow', write: 'allow', outbound: 'allow' }, isToolEnabled: () => true,
            requestConsent: async () => false } as never
        expect((await preflightTalosToolExecution(tool, { delicato: false }, aperto)).status).toBe('ready')
        const chiede = await preflightTalosToolExecution(tool, { delicato: true }, aperto)
        expect(chiede.status).toBe('authorization_required')
        expect((chiede as { request: { allowPersistent: boolean } }).request.allowPersistent).toBe(false)
    })

    it('PROT-VERO-09 un tool che non sa dire se il passo è delicato (la regola lancia) CHIEDE, senza «sempre» e col permesso aperto', async () => {
        const { z } = await import('zod')
        const { defineTalosTool } = await import('@/lib/tools/registry')
        const { preflightTalosToolExecution } = await import('@/lib/tools/executor')
        const tool = defineTalosTool({
            name: 'prova_passo_incerto', title: 'Prova', description: 'prova', action: 'write',
            input: z.object({ x: z.string() }),
            confermaOgniVoltaSe: () => { throw new Error('regola rotta') },
            run: async () => ({ ok: true, content: 'ok' }),
        }) as never
        const aperto = { permissions: { read: 'allow', write: 'allow', outbound: 'allow' }, isToolEnabled: () => true,
            requestConsent: async () => false } as never
        const chiede = await preflightTalosToolExecution(tool, { x: 'a' }, aperto)
        expect(chiede.status).toBe('authorization_required')
        expect((chiede as { request: { allowPersistent: boolean } }).request.allowPersistent).toBe(false)
    })

    it('PROT-VERO-06 il racconto di un pagamento fermato dà al modello il testo esatto da far approvare; una password no', async () => {
        const { talosRacconto, talosFraseDiFine } = await import('@/lib/tools/schermoTools')
        const pagamento = talosRacconto({ fine: { motivo: 'protezione', protezione: 'pagamento', passo: 'Pagamento: «Paga ora»' }, storia: [], passi: 1, millisecondi: 1_000 })
        expect(pagamento).toMatch(/Do NOT retry/)
        expect(pagamento).toContain('consenti_passo')
        expect(pagamento).toContain('"Pagamento: «Paga ora»"')
        expect(pagamento).toContain(talosFraseDiFine({ motivo: 'protezione', protezione: 'pagamento' }))
        const segreto = talosRacconto({ fine: { motivo: 'protezione', protezione: 'credenziale' }, storia: [], passi: 1, millisecondi: 1_000 })
        expect(segreto).toMatch(/do that step themselves/)
        expect(segreto).not.toContain('consenti_passo')
    })
})
