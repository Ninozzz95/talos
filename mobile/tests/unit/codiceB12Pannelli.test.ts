// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { markRaw, nextTick } from 'vue'
import TalosCodiceR4Revisione from '@/components/codice/TalosCodiceR4Revisione.vue'
import TalosCodiceR4Pannello from '@/components/codice/TalosCodiceR4Pannello.vue'
import TalosCodiceR4Terminale from '@/components/codice/TalosCodiceR4Terminale.vue'
import { creaPannelloR4, type FileR4 } from '@/lib/harness/r4/pannelloR4'
import { creaMemoriaPannelloR4 } from '@/lib/harness/r4/memoriaPannelloR4'
import { formattaRigheConNumeroR4 } from '@/lib/harness/r4/diffRigheR4'
import { SCHEDE_MASSIME_R4 } from '@/lib/harness/r4/terminaleR4'

// Solo lo schermo è sostituito. Le schede passano per il composable e il parser R4 reali.
vi.mock('@xterm/xterm', () => ({
    Terminal: class {
        loadAddon() {}
        open() {}
        onData() {}
        focus() {}
        dispose() {}
    },
}))
vi.mock('@xterm/addon-fit', () => ({ FitAddon: class { fit() {} } }))

enableAutoUnmount(afterEach)
afterEach(() => document.body.replaceChildren())

const file: FileR4[] = [
    { path: 'a/index.ts', aggiunte: 1, rimozioni: 1, code: formattaRigheConNumeroR4([['del', 'x'], ['add', '  const x = "<img>"']]) },
    { path: 'b/index.ts', aggiunte: 1, rimozioni: 0, code: formattaRigheConNumeroR4([['add', 'y']]) },
]
const revisione = (puoAprire: boolean) => mount(TalosCodiceR4Revisione, {
    attachTo: document.body, props: { file, ultimoFile: file[0].path, puoAprire },
})

function verificaRelazione(scheda: Element, contenuto: Element) {
    expect(scheda.id).toBeTruthy()
    expect(contenuto.id).toBeTruthy()
    expect(scheda.getAttribute('aria-controls')).toBe(contenuto.id)
    expect(contenuto.getAttribute('aria-labelledby')).toBe(scheda.id)
    expect(scheda.getAttribute('aria-selected')).toBe('true')
    expect(scheda.getAttribute('tabindex')).toBe('0')
}

describe('Codice R4 · revisione', () => {
    it('mantiene numeri, segni e codice letterali, associa il diff al file scelto anche da tastiera', async () => {
        const w = revisione(true)
        const righe = w.findAll('[data-tipo]')
        expect(righe.map(r => r.element.textContent)).toEqual(file[0].code!.map(r => r[1]))
        expect(w.find('img').exists()).toBe(false)
        const [prima, seconda] = w.findAll('[role="tab"]')
        await prima.trigger('keydown', { key: 'End' })
        await nextTick()
        expect(document.activeElement).toBe(seconda.element)
        const diff = w.get('[role="tabpanel"]')
        verificaRelazione(seconda.element, diff.element)
        expect(diff.attributes('tabindex')).toBe('0')
        await w.get('[data-azione="menu"]').trigger('click')
        await w.get('[data-azione="apri"]').trigger('click')
        expect(w.emitted('apri')).toEqual([[file[1].path]])
        await w.setProps({ file: [], ultimoFile: null })
        expect(w.find('[data-testid="talos-codice-r4-revisione-vuoto"]').exists()).toBe(true)
        expect(w.find('[role="tablist"]').exists()).toBe(false)
    })

    it('porta il fuoco nel menu, impedisce Apri quando indisponibile e con Esc torna al pulsante', async () => {
        const w = revisione(false)
        const pulsante = w.get('[data-azione="menu"]')
        await pulsante.trigger('click')
        await nextTick()
        const apri = w.get('[data-azione="apri"]')
        expect(apri.attributes('aria-disabled')).toBe('true')
        await apri.trigger('click')
        expect(w.emitted('apri')).toBeUndefined()
        expect(document.activeElement).toBe(apri.element)
        await apri.trigger('keydown', { key: 'ArrowDown' })
        const copia = w.get('[data-azione="copia-percorso"]')
        expect(document.activeElement).toBe(copia.element)
        await copia.trigger('keydown', { key: 'Escape' })
        expect(w.find('[role="menu"]').exists()).toBe(false)
        expect(document.activeElement).toBe(pulsante.element)
    })

    it('un tocco fuori su un punto che non prende il fuoco (relatedTarget null) chiude il menu e riporta il fuoco al pulsante', async () => {
        const w = revisione(true)
        const pulsante = w.get('[data-azione="menu"]')
        await pulsante.trigger('click')
        await nextTick()
        const apri = w.get('[data-azione="apri"]').element as HTMLElement
        expect(document.activeElement).toBe(apri)
        apri.blur() // what the browser does when the tap lands on plain text
        await nextTick()
        expect(w.find('[role="menu"]').exists()).toBe(false)
        expect(document.activeElement).toBe(pulsante.element)
    })

    it('⛔ verso contrario: passare da una voce all altra lascia il menu aperto, uscire su un altro controllo non gli ruba il fuoco', async () => {
        const w = revisione(true)
        await w.get('[data-azione="menu"]').trigger('click')
        await nextTick()
        ;(w.get('[data-azione="copia-percorso"]').element as HTMLElement).focus()
        await nextTick()
        expect(w.find('[role="menu"]').exists()).toBe(true)
        const altro = w.get('[role="tab"]').element as HTMLElement
        altro.focus()
        await nextTick()
        expect(w.find('[role="menu"]').exists()).toBe(false)
        expect(document.activeElement).toBe(altro)
    })
})

it('naviga nel pannello, conserva la scelta e mostra il limite della sessione PC', async () => {
    const memoria = markRaw(creaMemoriaPannelloR4())
    const w = mount(TalosCodiceR4Pannello, {
        attachTo: document.body,
        props: {
            pannello: creaPannelloR4(), memoria, giriFiniti: 0, sessioneId: 's', soloDalPc: 'PC',
            caricaPolitica: async () => null, caricaCache: async () => null, caricaRisorse: async () => null,
            caricaSessioni: async () => [], caricaFigli: async () => [], azioneProcesso: async () => ({ ok: true as const }),
        },
    })
    await flushPromises()
    const contesto = w.get('[data-scheda="contesto"]')
    const elenco = w.get('[data-scheda="file"]')
    await contesto.trigger('keydown', { key: 'ArrowRight' })
    await nextTick()
    expect(memoria.scheda.value).toBe('file')
    expect(contesto.attributes('tabindex')).toBe('-1')
    expect(document.activeElement).toBe(elenco.element)
    verificaRelazione(elenco.element, w.get('[role="tabpanel"]').element)
    expect(w.get('[data-testid="talos-codice-r4-file-solo-dal-pc"]').text()).toBeTruthy()
    await elenco.trigger('keydown', { key: 'End' })
    verificaRelazione(w.get('[data-scheda="consumo"]').element, w.get('[role="tabpanel"]').element)
})

function terminale(items: { terminalId: string }[]) {
    const cliente = {
        richiesta: vi.fn(async () => ({ stato: 200, corpo: JSON.stringify({ data: { items } }) })),
        addListener: async () => ({ remove: async () => {} }),
        apriTerminale: vi.fn(async () => {}), chiudiTerminale: vi.fn(async () => {}),
        scriviTerminale: vi.fn(async () => {}), ridimensionaTerminale: vi.fn(async () => {}),
    }
    return { cliente, w: mount(TalosCodiceR4Terminale, { attachTo: document.body, props: { cliente, sessioneId: 's' } }) }
}

describe('Codice R4 · terminale', () => {
    it('senza shell espone una sola azione di apertura e nessun elenco di schede vuoto', async () => {
        const { w, cliente } = terminale([])
        await flushPromises()
        expect(w.findAll('button')).toHaveLength(1)
        expect(w.find('[role="tablist"]').exists()).toBe(false)
        expect(cliente.apriTerminale).not.toHaveBeenCalled()
    })

    it('esplora le schede senza inviare tasti o aprire il ponte prima della conferma', async () => {
        const { w, cliente } = terminale([{ terminalId: 'a' }, { terminalId: 'b' }])
        await vi.waitFor(() => expect(cliente.apriTerminale).toHaveBeenCalledTimes(1), { timeout: 3000 })
        const [prima, seconda] = w.findAll('[role="tab"]')
        const schermi = w.findAll('[role="tabpanel"]')
        await prima.trigger('keydown', { key: 'ArrowLeft' })
        expect(document.activeElement).toBe(seconda.element)
        verificaRelazione(prima.element, schermi[0].element)
        expect(cliente.apriTerminale).toHaveBeenCalledTimes(1)
        await seconda.trigger('click')
        await vi.waitFor(() => expect(cliente.apriTerminale).toHaveBeenCalledTimes(2))
        verificaRelazione(seconda.element, schermi[1].element)
        expect(prima.attributes('tabindex')).toBe('-1')
        expect(w.get('[role="status"]').text()).toBeTruthy()
        expect(cliente.scriviTerminale).not.toHaveBeenCalled()
        expect(cliente.chiudiTerminale).not.toHaveBeenCalled()
    })

    it('mantiene il limite di schede e il funzionamento dei modificatori', async () => {
        const { w, cliente } = terminale(Array.from({ length: SCHEDE_MASSIME_R4 }, (_, i) => ({ terminalId: String(i) })))
        await vi.waitFor(() => expect(cliente.apriTerminale).toHaveBeenCalledTimes(1), { timeout: 3000 })
        const pulsante = w.get('[data-testid="talos-codice-r4-terminale-piu"]')
        expect(pulsante.attributes('disabled')).toBeDefined()
        expect(pulsante.attributes('aria-label')).toContain(String(SCHEDE_MASSIME_R4))
        const ctrl = w.get('[data-testid="talos-codice-r4-tasto-ctrl"]')
        await ctrl.trigger('click')
        expect(ctrl.attributes('aria-pressed')).toBe('true')
        await ctrl.trigger('click')
        expect(ctrl.attributes('aria-pressed')).toBe('false')
        expect(cliente.scriviTerminale).not.toHaveBeenCalled()
    })
})
