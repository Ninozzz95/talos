// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createTalosI18n } from '@/i18n'
import { readFileSync } from 'node:fs'
import TalosCodiceR4Terminale from '@/components/codice/TalosCodiceR4Terminale.vue'
import { applicaBrowserTerminaleClassico } from '@/components/codice/browserTerminaleClassico'
import { applicaStileClassico } from '@/components/codice/stileClassico'
import { SCHEDE_MASSIME_R4 } from '@/lib/harness/r4/terminaleR4'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'

enableAutoUnmount(afterEach)
beforeEach(async () => {
    const { global } = await createTalosI18n()
    const previous = global.locale.value
    global.setLocaleMessage('it', TALOS_IT_MESSAGES)
    global.locale.value = 'it'
    return () => { global.locale.value = previous }
})

// Composable, parser dei messaggi e gestione delle schede sono quelli reali.
// Nessun processo viene avviato. Il ponte e il terminale sono locali alla prova.
vi.mock('@xterm/xterm', () => ({
    Terminal: class {
        modes = { applicationCursorKeysMode: false }
        dati: (testo: string) => void = () => {}
        onData(fn: (testo: string) => void) { this.dati = fn }
        input(testo: string) { this.dati(testo) }
        open() {}
        loadAddon() {}
        reset() {}
        write() {}
        focus() {}
        dispose() {}
    },
}))
vi.mock('@xterm/addon-fit', () => ({ FitAddon: class { fit() {} } }))

// Vitest non elabora il CSS di questa suite. Leggiamo il medesimo foglio dal disco.
vi.mock('@/components/codice/browserTerminaleClassico.css?inline', () => ({
    default: readFileSync('src/components/codice/browserTerminaleClassico.css', 'utf8'),
}))

async function apri(numero = 2) {
    // Il primo montaggio importa xterm in modo asincrono. Aspettiamo l'evento reale del ponte simulato.
    let segnalaApertura!: () => void
    const apertura = new Promise<void>(resolve => { segnalaApertura = resolve })
    const items = Array.from({ length: numero }, (_, n) => ({ terminalId: 's' + n, cartella: '/una/cartella' }))
    const eventi: Record<string, (evento: { id: string; json?: string }) => void> = {}
    const cliente = {
        richiesta: vi.fn(async () => ({ stato: 200, corpo: JSON.stringify({ data: { items } }) })),
        addListener: vi.fn(async (nome: string, fn: typeof eventi[string]) => {
            eventi[nome] = fn
            return { remove: async () => {} }
        }),
        apriTerminale: vi.fn(async () => { segnalaApertura() }), chiudiTerminale: vi.fn(async () => {}),
        scriviTerminale: vi.fn(async () => {}), ridimensionaTerminale: vi.fn(async () => {}),
    }
    const w = mount(TalosCodiceR4Terminale, { attachTo: document.body, props: { cliente, sessioneId: 'p' } })
    await apertura
    await flushPromises()
    expect(cliente.apriTerminale).toHaveBeenCalledTimes(1)
    const controllo = async (dato: object) => {
        eventi.r4TermControllo({ id: 'term-s0', json: JSON.stringify(dato) })
        await nextTick()
    }
    await controllo({ evento: 'agganciato', shell: 'sh' })
    return { cliente, w, controllo, eventi }
}

describe('B13 · Terminale della sessione R4', () => {
    it('misura con il carattere del tema e apre una sola volta anche se il font manca', async () => {
        const font = Object.getOwnPropertyDescriptor(document, 'fonts')
        const load = vi.fn(async () => { throw new Error('font non disponibile') })
        Object.defineProperty(document, 'fonts', { configurable: true, value: { load } })
        try {
            const { cliente } = await apri(1)
            expect(load).toHaveBeenCalledWith(expect.stringMatching(/^13px .+mono/i))
            expect(cliente.apriTerminale).toHaveBeenCalledTimes(1)
            expect(cliente.scriviTerminale).not.toHaveBeenCalled()
        } finally {
            if (font) Object.defineProperty(document, 'fonts', font)
            else Reflect.deleteProperty(document, 'fonts')
        }
    })
    it('distingue la chiusura della shell dal cambio di scheda e mantiene gli schermi', async () => {
        const { w, cliente } = await apri()
        const [prima, seconda] = w.findAll('[role=tab]')
        const pannello = w.findAll('[role=tabpanel]')[0]
        const chiudi = w.get('[data-testid=talos-codice-r4-terminale-chiudi-s0]')
        expect(chiudi.attributes('aria-label')).toContain(prima.text())
        expect(chiudi.attributes('title')).toMatch(/shell/i)
        await seconda.trigger('click')
        await vi.waitFor(() => expect(cliente.apriTerminale).toHaveBeenCalledTimes(2))
        await prima.trigger('click')
        expect(prima.attributes('aria-selected')).toBe('true')
        expect(w.findAll('[role=tabpanel]')[0].element).toBe(pannello.element)
        expect(cliente.chiudiTerminale).not.toHaveBeenCalled()
        expect(cliente.scriviTerminale).not.toHaveBeenCalled()
        expect(w.find('input').exists()).toBe(false)
    })
    it('segnala il limite raggiunto anche a vista e non apre una nona scheda', async () => {
        const { w, cliente } = await apri(SCHEDE_MASSIME_R4)
        const piu = w.get('[data-testid=talos-codice-r4-terminale-piu]')
        expect(piu.attributes('disabled')).toBeDefined()
        expect(w.text()).toContain(piu.attributes('aria-label'))
        expect(cliente.richiesta).toHaveBeenCalledTimes(1)
    })
    it('mantiene un solo ingresso Tab nella barra e muove il fuoco senza inviare sequenze', async () => {
        const { w, cliente } = await apri()
        const tasti = w.findAll('[role=toolbar] button')
        expect(tasti).toHaveLength(12)
        expect(tasti.filter(t => t.element.tabIndex === 0)).toHaveLength(1)
        await tasti[0].trigger('keydown', { key: 'ArrowLeft' })
        expect(document.activeElement).toBe(tasti[11].element)
        expect(tasti[11].element.tabIndex).toBe(0)
        await tasti[11].trigger('keydown', { key: 'Home' })
        expect(document.activeElement).toBe(tasti[0].element)
        await tasti[0].trigger('keydown', { key: 'ArrowRight' })
        expect(document.activeElement).toBe(tasti[1].element)
        expect(cliente.scriviTerminale).not.toHaveBeenCalled()
        await tasti[2].trigger('click')
        expect(tasti[2].attributes('aria-pressed')).toBe('true')
        await tasti[1].trigger('click')
        expect(tasti[2].attributes('aria-pressed')).toBe('false')
        expect(cliente.scriviTerminale).toHaveBeenCalledExactlyOnceWith({ id: 'term-s0', testo: '\t' })
    })
    it('separa disconnessione, ripresa e fine del processo senza duplicare il terminale', async () => {
        const { w, eventi, cliente, controllo } = await apri(1)
        const prima = w.get('[role=tabpanel]').element
        const ripresa = '[data-testid=talos-codice-r4-terminale-ricollega]'
        eventi.r4TermChiuso({ id: 'term-s0' })
        await nextTick()
        expect(w.get('[role=status]').text()).toMatch(/disconnessa|disconnected/i)
        expect(w.get('[role=toolbar] button').attributes('disabled')).toBeDefined()
        await w.get(ripresa).trigger('click')
        await flushPromises()
        expect(cliente.apriTerminale).toHaveBeenCalledTimes(2)
        await controllo({ evento: 'agganciato', ripreso: true, shell: 'sh' })
        expect(w.get('[role=status]').text()).toMatch(/ripresa|resumed/i)
        expect(w.get('[role=tabpanel]').element).toBe(prima)
        expect(w.get('[role=toolbar] button').attributes('disabled')).toBeUndefined()
        await controllo({ evento: 'uscita', codice: 0 })
        eventi.r4TermChiuso({ id: 'term-s0' })
        await nextTick()
        expect(w.find(ripresa).exists()).toBe(false)
        expect(w.get('[role=status]').text()).toMatch(/shell chiusa|shell closed/i)
        expect(w.get('[role=toolbar] button').attributes('disabled')).toBeDefined()
        expect(cliente.scriviTerminale).not.toHaveBeenCalled()
    })
    it('chiude soltanto su richiesta e restituisce il fuoco alla scheda rimasta oppure a Nuovo', async () => {
        const { w, cliente } = await apri()
        for (const id of ['s0', 's1']) {
            const pulsante = w.get('[data-testid=talos-codice-r4-terminale-chiudi-' + id + ']')
            ;(pulsante.element as HTMLElement).focus()
            await pulsante.trigger('click')
            await flushPromises()
            expect(cliente.richiesta).toHaveBeenCalledWith({ metodo: 'POST', percorso: '/api/v1/sessions/p/terminals/' + id + '/close', corpo: '{}' })
            const obiettivo = id === 's0' ? '[role=tab][aria-selected=true]' : '[data-testid=talos-codice-r4-terminale-nuova]'
            expect(document.activeElement).toBe(w.get(obiettivo).element)
        }
        expect(w.findAll('[role=tab]')).toHaveLength(0)
    })
    it('lasciare la vista stacca il ponte senza chiedere al server la chiusura della shell', async () => {
        const { w, cliente } = await apri(1)
        w.unmount()
        await flushPromises()
        expect(cliente.chiudiTerminale).toHaveBeenCalledExactlyOnceWith({ id: 'term-s0' })
        expect(cliente.richiesta).toHaveBeenCalledTimes(1)
    })
})

describe('B13 · Terminale e ultima pagina letta dal Codice classico', () => {
    it('limita il foglio allo Shadow DOM e preserva comandi, contenuti e nodi originali', async () => {
        const host = document.createElement('div')
        const root = host.attachShadow({ mode: 'open' })
        const pagina = new DOMParser().parseFromString(readFileSync('public/harness-ui/index.html', 'utf8'), 'text/html')
        root.append(...pagina.querySelectorAll('[data-view="terminal"], [data-view="browser"]'))
        const input = root.querySelector<HTMLInputElement>('[data-terminal-input]')!
        const testo = root.querySelector<HTMLElement>('.device-preview')!
        const indirizzo = root.querySelector<HTMLElement>('.browser-url')!
        input.value = 'pwd'
        testo.textContent = '<b>testo</b>'
        indirizzo.textContent = 'https://example.test/abc'
        applicaBrowserTerminaleClassico(root, 'Prima')
        expect(root.querySelector('style')).toBeNull()
        host.className = 'talos-embedded'
        for (const lingua of [TALOS_IT_MESSAGES, TALOS_EN_MESSAGES]) {
            applicaBrowserTerminaleClassico(root, lingua.harness.readOnlyPreview)
            expect(root.querySelector('.browser-bar')?.textContent).toContain(lingua.harness.readOnlyPreview)
        }
        expect(root.querySelectorAll('style')).toHaveLength(1)
        const css = root.querySelector('style')!.textContent
        expect(css).toContain(':host(.talos-embedded)')
        expect(css).toContain('.browser-real-output')
        expect(css).toContain('.terminal-window')
        expect(css).toContain('.terminal-composer-send')
        expect(css).toContain('48px')
        expect(css).toContain('prefers-reduced-motion')
        expect(root.querySelector('[data-terminal-input]')).toBe(input)
        expect(input.value).toBe('pwd')
        expect(root.querySelector('.device-preview')).toBe(testo)
        expect(testo.textContent).toBe('<b>testo</b>')
        expect(testo.querySelector('b')).toBeNull()
        expect(indirizzo.textContent).toBe('https://example.test/abc')
        expect(root.querySelector('[data-terminal-hint]')?.getAttribute('role')).toBe('status')
        expect(root.querySelectorAll('[data-browser-action][aria-disabled=true]')).toHaveLength(5)
        expect(root.querySelector('[data-view="browser"] input')).toBeNull()
    })
    it('lo stile classico porta con sé browser e terminale solo quando riceve l\'etichetta', () => {
        const host = document.createElement('div')
        host.className = 'talos-embedded'
        const root = host.attachShadow({ mode: 'open' })
        root.innerHTML = '<div data-view="browser"><div class="browser-bar"></div></div>'
        applicaStileClassico(root, 'PC')
        expect(root.querySelector('style[data-browser-terminale]')).toBeNull()
        applicaStileClassico(root, 'PC', 'Anteprima')
        applicaStileClassico(root, 'PC', 'Preview')
        expect(root.querySelectorAll('style[data-browser-terminale]')).toHaveLength(1)
        expect(root.querySelector('.browser-bar')?.textContent).toBe('Preview')
    })
})
