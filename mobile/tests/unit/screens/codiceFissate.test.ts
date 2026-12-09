// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

/**
 * ⛔ UI-146, Fissate del telefono, variante A (decisione 132 dell'owner; ledger `LEDGER-FISSATE-TELEFONO-2026-11-04.md`; bozzetto
 * `mobile/in-corso/bozzetto-fissate-telefono`). Preparazione copiata da `codiceDove.test.ts`.
 *
 * (Dalla preparazione originale.) Mockup remoto approvato dall'owner il 23/10, tavola 3: le sessioni dei PC stanno nella lista del Codice, insieme a quelle del
 * dispositivo, con il filtro «Dove» (Tutte · Qui · un PC). Dal Computer si arriva già filtrati su quel PC (`?dove=<pcId>`). In
 * «Tutte» ogni sessione del PC porta il suo nome. Il filtro compare solo con un PC collegato. Il pulsante in basso apre la sessione
 * nuova sul PC scelto. Un PC che non risponde lo si dice (come Claude Code: «sessions on other machines may be missing»).
 */
const stato = vi.hoisted(() => ({
    routerPush: vi.fn(),
    routerReplace: vi.fn(),
    route: { name: 'harness' as string, params: {} as Record<string, string>, query: {} as Record<string, string> },
    pcs: [] as Array<{ pcId: string, nome: string | null, relay: string | null, accoppiatoAlle: number }>,
    righeDelPc: {} as Record<string, unknown[] | null>,
    cartelle: [] as Array<{ id: string, nome: string }>,
    rinomina: vi.fn(async (_pcId: string, _id: string, _nome: string) => {}),
    elimina: vi.fn(async (_pcId: string, _id: string) => {}),
    consenso: vi.fn(async (_pcId: string, _cartellaId: string, _o?: { inAttesa?: (a: unknown) => void }): Promise<unknown> => ({ esito: 'consentita', sessionId: null })),
    righeQui: [] as unknown[],
    fissaQui: vi.fn(async (_cliente: unknown, _id: string, _fissata: boolean) => {}),
    fissaPc: vi.fn(async (_pcId: string, _id: string, _fissata: boolean) => {}),
}))
vi.mock('@/lib/harness/terminalePonte', async (originale) => ({
    ...(await originale<typeof import('@/lib/harness/terminalePonte')>()),
    talosR4Disponibile: async () => true,
    talosR4Pronto: async () => ({ disponibile: true, acceso: true, cartella: '/lavoro' }),
}))
stato.route = reactive(stato.route)
vi.mock('vue-router', () => ({
    useRoute: () => stato.route,
    useRouter: () => ({ push: stato.routerPush, replace: stato.routerReplace }),
}))
vi.mock('@/lib/harness/harnessUiSessionStatus', () => ({ fetchTalosHarnessSessionsStatus: vi.fn(async () => new Map()) }))
const NOW = new Date().toISOString()
const PRIMA = new Date(Date.now() - 60_000).toISOString()
const riga = (id: string, title: string, updated_at: string, s: Record<string, unknown> = {}, progetto?: string) => ({
    id, title, updated_at,
    stato: { conclusa: true, interrotta: false, ultimoMessaggio: null, inAttesaApprovazione: false, ultimoEsito: 'successo', ...s },
    ...(progetto ? { progetto } : {}),
})
vi.mock('@/lib/harness/r4/elencoSessioniR4', async (originale) => ({
    ...(await originale<typeof import('@/lib/harness/r4/elencoSessioniR4')>()),
    leggiSessioniR4: vi.fn(async () => stato.righeQui),
    fissaSessioneR4: stato.fissaQui,
}))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => ({ richiesta: vi.fn() }) }))
vi.mock('@/lib/remoto/computerRemoti', async (originale) => {
    const { ref } = await import('vue')
    const elenco = ref<typeof stato.pcs>([])
    const remoti = {
        elenco,
        aggiorna: vi.fn(async () => { elenco.value = stato.pcs }),
        riepilogo: vi.fn(async (pcId: string) => {
            const righe = stato.righeDelPc[pcId]
            return righe ? { inLinea: true, conteggi: { totale: righe.length, inCorso: 0, aspettaTe: 0 }, righe } : { inLinea: false, code: 'UNREACHABLE' }
        }),
        cartelle: vi.fn(async () => ({ ok: true, cartelle: stato.cartelle })),
        rinominaSessione: stato.rinomina,
        eliminaSessione: stato.elimina,
        fissaSessione: stato.fissaPc,
        chiediConsensoAlPc: stato.consenso,
    }
    return { ...(await originale<typeof import('@/lib/remoto/computerRemoti')>()), useComputerRemoti: () => remoti }
})

import HarnessScreen from '@/screens/HarnessScreen.vue'
import { doveDelCodice } from '@/lib/remoto/doveDelCodice'
import { talosCambiSessioniR4 } from '@/lib/harness/r4/avvisiSessioniR4'

const UFFICIO = { pcId: '31ab0001', nome: 'UFFICIO', relay: null, accoppiatoAlle: 1 }

beforeEach(() => {
    // revisione del blocco 10, F-R3 (MF10-10 sopravviveva): l'annuncio è un valore del modulo e restava da una prova all'altra
    talosCambiSessioniR4.value = { n: 0, id: null, nome: null, eliminata: false }
    stato.routerPush.mockReset()
    stato.routerReplace.mockReset()
    stato.route = reactive({ name: 'harness', params: {}, query: {} })
    stato.pcs = []
    stato.righeDelPc = {}
    stato.cartelle = []
    doveDelCodice.value = null
    stato.rinomina.mockReset()
    stato.elimina.mockReset()
    stato.consenso.mockReset()
    stato.fissaQui.mockReset()
    stato.fissaPc.mockReset()
    stato.righeQui = [riga('qui-1', 'Sessione del dispositivo', PRIMA)]
    document.body.innerHTML = ''
})

async function monta(props: Record<string, unknown> = {}) {
    const w = mount(HarnessScreen, { attachTo: document.body, props })
    await flushPromises()
    await flushPromises()
    return w
}
const righe = (w: Awaited<ReturnType<typeof monta>>) => w.findAll('[data-testid="talos-harness-row"]')
/** UI-111 (mockup v2.1, 29/10 sera): nella pagina «Dove» sta nel foglio «Opzioni»; si apre e si legge la voce scelta lì. */
async function apriOpzioni(w: Awaited<ReturnType<typeof monta>>): Promise<void> {
    await w.get('[data-testid="talos-harness-options"]').trigger('click')
    await flushPromises()
}
const fasce = (w: Awaited<ReturnType<typeof monta>>) => w.findAll('[data-testid="talos-harness-fascia"]').map((f) => f.text())
const ids = (w: Awaited<ReturnType<typeof monta>>) => righe(w).map((r) => r.attributes('data-harness-session-id'))
const MEZZORA = new Date(Date.now() - 30 * 60_000).toISOString()
const voceMenu = (voce: string) => document.body.querySelector<HTMLElement>(`[data-testid="talos-harness-action-${voce}"]`)
async function apriMenu(w: Awaited<ReturnType<typeof monta>>, testId: string) {
    await w.get(`[data-testid="${testId}"]`).trigger('click')
    await flushPromises()
}
const conFissata = (r: ReturnType<typeof riga>, fissata: boolean) => ({ ...r, fissata })

describe('UI-146 Fissate del Codice sul telefono, variante A', () => {
    it('FISS-TEL-06 sopra «Today» il titolo «Pinned» con le fissate nel loro ordine; senza fissate nessun titolo', async () => {
        stato.righeQui = [
            conFissata(riga('a', 'Uno', NOW), false), conFissata(riga('b', 'Due', PRIMA), true), conFissata(riga('c', 'Tre', MEZZORA), true),
        ]
        const w = await monta()
        expect(fasce(w)[0]).toBe('Pinned')
        expect(fasce(w)).toContain('Today')
        // le fissate nell'ordine dell'elenco (dalla più recente), poi le altre
        expect(ids(w)).toEqual(['b', 'c', 'a'])
        w.unmount()
        stato.righeQui = [conFissata(riga('a', 'Uno', NOW), false)]
        const senza = await monta()
        expect(fasce(senza)).not.toContain('Pinned')
    })

    it('FISS-TEL-07 server vecchio (campo assente): niente voce nel menu e niente titolo', async () => {
        const w = await monta()
        expect(fasce(w)).not.toContain('Pinned')
        await apriMenu(w, 'talos-harness-actions-qui-1')
        expect(voceMenu('pin')).toBeNull()
        expect(voceMenu('rename')).not.toBeNull()
    })

    it('FISS-TEL-08 «Pin to top» su una riga locale manda true e rilegge; su una fissata la voce dice «Unpin» e manda false', async () => {
        stato.righeQui = [conFissata(riga('qui-1', 'Sessione del dispositivo', PRIMA), false)]
        const w = await monta()
        await apriMenu(w, 'talos-harness-actions-qui-1')
        expect(voceMenu('pin')?.textContent).toContain('Pin to top')
        stato.fissaQui.mockImplementation(async () => { stato.righeQui = [conFissata(riga('qui-1', 'Sessione del dispositivo', PRIMA), true)] })
        voceMenu('pin')!.click()
        await flushPromises()
        expect(stato.fissaQui).toHaveBeenCalledWith(expect.anything(), 'qui-1', true)
        expect(fasce(w)[0]).toBe('Pinned')
        await apriMenu(w, 'talos-harness-actions-qui-1')
        expect(voceMenu('pin')?.textContent).toContain('Unpin')
        voceMenu('pin')!.click()
        await flushPromises()
        expect(stato.fissaQui).toHaveBeenLastCalledWith(expect.anything(), 'qui-1', false)
    })

    it('FISS-TEL-09 riga del PC: fissaSessione(pcId, id, true); senza consenso «Chiedi al PC», e dopo il sì si rifà', async () => {
        stato.pcs = [UFFICIO]
        stato.righeDelPc[UFFICIO.pcId] = [conFissata(riga('pc-1', 'Del PC', NOW), false)]
        const w = await monta()
        await apriMenu(w, `talos-harness-actions-${UFFICIO.pcId}-pc-1`)
        stato.fissaPc.mockRejectedValueOnce(Object.assign(new Error('The computer must allow this device to write in this folder.'),
            { code: 'CONSENT_REQUIRED', reason: 'consent-required', params: { cartellaId: 'c-1', nome: 'talos' } }))
        voceMenu('pin')!.click()
        await flushPromises()
        expect(stato.fissaPc).toHaveBeenCalledWith(UFFICIO.pcId, 'pc-1', true)
        expect(w.find('[data-testid="talos-harness-consenso"]').exists()).toBe(true)
        stato.consenso.mockResolvedValueOnce({ esito: 'consentita', sessionId: null })
        stato.fissaPc.mockImplementationOnce(async () => { stato.righeDelPc[UFFICIO.pcId] = [conFissata(riga('pc-1', 'Del PC', NOW), true)] })
        await w.find('[data-testid="talos-harness-consenso-chiedi"]').trigger('click')
        await flushPromises()
        expect(stato.fissaPc).toHaveBeenCalledTimes(2)
        expect(stato.fissaPc).toHaveBeenLastCalledWith(UFFICIO.pcId, 'pc-1', true)
        expect(fasce(w)[0]).toBe('Pinned')
        expect(ids(w)[0]).toBe('pc-1')
    })

    it('FISS-TEL-13 riga del PC col consenso già dato: una scrittura sola, poi le righe del PC si rileggono e la riga sale in «Pinned»', async () => {
        stato.pcs = [UFFICIO]
        stato.righeDelPc[UFFICIO.pcId] = [conFissata(riga('pc-1', 'Del PC', PRIMA), false), conFissata(riga('pc-2', 'Altra del PC', NOW), false)]
        const w = await monta()
        expect(fasce(w)).not.toContain('Pinned')
        await apriMenu(w, `talos-harness-actions-${UFFICIO.pcId}-pc-1`)
        stato.fissaPc.mockImplementationOnce(async () => {
            stato.righeDelPc[UFFICIO.pcId] = [conFissata(riga('pc-1', 'Del PC', PRIMA), true), conFissata(riga('pc-2', 'Altra del PC', NOW), false)]
        })
        voceMenu('pin')!.click()
        await flushPromises()
        await flushPromises()
        expect(stato.fissaPc).toHaveBeenCalledTimes(1)
        expect(stato.fissaPc).toHaveBeenCalledWith(UFFICIO.pcId, 'pc-1', true)
        expect(w.find('[data-testid="talos-harness-consenso"]').exists()).toBe(false)
        expect(fasce(w)[0]).toBe('Pinned')
        expect(ids(w)[0]).toBe('pc-1')
    })

    it("FISS-TEL-10 un errore: avviso «The session could not be pinned: try again.» e l'elenco non cambia", async () => {
        stato.righeQui = [conFissata(riga('qui-1', 'Sessione del dispositivo', PRIMA), false)]
        const { useTalosMobileToasts } = await import('@/stores/toasts')
        const prima = useTalosMobileToasts().items.value.length
        const w = await monta()
        await apriMenu(w, 'talos-harness-actions-qui-1')
        stato.fissaQui.mockRejectedValueOnce(new Error('TALOS_R4_IRRAGGIUNGIBILE'))
        voceMenu('pin')!.click()
        await flushPromises()
        const avvisi = useTalosMobileToasts().items.value
        expect(avvisi.length).toBe(prima + 1)
        expect(avvisi.at(-1)?.message).toBe('The session could not be pinned: try again.')
        expect(fasce(w)).not.toContain('Pinned')
    })

    it("FISS-TEL-11 la voce è la PRIMA del menu; Delete resta l'ultima, dopo la separazione", async () => {
        stato.righeQui = [conFissata(riga('qui-1', 'Sessione del dispositivo', PRIMA), true)]
        const w = await monta()
        await apriMenu(w, 'talos-harness-actions-qui-1')
        const voci = [...document.body.querySelectorAll<HTMLElement>('[data-testid^="talos-harness-action-"]')].map((v) => v.dataset.testid)
        expect(voci).toEqual(['talos-harness-action-pin', 'talos-harness-action-rename', 'talos-harness-action-delete'])
        expect(voceMenu('pin')?.textContent).toContain('Unpin')
        // la riga di Elimina (`TalosRowActions`, coppia pericolo): una sola, subito prima di Delete
        const righeDivisorie = document.body.querySelectorAll('[role="menu"] .h-px')
        expect(righeDivisorie.length).toBe(1)
        expect((righeDivisorie[0]!.nextElementSibling as HTMLElement | null)?.dataset.testid).toBe('talos-harness-action-delete')
    })

    it("FISS-TEL-12 «Meno recenti» rovescia anche le fissate, che restano in cima", async () => {
        stato.righeQui = [
            conFissata(riga('a', 'Uno', NOW), false), conFissata(riga('b', 'Due', PRIMA), true), conFissata(riga('c', 'Tre', MEZZORA), true),
        ]
        const w = await monta()
        await apriOpzioni(w)
        ;(document.body.querySelector('[data-testid="talos-codice-sort-vecchie"]') as HTMLElement).click()
        await flushPromises()
        expect(fasce(w)[0]).toBe('Pinned')
        expect(ids(w)).toEqual(['c', 'b', 'a'])
    })
})
