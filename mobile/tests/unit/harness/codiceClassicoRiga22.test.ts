import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { apriCodiceSulTabletR4, riapriCodiceSulTelefono } from '@/lib/harness/r4/sceltaCodiceR4'
import { CHIAVE_SESSIONE_CLASSICA, depositoPreferenze, leggiSessioneClassica, ricordaSessioneClassica, type DepositoSessioneAperta } from '@/lib/harness/r4/ultimaSessioneAperta'

/*
 * ⛔ Row 22 on the Pad (09/12/2026 02:05-02:08, photos foto-0153-linea/19-23): opened a non-recent Code session, waited 12 s,
 * force-stop, reopened: Code showed the most recent session again. The APK on the Pad carried no r4 (no `talos-r4/r4.tar` in the
 * assets), so `apriCodiceSulTabletR4` fell through to the classic Code (`HarnessSessionScreen.vue` + the phone's server on port
 * 4174) and opened `sessioniVecchie()[0]`; the remembered session (`ultimaSessioneAperta.ts`) was written only by
 * `CodiceR4Screen.vue` and read only for r4 and the PCs. The classic Code now remembers its own last open session, under its own
 * key (a classic id is not an r4 id), and the fallback opens it when it is still in the list.
 * Same idea as Codex `resume --last` (`codex-rs/tui/src/lib.rs:1766`) and Hermes (`apps/desktop/src/store/session.ts:154`).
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

/** The classic list as `listCodiceSessions` gives it: most recent first. */
const CLASSICHE = async () => [{ id: 'risposta-piu-recente' }, { id: 'aperta-alle-1241' }, { id: 'vecchia' }]

function tabletSenzaR4(v: ReturnType<typeof routerVivo>, opzioni: Partial<Parameters<typeof apriCodiceSulTabletR4>[0]>) {
    return apriCodiceSulTabletR4({
        rottaAttuale: v.rottaAttuale, router: v.r, disponibile: async () => false, sessioniVecchie: CLASSICHE,
        sessioniR4: async () => [], ultimaAperta: async () => null, ...opzioni,
    })
}

function depositoInMemoria(iniziale: string | null = null): DepositoSessioneAperta & { valore: string | null } {
    const d = { valore: iniziale, leggi: async () => d.valore, scrivi: async (v: string) => { d.valore = v }, togli: async () => { d.valore = null } }
    return d
}

describe('row 22 · classic Code (no r4 in the APK, the Pad of 09/12): the last OPEN session comes back', () => {
    it('CL-01 tablet: the remembered classic session opens, not the most recent one', async () => {
        const v = routerVivo()
        await tabletSenzaR4(v, { ultimaClassica: async () => 'aperta-alle-1241' })
        expect(v.r.replace).toHaveBeenCalledTimes(1)
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'harness-session', params: { id: 'aperta-alle-1241' } })
    })

    it('CL-02 tablet: a remembered session no longer in the list, no memory, or a broken memory: the most recent, as before; none: the draft', async () => {
        for (const ultimaClassica of [async () => 'cancellata', async () => null, async () => { throw new Error('giù') }, undefined]) {
            const v = routerVivo()
            await tabletSenzaR4(v, { ultimaClassica })
            expect(v.r.replace).toHaveBeenCalledWith({ name: 'harness-session', params: { id: 'risposta-piu-recente' } })
        }
        const v = routerVivo()
        await tabletSenzaR4(v, { ultimaClassica: async () => 'aperta-alle-1241', sessioniVecchie: async () => [] })
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'harness-session', params: { id: 'new' } })
    })

    it('CL-09 tablet: a classic list that cannot be read stays a failure (the column offers «Riprova»), never a silent draft', async () => {
        const v = routerVivo()
        await expect(tabletSenzaR4(v, { sessioniVecchie: async () => { throw new Error('repository giù') }, ultimaClassica: async () => 'aperta-alle-1241' })).rejects.toThrow('repository giù')
        expect(v.r.replace).not.toHaveBeenCalled()
    })

    it('CL-03 tablet with r4: the classic memory is never read, r4 opens as before', async () => {
        const v = routerVivo()
        const ultimaClassica = vi.fn(async () => 'aperta-alle-1241')
        await tabletSenzaR4(v, { disponibile: async () => true, sessioniR4: async () => [{ id: 'r4-recente' }], ultimaClassica })
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'codice-r4', params: { id: 'r4-recente' } })
        expect(ultimaClassica).not.toHaveBeenCalled()
    })

    it('CL-04 tablet with the fallback route (r4 did not start): the remembered classic session too', async () => {
        const v = routerVivo({ name: 'harness', query: { ripiego: '1' } })
        await tabletSenzaR4(v, { disponibile: async () => true, ultimaClassica: async () => 'aperta-alle-1241' })
        expect(v.r.replace).toHaveBeenCalledWith({ name: 'harness-session', params: { id: 'aperta-alle-1241' } })
    })

    it('CL-05 tablet: the person moved away while the memory was read: nothing moves', async () => {
        const v = routerVivo()
        await tabletSenzaR4(v, { ultimaClassica: async () => { v.sposta({ name: 'chat' }); return 'aperta-alle-1241' } })
        expect(v.r.replace).not.toHaveBeenCalled()
    })

    it('CL-06 phone without r4: the remembered classic session opens over the list (Back returns to it); gone or unknown: the list stays', async () => {
        const telefono = (v: ReturnType<typeof routerVivo>, opzioni: Partial<Parameters<typeof riapriCodiceSulTelefono>[0]>) => riapriCodiceSulTelefono({
            rottaAttuale: v.rottaAttuale, router: v.r, disponibile: async () => false, sessioniR4: async () => [], ultimaAperta: async () => null,
            sessioniVecchie: CLASSICHE, ...opzioni,
        })
        const v = routerVivo()
        await telefono(v, { ultimaClassica: async () => 'aperta-alle-1241' })
        expect(v.r.push).toHaveBeenCalledWith({ name: 'harness-session', params: { id: 'aperta-alle-1241' } })
        expect(v.r.replace).not.toHaveBeenCalled()
        for (const ultimaClassica of [async () => 'cancellata', async () => null, async () => { throw new Error('giù') }]) {
            const w = routerVivo()
            await telefono(w, { ultimaClassica })
            expect(w.r.push).not.toHaveBeenCalled()
            expect(w.r.replace).not.toHaveBeenCalled()
        }
        // with r4 the classic memory is not used: an r4 memory or nothing
        const r = routerVivo()
        const ultimaClassica = vi.fn(async () => 'aperta-alle-1241')
        await telefono(r, { disponibile: async () => true, ultimaClassica })
        expect(r.r.push).not.toHaveBeenCalled()
        expect(ultimaClassica).not.toHaveBeenCalled()
    })

    it('CL-07 the classic memory has its own key, goes and comes back, and never mixes with the r4 one', async () => {
        const d = depositoInMemoria()
        await ricordaSessioneClassica('aperta-alle-1241', d)
        expect(await leggiSessioneClassica(d)).toBe('aperta-alle-1241')
        for (const storto of ['', 'new']) {
            const e = depositoInMemoria()
            await ricordaSessioneClassica(storto, e)
            expect(e.valore).toBeNull()
        }
        expect(await leggiSessioneClassica(depositoInMemoria('{rotto'))).toBeNull()
        expect(await leggiSessioneClassica({ ...depositoInMemoria(), leggi: async () => { throw new Error('giù') } })).toBeNull()
        await expect(ricordaSessioneClassica('x', { ...depositoInMemoria(), scrivi: async () => { throw new Error('piena') } })).resolves.toBeUndefined()
        expect(CHIAVE_SESSIONE_CLASSICA).not.toBe('talos.codice.ultima-aperta.v1')
        expect(typeof depositoPreferenze(CHIAVE_SESSIONE_CLASSICA).leggi).toBe('function')
    })

    it('CL-08 the wires: the classic screen remembers the session it shows, and the on-demand module hands the memory and the list to both paths', () => {
        const radice = resolve(__dirname, '..', '..', '..', 'src')
        const schermata = readFileSync(resolve(radice, 'screens', 'HarnessSessionScreen.vue'), 'utf8')
        expect(schermata).toMatch(/if \(loadedSession\.value\) void ricordaSessioneClassica\(loadedSession\.value\.id\)/u)
        const modulo = readFileSync(resolve(radice, 'lib', 'harness', 'r4', 'apriCodicePredefinitoR4.ts'), 'utf8')
        expect(modulo).toMatch(/ultimaClassica: \(\) => leggiSessioneClassica\(\)/u)
        expect(modulo).toMatch(/sessioniVecchie: listCodiceSessions/u)
        expect(modulo).not.toMatch(/apriCodiceSulTabletR4\(\{ \.\.\.comune, router, sessioniVecchie: listCodiceSessions \}\)/u)
    })
})
