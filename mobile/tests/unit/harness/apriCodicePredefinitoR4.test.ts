import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

/* ⛔ Riga 22 del registro (241, COD-257): il percorso vero da `App.vue` al collegamento a richiesta e a `sceltaCodiceR4`. */
type Rotta = { name: string; query?: Record<string, string>; params?: Record<string, string> }

function routerVivo(iniziale: Rotta = { name: 'harness', query: {} }) {
    let attuale: Rotta = iniziale
    const vai = (d: { name: string; params?: Record<string, string>; query?: Record<string, string> }) => {
        attuale = { name: d.name, params: d.params ?? {}, query: d.query ?? {} }
    }
    const replace = vi.fn(async (d: Parameters<typeof vai>[0]) => { vai(d) })
    const push = vi.fn(async (d: Parameters<typeof vai>[0]) => { vai(d) })
    return { r: { replace, push, currentRoute: { get value() { return attuale } } }, rottaAttuale: () => attuale }
}
const pausa = () => new Promise((fatto) => { setTimeout(fatto, 20) })

/*
 * Il collegamento a richiesta (COD-257b, 05/11: lo stesso lavoro in App.vue sforava il pezzo iniziale di 236 byte): i moduli veri del
 * telefono sono finti qui, il resto è il percorso vero da `apriCodicePredefinitoR4` a `sceltaCodiceR4`.
 */
const finto = vi.hoisted(() => ({
    ricordo: null as null | { id: string; dove: string },
    dimenticata: 0,
    pronto: true,
    righeR4: [] as { id: string }[],
    pc: [] as { pcId: string }[],
    aggiornaRotto: false,
    sessioniPc: null as null | { ok: true; righe: { id: string }[] } | { ok: false; code: string },
}))
vi.mock('@/lib/harness/r4/ultimaSessioneAperta', async (originale) => ({
    ...(await originale<typeof import('@/lib/harness/r4/ultimaSessioneAperta')>()),
    leggiSessioneAperta: vi.fn(async () => finto.ricordo),
    dimenticaSessioneAperta: vi.fn(async () => { finto.dimenticata += 1; finto.ricordo = null }),
}))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Disponibile: async () => true, talosR4Pronto: async () => (finto.pronto ? { cartella: '/w' } : null) }))
vi.mock('@/lib/harness/r4/elencoSessioniR4', () => ({ leggiSessioniR4: async () => finto.righeR4 }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => ({}) }))
vi.mock('@/lib/harness/codiceSessions', () => ({ listCodiceSessions: async () => [] }))
vi.mock('@/lib/remoto/computerRemoti', () => ({
    useComputerRemoti: () => ({
        elenco: { get value() { return finto.pc } },
        aggiorna: async () => { if (finto.aggiornaRotto) throw new Error('nativo giù') },
        sessioni: async () => finto.sessioniPc ?? { ok: false, code: 'CONNECT_FAILED' },
    }),
}))

describe('riga 22 · il collegamento a richiesta (App.vue → apriCodicePredefinitoR4 → sceltaCodiceR4)', () => {
    beforeEach(() => {
        Object.assign(finto, { ricordo: null, dimenticata: 0, pronto: true, righeR4: [], pc: [], aggiornaRotto: false, sessioniPc: null })
    })
    const t = (chiave: string) => `«${chiave}»`

    it('COL-01 tablet: la sessione del telefono che non c\'è più si dimentica e la riga dice che si è aperta l\'ultima', async () => {
        const { apriCodicePredefinitoR4 } = await import('@/lib/harness/r4/apriCodicePredefinitoR4')
        finto.ricordo = { id: 'cancellata', dove: 'qui' }
        finto.righeR4 = [{ id: 'recente' }]
        const v = routerVivo()
        const toasts = { push: vi.fn() }
        await apriCodicePredefinitoR4({ router: v.r, toasts, t })
        await vi.waitFor(() => expect(toasts.push).toHaveBeenCalledWith({ message: '«harness.sessionGoneOpenedLatest»', durationMs: 6000 }))
        expect(v.r.replace).toHaveBeenLastCalledWith({ name: 'codice-r4', params: { id: 'recente' } })
        expect(finto.dimenticata).toBe(1)
    })

    it('COL-02 r4 non ancora pronto non vuol dire «sparita»: si resta, il ricordo resta', async () => {
        const { apriCodicePredefinitoR4 } = await import('@/lib/harness/r4/apriCodicePredefinitoR4')
        finto.ricordo = { id: 'aperta', dove: 'qui' }
        finto.pronto = false
        const v = routerVivo()
        const toasts = { push: vi.fn() }
        await apriCodicePredefinitoR4({ router: v.r, toasts, t })
        await pausa()
        expect(v.r.replace).toHaveBeenCalledTimes(1)
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'codice-r4', params: { id: 'aperta' } })
        expect(toasts.push).not.toHaveBeenCalled()
        expect(finto.dimenticata).toBe(0)
    })

    it('COL-03 un PC non più accoppiato: il ricordo si dimentica e si apre il telefono; un elenco dei PC illeggibile non lo dimentica', async () => {
        const { apriCodicePredefinitoR4 } = await import('@/lib/harness/r4/apriCodicePredefinitoR4')
        finto.ricordo = { id: 'pc-sess', dove: 'pc-tolto' }
        finto.righeR4 = [{ id: 'recente' }]
        const v = routerVivo()
        await apriCodicePredefinitoR4({ router: v.r, toasts: { push: vi.fn() }, t })
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'codice-r4', params: { id: 'recente' } })
        expect(finto.dimenticata).toBe(1)
        finto.ricordo = { id: 'pc-sess', dove: 'pc-1' }
        finto.aggiornaRotto = true
        const w = routerVivo()
        void apriCodicePredefinitoR4({ router: w.r, toasts: { push: vi.fn() }, t })
        await vi.waitFor(() => expect(w.r.replace).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId: 'pc-1', id: 'pc-sess' } }))
        expect(finto.dimenticata).toBe(1)
    })

    it('COL-04 telefono: la sessione del PC che non c\'è più riporta all\'elenco di quel PC, con la sua riga', async () => {
        const { apriCodicePredefinitoR4 } = await import('@/lib/harness/r4/apriCodicePredefinitoR4')
        finto.ricordo = { id: 'cancellata', dove: 'pc-1' }
        finto.pc = [{ pcId: 'pc-1' }]
        finto.sessioniPc = { ok: true, righe: [{ id: 'altra' }] }
        const v = routerVivo()
        const toasts = { push: vi.fn() }
        await apriCodicePredefinitoR4({ router: v.r, toasts, t, telefono: true })
        expect(v.r.push).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId: 'pc-1', id: 'cancellata' } })
        await vi.waitFor(() => expect(toasts.push).toHaveBeenCalledWith({ message: '«harness.sessionGoneShowingList»', durationMs: 6000 }))
        expect(v.r.replace).toHaveBeenLastCalledWith({ name: 'harness', query: { dove: 'pc-1' } })
        expect(finto.dimenticata).toBe(1)
    })

    it('COL-05 i fili: App.vue chiama il collegamento a richiesta (tablet sempre, telefono al ripristino del Codice), senza portarlo', () => {
        const radice = resolve(__dirname, '..', '..', '..', 'src')
        const app = readFileSync(resolve(radice, 'App.vue'), 'utf8')
        expect(app).not.toMatch(/ultimaSessioneAperta|sessionGone|sessioniDelPc|apriCodiceSulTabletR4|import\('@\/lib\/harness\/codiceSessions'\)/u)
        expect(app).toMatch(/await import\('@\/lib\/harness\/r4\/apriCodicePredefinitoR4'\)/u)
        expect(app).toMatch(/if \(lastRoute === 'harness' && !tabletLayout\.isTablet\.value\) void openDefaultHarnessSession\(true\)/u)
    })

    it('COL-06 i fili: la schermata del Codice ricorda ogni sessione che apre (anche cambiando dalla colonna del tablet), mai una delega', () => {
        const schermata = readFileSync(resolve(__dirname, '..', '..', '..', 'src', 'screens', 'CodiceR4Screen.vue'), 'utf8')
        expect(schermata).toMatch(/if \(id && id !== delegaAperta\) void ricordaSessioneAperta\(\{ id, dove: pcRemoto \?\? 'qui' \}\)/u)
        expect(schermata).toMatch(/function apriDelega\(id: string\): void \{\n\s+delegaAperta = id/u)
    })

    it('COL-07 le righe brevi in italiano e in inglese', () => {
        expect([TALOS_IT_MESSAGES.harness.sessionGoneOpenedLatest, TALOS_EN_MESSAGES.harness.sessionGoneOpenedLatest]).toEqual(['La sessione non c’è più, ho aperto l’ultima.', 'That session is gone, I opened the latest one.'])
        expect([TALOS_IT_MESSAGES.harness.sessionGoneOpenedNew, TALOS_EN_MESSAGES.harness.sessionGoneOpenedNew]).toEqual(['La sessione non c’è più, ho aperto una sessione nuova.', 'That session is gone, I opened a new session.'])
        expect([TALOS_IT_MESSAGES.harness.sessionGoneShowingList, TALOS_EN_MESSAGES.harness.sessionGoneShowingList]).toEqual(['La sessione non c’è più: ecco l’elenco.', 'That session is gone: here is the list.'])
    })
})
