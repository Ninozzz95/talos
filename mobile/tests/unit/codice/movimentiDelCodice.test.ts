// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref, Transition } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { __resetTalosOverlayBackForTests } from '@/composables/useTalosOverlayBack'
import { TALOS_CALM_SPECS } from '@/composables/useTalosCalmMotion'
import { apriPiega, chiudiPiega, entraRighe, useTalosCarteVive } from '@/composables/talosMovimenti'
import { useTalosPannelloLaterale } from '@/composables/useTalosPannelloLaterale'
import TalosCodiceR4Pannello from '@/components/codice/TalosCodiceR4Pannello.vue'
import TalosTabletSidebar from '@/components/shell/TalosTabletSidebar.vue'
import { creaPannelloR4 } from '@/lib/harness/r4/pannelloR4'

/*
 * ⛔ Owner 30/12/2026: «nella sezione codice la sidebar non ha transizioni, anche tutti gli elementi all'interno dello schermo sono
 * senza animazioni […] si deve allineare questa al resto dell'applicazione». jsdom non ha né misure né `Element.animate`: qui sono
 * finti e si guarda CHE COSA parte, da dove, e che chi esce non resti appeso.
 */
interface Corsa { el: Element; pose: Keyframe[]; ms: number; fine: () => void; viva: boolean; progresso: number }
let corse: Corsa[] = []
const di = (el: Element | null | undefined) => corse.filter((c) => c.el === el)
const vive = (el: Element | null | undefined) => di(el).filter((c) => c.viva)
const vera = Element.prototype.animate

function conAnimate(): void {
    Element.prototype.animate = function (this: Element, pose: unknown, opzioni: unknown) {
        let ok!: (v?: unknown) => void
        let no!: (e: unknown) => void
        const finished = new Promise((a, b) => { ok = a; no = b })
        finished.catch(() => undefined)
        const corsa: Corsa = {
            el: this, pose: pose as Keyframe[], ms: (opzioni as KeyframeAnimationOptions).duration as number, viva: true, progresso: 0,
            fine: () => { corsa.viva = false; ok() },
        }
        corse.push(corsa)
        return {
            finished,
            cancel: () => { if (corsa.viva) { corsa.viva = false; no(new Error('annullata')) } },
            effect: { getComputedTiming: () => ({ progress: corsa.progresso }) },
        }
    } as never
}
function movimentoRidotto(si: boolean): void {
    vi.stubGlobal('matchMedia', (q: string) => ({
        matches: si && q.includes('reduce'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined,
    }))
}
const rettangolo = (left: number, width: number) => ({ left, width, right: left + width, top: 0, bottom: 100, height: 100, x: left, y: 0 }) as DOMRect
const misura = (el: Element, r: () => DOMRect) => { el.getBoundingClientRect = r }

beforeEach(() => { corse = []; movimentoRidotto(false); conAnimate() })
afterEach(() => {
    Element.prototype.animate = vera
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
    __resetTalosOverlayBackForTests()
})
const global = { stubs: { transition: false } }

describe('MOTO — il pannello di destra (Contesto, File, Agenti)', () => {
    /** Una riga di 1.000 px: la conversazione al centro di ciò che il pannello (352 px) le lascia. */
    function monta(apertoSubito = false) {
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(352)
        const aperto = ref(apertoSubito)
        const sessione = ref('a')
        const w = mount(defineComponent({
            setup() {
                const riga = ref<HTMLElement | null>(null)
                const { entra, esce } = useTalosPannelloLaterale(aperto, riga)
                return () => h('div', { ref: riga }, [
                    h('div', { 'data-talos-segue-il-centro': '' }, sessione.value),
                    h(Transition, { css: false, onEnter: entra, onLeave: esce }, () =>
                        (aperto.value ? h('aside', { 'data-talos-pannello-laterale': '' }, [h('button', 'x')]) : null)),
                ])
            },
        }), { attachTo: document.body, global })
        const riga = w.element as HTMLElement
        const centro = riga.querySelector('[data-talos-segue-il-centro]')!
        misura(riga, () => rettangolo(0, 1000))
        // chi esce è fuori dal flusso: la conversazione riprende subito tutta la riga
        misura(centro, () => {
            const lato = riga.querySelector<HTMLElement>('aside')
            return rettangolo(0, lato && lato.style.position !== 'absolute' ? 648 : 1000)
        })
        const lati = () => [...riga.querySelectorAll<HTMLElement>('aside')]
        return { w, aperto, sessione, riga, centro, lati }
    }

    it('MOTO-01 si apre entrando da destra col tempo dei fogli, e la conversazione scivola senza cambiare misura', async () => {
        const { w, aperto, riga, centro, lati } = monta()
        aperto.value = true
        await flushPromises()
        const [entrata] = vive(lati()[0])
        expect(entrata.pose).toEqual([{ transform: 'translateX(352px)' }, { transform: 'translateX(0px)' }])
        expect(entrata.ms).toBe(TALOS_CALM_SPECS.sheet.ms)
        expect(vive(centro)[0].pose[0]).toEqual({ transform: 'translateX(176px)' })
        // solo trasformazioni: animare la larghezza manderebbe a capo la storia a ogni fotogramma
        for (const c of corse) for (const p of c.pose) expect(Object.keys(p)).toEqual(['transform'])
        entrata.fine()
        await flushPromises()
        expect(vive(centro)).toHaveLength(0)
        expect(lati()[0].getAttribute('style') ?? '').toBe('')
        expect(riga.getAttribute('style') ?? '').toBe('')
        w.unmount()
    })

    it('MOTO-02 si chiude scivolando via: fuori dal flusso, senza tocchi né lettore di schermo, e alla fine non c’è più', async () => {
        const { w, aperto, riga, lati } = monta(true)
        aperto.value = false
        await flushPromises()
        const uscente = lati()[0]
        misura(uscente, () => rettangolo(648, 352))
        expect(uscente.style.position).toBe('absolute')
        expect(uscente.hasAttribute('inert')).toBe(true)
        expect(uscente.getAttribute('aria-hidden')).toBe('true')
        const [uscita] = vive(uscente)
        expect(uscita.pose[1]).toEqual({ transform: 'translateX(352px)' })
        expect(uscita.ms).toBe(TALOS_CALM_SPECS['sheet-exit'].ms)
        uscita.fine()
        await flushPromises()
        expect(lati()).toHaveLength(0)
        expect(riga.getAttribute('style') ?? '').toBe('')
        w.unmount()
    })

    it('MOTO-03 riaperto a metà uscita riparte da dove si vede, e di pannelli ne resta uno solo', async () => {
        const { w, aperto, riga, lati } = monta(true)
        aperto.value = false
        await flushPromises()
        // a metà strada: se ne vedono 100 px
        misura(lati()[0], () => rettangolo(900, 352))
        aperto.value = true
        await flushPromises()
        expect(lati()).toHaveLength(1)
        expect(lati()[0].hasAttribute('inert')).toBe(false)
        const [entrata] = vive(lati()[0])
        expect(entrata.pose[0]).toEqual({ transform: 'translateX(252px)' })
        entrata.fine()
        await flushPromises()
        expect(lati()).toHaveLength(1)
        expect(corse.filter((c) => c.viva)).toHaveLength(0)
        expect(riga.getAttribute('style') ?? '').toBe('')
        w.unmount()
    })

    it('MOTO-04 già aperto al primo disegno e cambio di sessione: niente entrata', async () => {
        const { w, sessione, lati } = monta(true)
        await flushPromises()
        sessione.value = 'b'
        await flushPromises()
        expect(lati()).toHaveLength(1)
        expect(corse).toHaveLength(0)
        w.unmount()
    })

    it.each([['movimento ridotto', () => movimentoRidotto(true)], ['senza Element.animate', () => { delete (Element.prototype as { animate?: unknown }).animate }]])(
        'MOTO-05 %s: apre e chiude subito, senza residui', async (_nome, prepara) => {
            prepara()
            const { w, aperto, riga, lati } = monta()
            aperto.value = true
            await flushPromises()
            expect(lati()).toHaveLength(1)
            aperto.value = false
            await flushPromises()
            expect(lati()).toHaveLength(0)
            expect(corse).toHaveLength(0)
            expect(riga.getAttribute('style') ?? '').toBe('')
            w.unmount()
        })
})

describe('MOTO — le schede del pannello', () => {
    it('MOTO-06 cambiando scheda il segno scivola e il contenuto nuovo entra; al primo disegno tutto fermo', async () => {
        const w = mount(TalosCodiceR4Pannello, { attachTo: document.body, global, props: {
            pannello: creaPannelloR4(), caricaPolitica: async () => null, caricaCache: async () => null, giriFiniti: 0, azioneProcesso: vi.fn(),
            caricaRisorse: vi.fn(async () => null), caricaSessioni: vi.fn(async () => []), caricaFigli: vi.fn(async () => []), sessioneId: 'r',
        } as never })
        await flushPromises()
        expect(corse).toHaveLength(0)
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            return this.closest('[data-scheda="agenti"]') ? rettangolo(200, 80) : rettangolo(0, 80)
        })
        // la misura di partenza la prende il cambio: prima si va su una scheda, poi sull'altra
        await w.get('[data-scheda="agenti"]').trigger('click')
        await flushPromises()
        const segno = w.get('[data-scheda="agenti"] [data-talos-indicator]').element
        expect(w.findAll('[data-talos-indicator]')).toHaveLength(1)
        expect(di(segno)[0].ms).toBe(TALOS_CALM_SPECS.indicator.ms)
        const contenuto = corse.find((c) => c.pose[0].opacity === 0.25)
        expect(contenuto?.ms).toBe(TALOS_CALM_SPECS.panel.ms)
        w.unmount()
    })
})

describe('MOTO — la colonna di sinistra (le sessioni)', () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { template: '<div />' } }] })
    const APERTA = 320
    const STRETTA = 56

    async function monta(chiusaSubito = false) {
        const chiusa = ref(chiusaSubito)
        const larga = ref(APERTA)
        const w = mount(defineComponent({
            setup: () => () => h('div', [
                h(TalosTabletSidebar, {
                    width: chiusa.value ? STRETTA : larga.value, variant: 'harness', collapsed: chiusa.value,
                    onToggleCollapsed: () => { chiusa.value = !chiusa.value },
                } as never),
                h('div', { 'data-talos-accanto-alla-barra': '', style: 'left: var(--talos-tablet-rail, 0px)' }, [
                    ...['freccia', 'titolo', 'segno'].map((id) => h('i', { id, 'data-talos-segue-la-barra': '' })),
                    h('div', { 'data-testid': 'mobile-screen-body' }, [h('div', { 'data-talos-segue-il-centro': '' })]),
                ]),
            ]),
        }), { attachTo: document.body, global: { plugins: [router], stubs: {
            transition: false, ChatsScreen: { template: '<div />' }, HarnessScreen: { template: '<div data-testid="elenco" />' },
            TalosMobileNotificationBell: true, TalosMobileDownloadRing: true,
        } } })
        await flushPromises()
        const barra = w.get('[data-testid="talos-tablet-sidebar"]').element as HTMLElement
        const tenda = w.get('[data-talos-accanto-alla-barra]').element as HTMLElement
        misura(barra, () => rettangolo(0, Number.parseFloat(barra.style.width)))
        misura(document.getElementById('freccia')!, () => rettangolo(Number.parseFloat(barra.style.width) + 8, 44))
        misura(w.get('[data-talos-segue-il-centro]').element, () => { const x = Number.parseFloat(barra.style.width); return rettangolo(x, 1200 - x) })
        const premi = async () => {
            await w.get('[data-testid="talos-tablet-harness-toggle"]').trigger('click')
            await flushPromises()
        }
        return { w, chiusa, larga, barra, tenda, premi, elenchi: () => w.findAll('[data-testid="elenco"]') }
    }

    it('MOTO-07 si chiude: il Codice la copre, le sessioni restano spente sotto e poi se ne vanno', async () => {
        const { w, barra, tenda, premi, elenchi } = await monta()
        await premi()
        const [corsa] = vive(tenda)
        expect(corsa.pose).toEqual([{ clipPath: `inset(0px 0px 0px ${APERTA - STRETTA}px)` }, { clipPath: 'inset(0px 0px 0px 0px)' }])
        expect(corsa.ms).toBe(TALOS_CALM_SPECS['sheet-exit'].ms)
        // la testata scivola tutta insieme: niente titolo che passa sopra la freccia
        for (const id of ['freccia', 'titolo', 'segno']) {
            expect(vive(document.getElementById(id)).map((c) => c.pose[0].transform)).toEqual([`translateX(${APERTA - STRETTA}px)`])
        }
        expect(elenchi()).toHaveLength(1)
        expect(elenchi()[0].attributes('inert')).toBeDefined()
        corsa.fine()
        await flushPromises()
        expect(elenchi()).toHaveLength(0)
        expect(barra.style.width).toBe(`${STRETTA}px`)
        expect(barra.style.marginRight).toBe('')
        expect(corse.filter((c) => c.viva)).toHaveLength(0)
        w.unmount()
    })

    it('MOTO-08 si apre: il Codice si ritira e scopre le sessioni; a metà uscita riparte da lì', async () => {
        const { w, barra, tenda, premi, elenchi } = await monta()
        await premi()
        vive(tenda)[0].progresso = 0.5
        await premi()
        const [apre] = vive(tenda)
        // a metà fra 320 e 56 il bordo è a 188: ne restano 132 da scoprire
        expect(apre.pose).toEqual([{ clipPath: 'inset(0px 0px 0px 0px)' }, { clipPath: 'inset(0px 0px 0px 132px)' }])
        expect(apre.ms).toBe(TALOS_CALM_SPECS.sheet.ms)
        expect(elenchi()).toHaveLength(1)
        expect(elenchi()[0].attributes('inert')).toBeUndefined()
        apre.fine()
        await flushPromises()
        expect(barra.style.width).toBe(`${APERTA}px`)
        expect(tenda.style.left).toBe('var(--talos-tablet-rail, 0px)')
        w.unmount()
    })

    it('MOTO-09 trascinare il bordo e chiudere senza il tocco (impostazioni all’avvio) restano immediati', async () => {
        const { w, chiusa, larga, barra, elenchi } = await monta()
        for (const x of [330, 350, 300]) { larga.value = x; await flushPromises() }
        expect(barra.style.width).toBe('300px')
        chiusa.value = true
        await flushPromises()
        expect(elenchi()).toHaveLength(0)
        expect(corse).toHaveLength(0)
        w.unmount()
    })

    it('MOTO-10 con movimento ridotto il pulsante chiude e apre subito', async () => {
        movimentoRidotto(true)
        const { w, barra, premi, elenchi } = await monta()
        await premi()
        expect(elenchi()).toHaveLength(0)
        expect(barra.style.width).toBe(`${STRETTA}px`)
        await premi()
        expect(elenchi()).toHaveLength(1)
        expect(corse).toHaveLength(0)
        w.unmount()
    })
})

describe('MOTO — carte, pieghe e righe', () => {
    it('MOTO-11 una carta arriva e se ne va come le righe dell’app; spenta (sessione che si apre) non si muove', async () => {
        const c = ref(false)
        const acceso = ref(true)
        const w = mount(defineComponent({ setup() {
            const { entra, esce } = useTalosCarteVive([acceso], () => acceso.value)
            return () => h('div', [h(Transition, { css: false, onEnter: entra, onLeave: esce }, () => (c.value ? h('p', { id: 'carta' }, 'x') : null))])
        } }), { attachTo: document.body, global })
        await flushPromises()
        vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(w.element)
        const carta = () => document.getElementById('carta')
        c.value = true
        await flushPromises()
        expect(vive(carta())[0].ms).toBe(TALOS_CALM_SPECS.row.ms)
        vive(carta())[0].fine()
        await flushPromises()
        c.value = false
        await flushPromises()
        expect(carta()!.hasAttribute('inert')).toBe(true)
        expect(vive(carta())[0].ms).toBe(TALOS_CALM_SPECS['menu-exit'].ms)
        vive(carta())[0].fine()
        await flushPromises()
        expect(carta()).toBeNull()
        const quante = corse.length
        acceso.value = false
        await nextTick()
        c.value = true
        await flushPromises()
        c.value = false
        await flushPromises()
        expect(carta()).toBeNull()
        expect(corse).toHaveLength(quante)
        w.unmount()
    })

    it('MOTO-12 una piega si apre e si chiude in altezza, e richiusa a metà riparte da metà', async () => {
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120)
        const c = ref(false)
        const w = mount(defineComponent({ setup: () => () => h('div', [
            h(Transition, { css: false, onEnter: apriPiega, onLeave: chiudiPiega }, () => (c.value ? h('ul', 'x') : null)),
        ]) }), { attachTo: document.body, global })
        c.value = true
        await flushPromises()
        const lista = w.element.querySelector('ul')
        expect(vive(lista)[0].pose.map((p) => p.height)).toEqual(['0px', '120px'])
        expect(vive(lista)[0].ms).toBe(TALOS_CALM_SPECS.details.ms)
        vive(lista)[0].progresso = 0.5
        c.value = false
        await flushPromises()
        expect(vive(lista)[0].pose.map((p) => p.height)).toEqual(['60px', '0px'])
        vive(lista)[0].fine()
        await flushPromises()
        expect(w.element.querySelector('ul')).toBeNull()
        w.unmount()
    })

    it('MOTO-13 le righe di una cartella: solo le prime, e nessuna con movimento ridotto', () => {
        const righe = Array.from({ length: 200 }, () => document.createElement('div'))
        entraRighe(righe)
        expect(corse.length).toBeGreaterThan(0)
        expect(corse.length).toBeLessThan(40)
        const quante = corse.length
        movimentoRidotto(true)
        entraRighe(righe)
        expect(corse).toHaveLength(quante)
    })

    it('MOTO-14 le carte sono vive solo dopo che la sessione aperta è stata disegnata; un’altra sessione le rispegne', async () => {
        const sessione = ref('a')
        const pronta = ref(false)
        let carteVive = ref(false)
        const w = mount(defineComponent({ setup() { carteVive = useTalosCarteVive([sessione], () => pronta.value).vive; return () => h('p', sessione.value) } }))
        await flushPromises()
        expect(carteVive.value).toBe(false)
        pronta.value = true
        await flushPromises()
        expect(carteVive.value).toBe(true)
        sessione.value = 'b'
        pronta.value = false
        expect(carteVive.value).toBe(false)
        await flushPromises()
        expect(carteVive.value).toBe(false)
        w.unmount()
    })
})

describe('MOTO — la schermata usa davvero questi movimenti', () => {
    const schermata = readFileSync(resolve(__dirname, '../../../src/screens/CodiceR4Screen.vue'), 'utf8')
    it('MOTO-15 pannello, conversazione e carte del compositore sono agganciati, e niente resta con will-change', () => {
        expect(schermata).toMatch(/<Transition :css="false" @enter="entraPannelloLaterale" @leave="escePannelloLaterale">\s*<aside/)
        expect(schermata).toContain('data-talos-segue-il-centro')
        expect(schermata.match(/<Transition :css="false" @enter="cartaEntra" @leave="cartaEsce">/g)).toHaveLength(11)
        const testata = readFileSync(resolve(__dirname, '../../../src/components/codice/TalosCodiceR4Header.vue'), 'utf8')
        expect(testata.match(/data-talos-segue-la-barra/g)).toHaveLength(3)
        expect(schermata).not.toContain('will-change')
    })
})
