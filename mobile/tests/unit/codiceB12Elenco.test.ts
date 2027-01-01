// @vitest-environment jsdom
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { talosT } from '@/i18n'
import { doveDelCodice } from '@/lib/remoto/doveDelCodice'
import type { CartellaDelPc } from '@/lib/remoto/computerRemoti'
import type { TalosRigaSessioneR4 } from '@/lib/harness/r4/elencoSessioniR4'
import HarnessScreen from '@/screens/HarnessScreen.vue'
import TalosNuovaSessioneSulPc from '@/components/remoto/TalosNuovaSessioneSulPc.vue'

const pcId = 'studio-pro'
const prove = vi.hoisted(() => ({
    push: vi.fn(), replace: vi.fn(), elenco: vi.fn(), riepilogo: vi.fn(), cartelle: vi.fn(),
    route: { name: 'harness', params: {} as Record<string, string>, query: {} },
}))
vi.mock('vue-router', () => ({
    useRouter: () => ({ push: prove.push, replace: prove.replace }),
    useRoute: () => prove.route,
}))
vi.mock('@/lib/harness/terminalePonte', () => ({
    talosR4Disponibile: async () => true,
    talosR4Pronto: async () => true,
}))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => ({}) }))
vi.mock('@/lib/harness/r4/elencoSessioniR4', async (originale) => ({
    ...await originale<typeof import('@/lib/harness/r4/elencoSessioniR4')>(), leggiSessioniR4: prove.elenco,
}))
vi.mock('@/lib/remoto/computerRemoti', () => ({
    ATTESA_CONTROLLO_MS: 10000,
    useComputerRemoti: () => ({
        elenco: { value: [{ pcId, nome: 'Studio Pro' }] },
        aggiorna: async () => undefined,
        riepilogo: prove.riepilogo, cartelle: prove.cartelle,
    }),
}))

function sessione(id: string, titolo: string, attesa = false): TalosRigaSessioneR4 {
    return {
        id, title: titolo, updated_at: new Date().toISOString(), progetto: 'vetrina', fissata: false,
        stato: { conclusa: !attesa, interrotta: false, inAttesaApprovazione: attesa,
            ultimoMessaggio: 'Controllo dei filtri', ultimoEsito: attesa ? null : 'successo' },
    }
}

const libera: CartellaDelPc = {
    id: 'a', nome: 'vetrina', dettaglio: 'web', consentita: true, bloccata: false, usataAlle: null,
}
const bloccata = { ...libera, id: 'b', dettaglio: 'archivio', bloccata: true, consentita: false }
const primaVolta = { ...libera, id: 'c', nome: 'mobile', dettaglio: null, consentita: false }

async function elenco(embedded = false) {
    const vista = mount(HarnessScreen, { props: { embedded }, attachTo: document.body })
    await flushPromises()
    return vista
}
async function cartelle(righe: CartellaDelPc[]) {
    prove.cartelle.mockResolvedValueOnce({ ok: true, cartelle: righe })
    const foglio = mount(TalosNuovaSessioneSulPc, {
        attachTo: document.body, props: { pcId, nome: 'Studio Pro', progettoRecente: 'vetrina' },
    })
    await flushPromises()
    // Il vero Teleport mantiene i pulsanti durante la selezione. Lo stub li ricreerebbe a ogni render.
    return { foglio, dialogo: new DOMWrapper(document.body) }
}

enableAutoUnmount(afterEach)
beforeEach(() => {
    vi.resetAllMocks()
    document.body.replaceChildren()
    doveDelCodice.value = 'tutte'
    prove.route.name = 'harness'
    prove.route.params = {}
    prove.elenco.mockResolvedValue([sessione('x', 'Ricerca')])
    prove.riepilogo.mockResolvedValue({ inLinea: true, righe: [sessione('x', 'Ricerca', true)] })
})

describe('B12 · Elenco Codice', () => {
    it('distingue due sessioni omonime anche con stesso id e cartella e separa stato da orario', async () => {
        prove.route.name = 'computer-codice'
        prove.route.params = { pcId, id: 'x' }
        const vista = await elenco()
        const righe = vista.findAll('[data-testid="talos-harness-row"]')
        expect(righe).toHaveLength(2)
        const pc = righe.find((r) => r.attributes('aria-current') === 'page')!
        const qui = righe.find((r) => !r.attributes('aria-current'))!
        expect(pc.text()).toContain('Studio Pro')
        expect(qui.text()).toContain(talosT('models.deviceCapacityTitle'))
        expect(pc.get('[data-testid="talos-harness-row-status-label"]').text()).toBe(talosT('harness.statusWaitingForYou'))
        expect(qui.get('[data-testid="talos-harness-row-status-label"]').text()).toBe(talosT('research.bucketOne.done'))
        for (const r of righe) {
            expect(r.get('time').attributes('datetime')).toBeTruthy()
            expect(r.get('time').text()).toBeTruthy()
            expect(r.text()).toContain('vetrina')
        }
        await pc.trigger('click')
        await qui.trigger('click')
        expect(prove.push.mock.calls).toEqual([
            [{ name: 'computer-codice', params: { pcId, id: 'x' } }],
            [{ name: 'codice-r4', params: { id: 'x' } }],
        ])
    })

    it('cerca nella colonna del tablet, conserva i conteggi e azzera senza cambiare il dettaglio', async () => {
        prove.route.name = 'codice-r4'
        prove.route.params = { id: 'x' }
        const vista = await elenco(true)
        await vista.get('[data-testid="talos-harness-search"]').setValue('VÉTRINA sconosciuta')
        expect(vista.findAll('[data-testid="talos-harness-row"]')).toHaveLength(0)
        expect(vista.get('[data-testid="talos-harness-filter-tutte"] small').text()).toBe('2')
        await vista.get('[data-testid="talos-harness-clear-filters"]').trigger('click')
        expect(vista.findAll('[data-testid="talos-harness-row"]')).toHaveLength(2)
        await vista.get('[data-testid="talos-harness-filter-aspettano-te"]').trigger('click')
        expect(vista.findAll('[data-testid="talos-harness-row"]')).toHaveLength(1)
        expect(vista.get('[data-testid="talos-harness-row"]').text()).toContain('Studio Pro')
        expect(prove.push).not.toHaveBeenCalled()
        expect(prove.replace).not.toHaveBeenCalled()
    })

    it('sul tablet il cambio di PC ripristina Tutte e Nuova propone la cartella su quel PC', async () => {
        prove.route.name = 'codice-r4'
        prove.route.params = { id: 'x' }
        prove.cartelle.mockResolvedValueOnce({ ok: true, cartelle: [libera] })
        const vista = await elenco(true)
        await vista.get('[data-testid="talos-harness-filter-concluse"]').trigger('click')
        await vista.get('[data-testid="talos-codice-dove"]').trigger('click')
        await vista.get('[data-testid="talos-codice-dove-pc-studio-pro"]').trigger('click')
        expect(vista.get('[data-testid="talos-harness-filter-tutte"]').attributes('aria-checked')).toBe('true')
        expect(vista.get('[data-testid="talos-harness-filter-tutte"] small').text()).toBe('1')
        expect(vista.get('[data-testid="talos-harness-new"]').attributes('aria-label')).toContain('Studio Pro')
        await vista.get('[data-testid="talos-harness-new"]').trigger('click')
        await flushPromises()
        expect(prove.cartelle).toHaveBeenCalledWith(pcId)
        expect(prove.push).not.toHaveBeenCalled()
        expect(prove.replace).not.toHaveBeenCalled()
    })

    it('permette di rileggere il solo elenco locale dopo un errore R4', async () => {
        prove.elenco.mockRejectedValueOnce(new Error('TALOS_R4_IRRAGGIUNGIBILE'))
        const vista = await elenco()
        expect(vista.find('[data-testid="talos-harness-list-error"]').exists()).toBe(true)
        await vista.get('[data-testid="talos-harness-list-retry"]').trigger('click')
        await flushPromises()
        expect(prove.elenco).toHaveBeenCalledTimes(2)
        expect(prove.riepilogo).toHaveBeenCalledTimes(1)
        expect(vista.find('[data-testid="talos-harness-list-error"]').exists()).toBe(false)
        expect(vista.findAll('[data-testid="talos-harness-row"]')).toHaveLength(2)
    })
})

describe('B12 · Cartelle sul computer', () => {
    it('sposta fuoco e selezione insieme saltando il blocco e apre solo su conferma', async () => {
        const { foglio, dialogo } = await cartelle([libera, bloccata, primaVolta])
        const [prima, ultima] = dialogo.findAll('[data-testid="talos-computer-folder"]')
        expect(prima!.attributes('aria-checked')).toBe('true')
        expect(ultima!.find('[data-testid="talos-computer-folder-first-time"]').exists()).toBe(true)
        ;(prima!.element as HTMLButtonElement).focus()
        await prima!.trigger('keydown', { key: 'ArrowDown' })
        await flushPromises()
        expect(document.activeElement).toBe(ultima!.element)
        expect(ultima!.attributes('aria-checked')).toBe('true')
        expect(prima!.attributes('tabindex')).toBe('-1')
        await ultima!.trigger('keydown', { key: 'Home' })
        await flushPromises()
        expect(document.activeElement).toBe(prima!.element)
        await prima!.trigger('keydown', { key: 'End' })
        await flushPromises()
        expect(ultima!.attributes('tabindex')).toBe('0')
        expect(prove.push).not.toHaveBeenCalled()
        const apri = dialogo.get('[data-testid="talos-computer-open-session"]')
        expect(apri.text()).toContain(talosT('computer.openDraft'))
        await apri.trigger('click')
        expect(prove.push).toHaveBeenCalledWith({ name: 'computer-codice', params: { pcId }, query: { cartella: 'c' } })
        expect(foglio.emitted('chiudi')).toHaveLength(1)
    })

    it('distingue autorizzazione, utilizzo recente e cartelle omonime', async () => {
        const { foglio, dialogo } = await cartelle([libera, bloccata, primaVolta])
        const prima = dialogo.get('[data-testid="talos-computer-folder"]')
        expect(prima.text()).toContain(talosT('computer.folderAllowed'))
        expect(prima.text()).not.toContain(talosT('computer.recentFolder'))
        expect(dialogo.get('[data-testid="talos-computer-folder-blocked"]').attributes('aria-disabled')).toBe('true')
        expect(dialogo.get('[data-testid="talos-computer-folder-first-time"]').text()).toBe(talosT('computer.consent.firstTime'))
        foglio.unmount()
        const { dialogo: unica } = await cartelle([libera])
        expect(unica.get('[data-testid="talos-computer-folder"]').text()).toContain(talosT('computer.recentFolder'))
    })

    it.each([[], [bloccata]].map((righe) => ({ righe })))('può aggiornare le cartelle vuote o tutte bloccate senza selezioni implicite ($righe.length)', async ({ righe }) => {
        const { dialogo } = await cartelle(righe)
        expect(dialogo.find('[role="radio"][aria-checked="true"]').exists()).toBe(false)
        expect(dialogo.find('[data-testid="talos-computer-folders-cancel"]').exists()).toBe(true)
        prove.cartelle.mockResolvedValueOnce({ ok: true, cartelle: [libera] })
        const aggiorna = dialogo.get('[data-testid="talos-computer-folders-retry"]')
        ;(aggiorna.element as HTMLButtonElement).focus()
        await aggiorna.trigger('click')
        await flushPromises()
        expect(prove.cartelle).toHaveBeenCalledTimes(2)
        expect(document.activeElement).toBe(dialogo.get('[data-testid="talos-computer-folder"]').element)
        expect(dialogo.get('[data-testid="talos-computer-folder"]').attributes('aria-checked')).toBe('true')
        expect(prove.push).not.toHaveBeenCalled()
    })
})
