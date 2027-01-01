// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import TalosBootLogo from '@/components/brand/TalosBootLogo.vue'
import { applyTalosTheme, readRememberedTalosTheme, TALOS_MOBILE_THEME_KEY, TALOS_MOBILE_THEME_MIRROR_KEY } from '@/stores/theme'

/*
 * Owner 30/12/2026: «c'è uno schermo grigio vuoto all'inizio, dovrebbe fare in modo che l'animazione parta subito».
 * L'intro sta in index.html e parte da un file suo, prima dell'app: qui si prova quel giro sul documento VERO.
 */
const play = vi.hoisted(() => vi.fn())
vi.mock('../../../src/assets/intro/player.js', () => ({ play }))
enableAutoUnmount(afterEach)

const leggi = (file: string): string => readFileSync(resolve(process.cwd(), file), 'utf8')
const corpo = /<body>([\s\S]*)<\/body>/u.exec(leggi('index.html'))![1].replace(/<script[\s\S]*?<\/script>/gu, '')
const segno = (): HTMLElement | null => document.getElementById('talos-avvio')

async function apri(): Promise<void> {
    vi.resetModules()
    await import('@/avvio/intro')
}

describe('l’intro parte con la pagina, prima dell’app', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('dark'), media: q }))
        localStorage.clear()
        document.body.innerHTML = corpo
    })
    afterEach(() => {
        window.__talosAvvio?.togli()
        Reflect.deleteProperty(window, 'TalosSonoLaBarra')
        vi.unstubAllGlobals()
        vi.useRealTimers()
    })

    it('il logo e il nome sono già nella pagina, senza aspettare nessuno script', () => {
        expect(segno()?.getAttribute('role')).toBe('status')
        expect(segno()?.querySelector('[data-talos-glyph] img')).toBeTruthy()
        expect(segno()?.textContent).toContain('TALOS')
    })

    it('schermata di Android, velo e primo fotogramma della pagina hanno il tema scelto nell’app', () => {
        const nativo = 'android/app/src/main'
        const principale = leggi(`${nativo}/java/ai/talos/MainActivity.java`)
        const stili = leggi(`${nativo}/res/values/styles.xml`)
        // il lato nativo legge la scelta dove la scrive la pagina
        expect(leggi(`${nativo}/java/ai/talos/TalosTemaAvvio.java`)).toContain(`CHIAVE = "${TALOS_MOBILE_THEME_KEY}"`)
        expect(principale).toContain('setSplashScreenTheme(stile)')
        // Android ricorda lo stile per nome fra una versione e l'altra: se cambia, l'avvio torna a lampeggiare
        for (const nome of ['SplashChiaro', 'SplashScuro']) {
            expect(principale).toContain(`R.style.AppTheme_${nome}`)
            expect(stili).toContain(`<style name="AppTheme.${nome}"`)
        }
        // e la pagina non disegna niente prima che l'intro abbia messo i colori ricordati
        expect(leggi('vite.config.ts')).toContain('<script type="module" async blocking="render" crossorigin')
    })

    it('dura tutta, resta finché l’app non c’è, e se ne va una volta sola senza una seconda intro', async () => {
        await apri()
        await vi.advanceTimersByTimeAsync(5000)
        expect(segno()?.dataset.leaving).toBe('false') // intro finita, app non ancora montata: il logo resta
        const app = mount(TalosBootLogo, { attachTo: document.body })
        expect(document.querySelectorAll('[data-testid="talos-boot-logo"]')).toHaveLength(1)
        await vi.advanceTimersByTimeAsync(0)
        expect(segno()?.dataset.leaving).toBe('true')
        expect(app.emitted('done')).toBeUndefined()
        await vi.advanceTimersByTimeAsync(120)
        expect(segno()).toBeNull()
        expect(app.emitted('done')).toHaveLength(1)
    })

    it('con l’app pronta subito, l’intro si vede comunque intera', async () => {
        await apri()
        const app = mount(TalosBootLogo, { attachTo: document.body })
        await vi.advanceTimersByTimeAsync(1900)
        expect(segno()?.dataset.leaving).toBe('false')
        await vi.advanceTimersByTimeAsync(400)
        expect(app.emitted('done')).toHaveLength(1)
    })

    it('comincia come la schermata di Android e dal secondo fotogramma va al suo posto', async () => {
        const pagina = leggi('index.html')
        expect(pagina).toContain('transform: translate(-50%, calc(-50% + 27px)) scale(0.78);')
        expect(pagina).toMatch(/#talos-avvio\[data-parte\] \[data-talos-glyph\] \{ transform: translate\(-50%, -50%\); \}/u)
        const fotogrammi: FrameRequestCallback[] = []
        vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => fotogrammi.push(f))
        await apri()
        expect(segno()?.dataset.parte).toBeUndefined()
        fotogrammi.shift()?.(0)
        expect(segno()?.dataset.parte).toBeUndefined()
        while (fotogrammi.length && segno()?.dataset.parte === undefined) fotogrammi.shift()?.(16)
        expect(segno()?.dataset.parte).toBe('')
    })

    it('se il disegno animato non parte, resta il logo fermo per la stessa durata', async () => {
        play.mockImplementationOnce(() => { throw new Error('Canvas unavailable') })
        await apri()
        const app = mount(TalosBootLogo, { attachTo: document.body })
        await vi.advanceTimersByTimeAsync(2079)
        expect(segno()?.dataset.leaving).toBe('false')
        await vi.advanceTimersByTimeAsync(121)
        expect(app.emitted('done')).toHaveLength(1)
    })

    it('se il file dell’intro non è partito, il logo non resta davanti all’app', async () => {
        const app = mount(TalosBootLogo, { attachTo: document.body })
        await vi.advanceTimersByTimeAsync(200)
        expect(segno()).toBeNull()
        expect(app.emitted('done')).toHaveLength(1)
    })

    it.each([100, 2100])('se l’app si smonta a %i ms non resta niente in moto', async (quando) => {
        await apri()
        const app = mount(TalosBootLogo, { attachTo: document.body })
        await vi.advanceTimersByTimeAsync(quando)
        app.unmount()
        expect(vi.getTimerCount()).toBe(0)
        expect(segno()).toBeNull()
        await vi.advanceTimersByTimeAsync(5000)
        expect(app.emitted('done')).toBeUndefined()
    })

    it('nella barra sopra le altre app non si vede', async () => {
        Object.assign(window, { TalosSonoLaBarra: {} })
        await apri()
        expect(segno()).toBeNull()
        expect(window.__talosAvvio).toBeUndefined()
    })

    it('usa i colori dell’ultima volta, e quelli di serie se il telefono è cambiato', async () => {
        const ricordo = { theme: 'noir', mode: 'system', scuro: true, fondo: '#101112', accento: '#abcdef', testo: 'red;}body{display:none' }
        localStorage.setItem(TALOS_MOBILE_THEME_MIRROR_KEY, JSON.stringify(ricordo))
        await apri()
        expect(segno()?.style.getPropertyValue('--avvio-fondo')).toBe('#101112')
        expect(segno()?.style.getPropertyValue('--avvio-testo')).toBe('') // non è un colore
        window.__talosAvvio?.togli()

        document.body.innerHTML = corpo
        localStorage.setItem(TALOS_MOBILE_THEME_MIRROR_KEY, JSON.stringify({ ...ricordo, scuro: false }))
        await apri()
        expect(segno()?.style.getPropertyValue('--avvio-fondo')).toBe('')
    })

    it('il tema ricordato torna uguale, e un ricordo rotto vale come nessuno', () => {
        localStorage.setItem(TALOS_MOBILE_THEME_MIRROR_KEY, JSON.stringify({ theme: 'noir', mode: 'dark', calm_migrated: true }))
        expect(readRememberedTalosTheme()).toEqual({ theme: 'noir', mode: 'dark' })
        localStorage.setItem(TALOS_MOBILE_THEME_MIRROR_KEY, '{rotto')
        expect(readRememberedTalosTheme().mode).toBe('system')
        applyTalosTheme('noir', 'dark')
        // i colori che l'intro ricorda esistono davvero con questi nomi, e in una forma che accetta
        for (const nome of ['--talos-background', '--talos-accent', '--talos-text']) {
            expect(document.documentElement.style.getPropertyValue(nome).trim()).toMatch(/^(#[\da-f]{3,8}|(rgb|hsl|oklch|color-mix|color)\()/iu)
        }
    })
})

describe('«Provider e accessi» scorre (owner 30/12/2026: «la pagina non scorre»)', () => {
    it('la pagina non è un secondo contenitore che scorre dentro il foglio', () => {
        const regola = /\.provider-page\s*\{([^}]*)\}/u.exec(leggi('src/components/talos/models/modelProviders.css'))![1]
        expect(regola).not.toMatch(/overflow|overscroll|(?<!-)height:\s*100%/u)
    })
})
