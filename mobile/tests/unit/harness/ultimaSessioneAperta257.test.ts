import { describe, expect, it, vi } from 'vitest'
import { apriCodiceSulTabletR4, riapriCodiceSulTelefono } from '@/lib/harness/r4/sceltaCodiceR4'
import { dimenticaSessioneAperta, leggiSessioneAperta, ricordaSessioneAperta, type DepositoSessioneAperta } from '@/lib/harness/r4/ultimaSessioneAperta'

/*
 * ⛔ Riga 22 del registro (241, COD-257; reperto R9 del Tester, Pad vc374, 05/11/2026, 3 volte su 3): riaprendo l'app il Codice apriva
 * una sessione vecchia, non l'ultima APERTA. Sulla linea 0152 (`sceltaCodiceR4.ts:43-51`) il tablet aspetta l'elenco di r4 e apre la
 * più RECENTE, e ignora il PC chiesto (`?dove=<pc>`); il telefono non riapre niente. Decisione 241 dell'owner (05/11): si apre SUBITO
 * l'ultima sessione nota, si controlla in sottofondo, e se non c'è più ci si sposta da soli. Come il PC (decisione 42,
 * `workspace-preferences.ts:49-66`), Claude Code `--continue`, Codex `resume --last` (`codex-rs/tui/src/lib.rs:1766`) e Hermes
 * (`apps/desktop/src/store/session.ts:154`). Recupero di 862f82448 + 5c7e261aa, adattato al codice di oggi.
 */
type Rotta = { name: string; query?: Record<string, string>; params?: Record<string, string> }

function routerVivo(iniziale: Rotta = { name: 'harness', query: {} }) {
    let attuale: Rotta = iniziale
    const vai = (d: { name: string; params?: Record<string, string>; query?: Record<string, string> }) => {
        attuale = { name: d.name, params: d.params ?? {}, query: d.query ?? {} }
    }
    const replace = vi.fn(async (d: Parameters<typeof vai>[0]) => { vai(d) })
    const push = vi.fn(async (d: Parameters<typeof vai>[0]) => { vai(d) })
    return { r: { replace, push }, rottaAttuale: () => attuale, sposta: (nuova: Rotta) => { attuale = nuova } }
}

const LOCALI = async () => [{ id: 'risposta-piu-recente' }, { id: 'aperta-per-ultima' }, { id: 'vecchia-0311' }]
/** Un elenco che non arriva mai: «senza aspettare l'elenco». Chi lo aspettasse non aprirebbe mai: il tetto largo (4 s) dimostra lo stesso. */
const MAI = () => new Promise<{ id: string }[]>(() => undefined)
const pausa = () => new Promise((fatto) => { setTimeout(fatto, 20) })

function tablet(v: ReturnType<typeof routerVivo>, opzioni: Partial<Parameters<typeof apriCodiceSulTabletR4>[0]>) {
    return apriCodiceSulTabletR4({
        rottaAttuale: v.rottaAttuale, router: v.r, disponibile: async () => true, sessioniVecchie: async () => [], sessioniR4: LOCALI, ...opzioni,
    })
}

function depositoInMemoria(iniziale: string | null = null): DepositoSessioneAperta & { valore: string | null } {
    const d = { valore: iniziale, leggi: async () => d.valore, scrivi: async (v: string) => { d.valore = v }, togli: async () => { d.valore = null } }
    return d
}

describe('riga 22 · tablet: alla riapertura l\'ultima sessione APERTA, subito, sul suo posto', () => {
    it('UA-01 l\'ultima aperta sul telefono si apre SUBITO, senza aspettare l\'elenco di r4', async () => {
        const v = routerVivo()
        void tablet(v, { sessioniR4: MAI, ultimaAperta: async () => ({ id: 'aperta-per-ultima', dove: 'qui' }) })
        await vi.waitFor(() => expect(v.r.replace).toHaveBeenCalledWith({ name: 'codice-r4', params: { id: 'aperta-per-ultima' } }), { timeout: 4_000 })
    })

    it('UA-02 l\'ultima aperta non è quella con l\'ultima risposta: si apre lei, e c\'è ancora: nessun altro salto', async () => {
        const v = routerVivo()
        const sparita = vi.fn()
        await tablet(v, { ultimaAperta: async () => ({ id: 'aperta-per-ultima', dove: 'qui' }), suSessioneSparita: sparita })
        await pausa()
        expect(v.r.replace).toHaveBeenCalledTimes(1)
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'codice-r4', params: { id: 'aperta-per-ultima' } })
        expect(sparita).not.toHaveBeenCalled()
    })

    it('UA-03 l\'ultima aperta del telefono non c\'è più: in sottofondo si passa alla più recente (o alla nuova), con la riga breve', async () => {
        const v = routerVivo()
        const sparita = vi.fn()
        await tablet(v, { ultimaAperta: async () => ({ id: 'cancellata', dove: 'qui' }), suSessioneSparita: sparita })
        expect(v.r.replace).toHaveBeenNthCalledWith(1, { name: 'codice-r4', params: { id: 'cancellata' } })
        await vi.waitFor(() => expect(sparita).toHaveBeenCalledWith('ultima'))
        expect(v.r.replace).toHaveBeenLastCalledWith({ name: 'codice-r4', params: { id: 'risposta-piu-recente' } })
        const vuota = routerVivo()
        const sparitaVuota = vi.fn()
        await tablet(vuota, { sessioniR4: async () => [], ultimaAperta: async () => ({ id: 'cancellata', dove: 'qui' }), suSessioneSparita: sparitaVuota })
        await vi.waitFor(() => expect(sparitaVuota).toHaveBeenCalledWith('nuova'))
        expect(vuota.r.replace).toHaveBeenLastCalledWith({ name: 'codice-r4' })
    })

    it('UA-04 r4 non dice niente (non pronto, guasto): si resta sulla sessione ricordata, nessuna riga', async () => {
        const v = routerVivo()
        const sparita = vi.fn()
        await tablet(v, { sessioniR4: async () => { throw new Error('R4_NOT_READY') }, ultimaAperta: async () => ({ id: 'aperta-per-ultima', dove: 'qui' }), suSessioneSparita: sparita })
        await pausa()
        expect(v.r.replace).toHaveBeenCalledTimes(1)
        expect(sparita).not.toHaveBeenCalled()
    })

    it('UA-05 da Computer (?dove=<pc>): una sessione di QUEL PC, mai una del telefono', async () => {
        const v = routerVivo({ name: 'harness', query: { dove: 'pc-1' } })
        const sessioniR4 = vi.fn(LOCALI)
        await tablet(v, {
            sessioniR4, ultimaAperta: async () => ({ id: 'aperta-per-ultima', dove: 'qui' }),
            sessioniDelPc: async (pcId: string) => (pcId === 'pc-1' ? [{ id: 'pc1-recente' }, { id: 'pc1-vecchia' }] : null),
        })
        expect(v.r.replace).toHaveBeenCalledTimes(1)
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId: 'pc-1', id: 'pc1-recente' } })
        expect(sessioniR4).not.toHaveBeenCalled()
    })

    it('UA-06 da Computer, l\'ultima aperta era di quel PC: si riapre lei, senza aspettare il PC', async () => {
        const v = routerVivo({ name: 'harness', query: { dove: 'pc-1' } })
        void tablet(v, { ultimaAperta: async () => ({ id: 'pc1-aperta', dove: 'pc-1' }), sessioniDelPc: MAI })
        await vi.waitFor(() => expect(v.r.replace).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId: 'pc-1', id: 'pc1-aperta' } }), { timeout: 4_000 })
    })

    it('UA-07 da Computer, il PC non si legge o non ha sessioni: la sessione nuova su quel PC, e lì si resta', async () => {
        for (const sessioniDelPc of [async () => null, async () => [], async () => { throw new Error('spento') }]) {
            const v = routerVivo({ name: 'harness', query: { dove: 'pc-1' } })
            await tablet(v, { ultimaAperta: async () => ({ id: 'pc2-aperta', dove: 'pc-2' }), sessioniDelPc })
            await pausa()
            expect(v.r.replace).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId: 'pc-1' } })
            expect(v.r.replace).toHaveBeenCalledTimes(1)
        }
    })

    it('UA-08 riaprendo l\'app, l\'ultima aperta era di un PC: si riapre lei, sul suo PC, subito', async () => {
        const v = routerVivo()
        void tablet(v, { sessioniR4: MAI, ultimaAperta: async () => ({ id: 'pc2-aperta', dove: 'pc-2' }), sessioniDelPc: MAI })
        await vi.waitFor(() => expect(v.r.replace).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId: 'pc-2', id: 'pc2-aperta' } }), { timeout: 4_000 })
    })

    it('UA-09 col filtro «Qui» si resta sul telefono anche se l\'ultima aperta era di un PC', async () => {
        const v = routerVivo({ name: 'harness', query: { dove: 'qui' } })
        await tablet(v, { ultimaAperta: async () => ({ id: 'pc2-aperta', dove: 'pc-2' }) })
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'codice-r4', params: { id: 'risposta-piu-recente' } })
    })

    it('UA-10 un ricordo che non si legge, o nessun ricordo: la più recente, come prima', async () => {
        for (const ultimaAperta of [async () => { throw new Error('preferenze giù') }, async () => null]) {
            const v = routerVivo()
            await tablet(v, { ultimaAperta })
            expect(v.r.replace).toHaveBeenCalledWith({ name: 'codice-r4', params: { id: 'risposta-piu-recente' } })
        }
    })

    it('UA-11 la sessione ricordata del PC non c’è più: si passa da soli all’ultima di quel PC (o alla nuova), con la riga breve', async () => {
        const v = routerVivo()
        const sparita = vi.fn()
        await tablet(v, { ultimaAperta: async () => ({ id: 'cancellata', dove: 'pc-2' }), sessioniDelPc: async () => [{ id: 'pc2-recente' }], suSessioneSparita: sparita })
        expect(v.r.replace).toHaveBeenNthCalledWith(1, { name: 'computer-codice', params: { pcId: 'pc-2', id: 'cancellata' } })
        await vi.waitFor(() => expect(sparita).toHaveBeenCalledWith('ultima'))
        expect(v.r.replace).toHaveBeenLastCalledWith({ name: 'computer-codice', params: { pcId: 'pc-2', id: 'pc2-recente' } })
        const n = routerVivo({ name: 'harness', query: { dove: 'pc-1' } })
        const sparitaN = vi.fn()
        await tablet(n, { ultimaAperta: async () => ({ id: 'cancellata', dove: 'pc-1' }), sessioniDelPc: async () => [], suSessioneSparita: sparitaN })
        await vi.waitFor(() => expect(sparitaN).toHaveBeenCalledWith('nuova'))
        expect(n.r.replace).toHaveBeenLastCalledWith({ name: 'computer-codice', params: { pcId: 'pc-1' } })
    })

    it('UA-12 il PC non risponde (spento o guasto): si resta dove si è, nessuna riga', async () => {
        for (const sessioniDelPc of [async () => null, async () => { throw new Error('spento') }]) {
            const v = routerVivo()
            const sparita = vi.fn()
            await tablet(v, { ultimaAperta: async () => ({ id: 'pc2-aperta', dove: 'pc-2' }), sessioniDelPc, suSessioneSparita: sparita })
            await pausa()
            expect(v.r.replace).toHaveBeenCalledTimes(1)
            expect(sparita).not.toHaveBeenCalled()
        }
    })

    it('UA-13 nel frattempo la persona è andata altrove: la risposta non la sposta', async () => {
        const v = routerVivo()
        let rispondi: (righe: { id: string }[]) => void = () => {}
        const sparita = vi.fn()
        await tablet(v, {
            ultimaAperta: async () => ({ id: 'cancellata', dove: 'pc-2' }), suSessioneSparita: sparita,
            sessioniDelPc: () => new Promise((fatto) => { rispondi = fatto }),
        })
        v.sposta({ name: 'computer-codice', params: { pcId: 'pc-2', id: 'un-altra' } })
        rispondi([{ id: 'pc2-recente' }])
        await pausa()
        expect(v.r.replace).toHaveBeenCalledTimes(1)
        expect(sparita).not.toHaveBeenCalled()
    })

    it('UA-14 col ripiego (r4 non partito) niente ricordo e niente PC: il Codice vecchio, come prima', async () => {
        const v = routerVivo({ name: 'harness', query: { ripiego: '1' } })
        const ultimaAperta = vi.fn(async () => ({ id: 'pc2-aperta', dove: 'pc-2' }))
        await tablet(v, { ultimaAperta, sessioniVecchie: async () => [{ id: 'vecchia-1' }] })
        expect(ultimaAperta).not.toHaveBeenCalled()
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'harness-session', params: { id: 'vecchia-1' } })
    })
})

describe('riga 22 · telefono: alla riapertura dell\'app sul Codice si apre l\'ultima sessione, e se non c\'è più l\'elenco', () => {
    function telefono(v: ReturnType<typeof routerVivo>, opzioni: Partial<Parameters<typeof riapriCodiceSulTelefono>[0]>) {
        return riapriCodiceSulTelefono({ rottaAttuale: v.rottaAttuale, router: v.r, disponibile: async () => true, sessioniR4: LOCALI, ...opzioni })
    }

    it('TEL-01 l\'ultima aperta del telefono si apre subito sopra l\'elenco (Indietro torna all\'elenco)', async () => {
        const v = routerVivo()
        void telefono(v, { sessioniR4: MAI, ultimaAperta: async () => ({ id: 'aperta-per-ultima', dove: 'qui' }) })
        await vi.waitFor(() => expect(v.r.push).toHaveBeenCalledWith({ name: 'codice-r4', params: { id: 'aperta-per-ultima' } }), { timeout: 4_000 })
        expect(v.r.replace).not.toHaveBeenCalled()
    })

    it('TEL-02 l\'ultima aperta era di un PC: si apre lei, sul suo PC', async () => {
        const v = routerVivo()
        void telefono(v, { ultimaAperta: async () => ({ id: 'pc2-aperta', dove: 'pc-2' }), sessioniDelPc: MAI })
        await vi.waitFor(() => expect(v.r.push).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId: 'pc-2', id: 'pc2-aperta' } }), { timeout: 4_000 })
    })

    it('TEL-03 la sessione non c\'è più: si torna all\'elenco (del suo posto), senza errori, con la riga breve', async () => {
        const v = routerVivo()
        const sparita = vi.fn()
        await telefono(v, { ultimaAperta: async () => ({ id: 'cancellata', dove: 'qui' }), suSessioneSparita: sparita })
        await vi.waitFor(() => expect(sparita).toHaveBeenCalledWith('elenco'))
        expect(v.r.replace).toHaveBeenLastCalledWith({ name: 'harness' })
        const p = routerVivo()
        const sparitaP = vi.fn()
        await telefono(p, { ultimaAperta: async () => ({ id: 'cancellata', dove: 'pc-2' }), sessioniDelPc: async () => [{ id: 'pc2-recente' }], suSessioneSparita: sparitaP })
        await vi.waitFor(() => expect(sparitaP).toHaveBeenCalledWith('elenco'))
        expect(p.r.replace).toHaveBeenLastCalledWith({ name: 'harness', query: { dove: 'pc-2' } })
    })

    it('TEL-04 c\'è ancora, o non si sa (r4 o PC muti): si resta sulla sessione', async () => {
        for (const [aperta, opzioni] of [
            [{ id: 'aperta-per-ultima', dove: 'qui' }, {}],
            [{ id: 'aperta-per-ultima', dove: 'qui' }, { sessioniR4: async () => { throw new Error('R4_NOT_READY') } }],
            [{ id: 'pc2-aperta', dove: 'pc-2' }, { sessioniDelPc: async () => null }],
        ] as const) {
            const v = routerVivo()
            const sparita = vi.fn()
            await telefono(v, { ultimaAperta: async () => aperta, suSessioneSparita: sparita, ...opzioni })
            await pausa()
            expect(v.r.push).toHaveBeenCalledTimes(1)
            expect(v.r.replace).not.toHaveBeenCalled()
            expect(sparita).not.toHaveBeenCalled()
        }
    })

    it('TEL-05 resta sull\'elenco: nessun ricordo, r4 assente per una sessione del telefono, ripiego, «Dove» chiesto, o la persona è già altrove', async () => {
        const casi: [Rotta, Partial<Parameters<typeof riapriCodiceSulTelefono>[0]>][] = [
            [{ name: 'harness', query: {} }, { ultimaAperta: async () => null }],
            [{ name: 'harness', query: {} }, { ultimaAperta: async () => { throw new Error('giù') } }],
            [{ name: 'harness', query: {} }, { ultimaAperta: async () => ({ id: 'x', dove: 'qui' }), disponibile: async () => false }],
            [{ name: 'harness', query: { ripiego: '1' } }, { ultimaAperta: async () => ({ id: 'x', dove: 'qui' }) }],
            [{ name: 'harness', query: { dove: 'pc-1' } }, { ultimaAperta: async () => ({ id: 'x', dove: 'qui' }) }],
            [{ name: 'chat', query: {} }, { ultimaAperta: async () => ({ id: 'x', dove: 'qui' }) }],
        ]
        for (const [rotta, opzioni] of casi) {
            const v = routerVivo(rotta)
            await telefono(v, opzioni)
            expect(v.r.push, JSON.stringify([rotta, Object.keys(opzioni)])).not.toHaveBeenCalled()
            expect(v.r.replace).not.toHaveBeenCalled()
        }
        // mentre si legge il ricordo la persona tocca una sessione: non la si sposta
        const v = routerVivo()
        await telefono(v, { ultimaAperta: async () => { v.sposta({ name: 'codice-r4', params: { id: 'toccata' } }); return { id: 'x', dove: 'qui' } } })
        expect(v.r.push).not.toHaveBeenCalled()
    })
})

describe('riga 22 · il ricordo dell\'ultima sessione aperta', () => {
    it('UA-20 va e torna; un valore storto, «tutte» o un deposito rotto danno null; si può dimenticare', async () => {
        const d = depositoInMemoria()
        expect(await leggiSessioneAperta(d)).toBeNull()
        await ricordaSessioneAperta({ id: 's-1', dove: 'qui' }, d)
        expect(await leggiSessioneAperta(d)).toEqual({ id: 's-1', dove: 'qui' })
        await ricordaSessioneAperta({ id: 's-2', dove: 'pc-9' }, d)
        expect(await leggiSessioneAperta(d)).toEqual({ id: 's-2', dove: 'pc-9' })
        await dimenticaSessioneAperta(d)
        expect(await leggiSessioneAperta(d)).toBeNull()
        for (const storto of ['{', '[]', '{"id":""}', '{"id":"x","dove":"tutte"}', '{"id":3,"dove":"qui"}', 'null']) {
            expect(await leggiSessioneAperta(depositoInMemoria(storto)), storto).toBeNull()
        }
        const rotto = { leggi: async () => { throw new Error('no') }, scrivi: async () => { throw new Error('pieno') }, togli: async () => { throw new Error('no') } }
        expect(await leggiSessioneAperta(rotto)).toBeNull()
        await expect(ricordaSessioneAperta({ id: 's', dove: 'qui' }, rotto)).resolves.toBeUndefined()
        await expect(dimenticaSessioneAperta(rotto)).resolves.toBeUndefined()
        // «tutte» è un filtro, non un posto: non si ricorda
        const t = depositoInMemoria()
        await ricordaSessioneAperta({ id: 's', dove: 'tutte' }, t)
        expect(t.valore).toBeNull()
    })
    it('UA-21 il deposito vero (Preferences di Capacitor): nessun rifiuto scappa, nemmeno dove il plugin non c’è', async () => {
        const scappati: unknown[] = []
        const ascolta = (e: unknown) => { scappati.push(e) }
        process.on('unhandledRejection', ascolta)
        try {
            await ricordaSessioneAperta({ id: 's-1', dove: 'qui' })
            await leggiSessioneAperta()
            await dimenticaSessioneAperta()
            await pausa()
        } finally {
            process.off('unhandledRejection', ascolta)
        }
        expect(scappati).toEqual([])
    })
})
