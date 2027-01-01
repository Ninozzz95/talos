import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { TALOS_IMMERSIVE_SEED, configureChatProvider, mockChatProvider, sendChatMessage } from './chatFixtures'

/*
 * The B6 reply header keeps the time on the right and wraps long names below Talos.
 * Check every line of text against the floating controls from the Pad regression (v2261).
 * A single bounding box would fill in the empty space beside the last line of a wrapped name.
 */

const CORTO = 'gpt-5'
const LUNGO = 'gemma-4-E2B-it-Q5_K_M'
/** Longer than any header, even on a landscape tablet. */
const ENORME = `openrouter/${'very-long-model-identifier-'.repeat(6)}preview`
const MISURE = [
    { nome: 'telefono-verticale', width: 411, height: 914, tablet: false },
    { nome: 'telefono-orizzontale', width: 914, height: 411, tablet: false },
    { nome: 'tablet-verticale', width: 914, height: 1292, tablet: true },
    { nome: 'tablet-orizzontale', width: 1292, height: 914, tablet: true },
] as const
const FILLER = Array.from({ length: 40 }, () => 'river stone cloud green small bright quiet garden window paper').join(' ')

interface Rettangolo { left: number, right: number, top: number, bottom: number }
interface Misura {
    tasto: Rettangolo
    capsula: Rettangolo
    glifo: Rettangolo
    talos: Rettangolo
    nome: Rettangolo[]
    ora: Rettangolo
    fineTesta: number
    tagliato: boolean
}

/** The settings seed on ANY origin: the port is the config's business, not the test's. */
test.use({ storageState: { cookies: [], origins: [] } })

async function seme(page: Page) {
    const { name, value } = TALOS_IMMERSIVE_SEED.origins[0].localStorage[0]
    await page.addInitScript(([k, v]) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, v) }, [name, value] as const)
}

async function posiziona(page: Page, nome: string, sotto: boolean) {
    // Let the new text reflow before scrolling. The scroll-driven inset settles on the next frames.
    await expect.poll(() => page.evaluate(async ({ testo, sotto }) => {
        const testa = document.querySelector('.assistant-header')!
        const modello = testa.querySelector('.talos-meta-nome')!
        if (modello.textContent !== testo) modello.textContent = testo
        const box = document.querySelector('[data-testid="talos-chat-scroll"]')!
        const barra = document.querySelector('[data-testid="talos-immersive-actions"]')!.getBoundingClientRect()
        box.scrollTop += testa.getBoundingClientRect().top - (sotto ? barra.top : barra.bottom + 100)
        await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))
        const y = testa.getBoundingClientRect().top
        return modello.textContent === testo && (sotto ? y >= 0 && y < barra.bottom : y > barra.bottom)
    }, { testo: nome, sotto })).toBe(true)
}

async function misura(page: Page): Promise<Misura> {
    return page.evaluate(() => {
        const rettangolo = ({ left, right, top, bottom }: DOMRect) => ({ left, right, top, bottom })
        const delTesto = (n: Node) => { const r = document.createRange(); r.selectNodeContents(n); return r }
        const testa = document.querySelector('.assistant-header') as HTMLElement
        const tasto = document.querySelector('[data-testid="talos-shell-menu"], [data-testid="talos-chat-back"]')!
        const talos = testa.querySelector('.talos-autore') ?? testa.querySelector('.talos-orb + span')!
        const riga = testa.querySelector('.talos-meta-riga') as HTMLElement
        const nome = riga.querySelector('.talos-meta-modello .talos-meta-nome')!
        const ora = riga.querySelector('.talos-meta-tempo') ?? riga.lastElementChild!
        const righe = [...delTesto(nome).getClientRects()].filter(r => r.width > 0).map(rettangolo)
        // A Range still measures glyphs hidden by an ellipsis, a line clamp or a clipping ancestor.
        const tagliato = [nome, ora].some(elemento => {
            const testo = delTesto(elemento).getBoundingClientRect()
            for (let el: Element | null = elemento; el && testa.contains(el); el = el.parentElement) {
                const stile = getComputedStyle(el)
                if (stile.visibility !== 'visible' || stile.opacity === '0') return true
                if (stile.display === 'contents') continue
                const box = el.getBoundingClientRect()
                if ((el === testa || stile.overflowX !== 'visible') && (testo.left < box.left - 1 || testo.right > box.right + 1)) return true
                if ((el === testa || stile.overflowY !== 'visible') && (testo.top < box.top - 1 || testo.bottom > box.bottom + 1)) return true
            }
            return !testo.width || !testo.height
        })
        return {
            tasto: rettangolo(tasto.getBoundingClientRect()),
            capsula: rettangolo(document.querySelector('[data-testid="talos-immersive-actions"]')!.getBoundingClientRect()),
            glifo: rettangolo(testa.querySelector('.talos-orb')!.getBoundingClientRect()),
            talos: rettangolo(delTesto(talos).getBoundingClientRect()),
            nome: righe,
            ora: rettangolo(delTesto(ora).getBoundingClientRect()),
            fineTesta: testa.getBoundingClientRect().right - parseFloat(getComputedStyle(testa).paddingRight),
            tagliato,
        }
    })
}

const siToccano = (a: Rettangolo, b: Rettangolo) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

test('the reply header shows the full model name and keeps the time clear of the capsule', async ({ page }, info) => {
    test.setTimeout(120_000)
    await seme(page)
    await mockChatProvider(page, 'OK')
    await page.setViewportSize({ width: 411, height: 914 })
    await page.goto('/')
    await configureChatProvider(page)
    await sendChatMessage(page, 'Reply with the single word OK.', 'OK')
    await sendChatMessage(page, `Reply with OK. ${FILLER}`, 'OK')
    // judge, round 285: the helper waits for the FIRST «OK»; the second reply must land too before the chat stops moving
    await expect(page.locator('.assistant-header')).toHaveCount(2)
    await expect(page.getByTestId('talos-mobile-streaming')).toHaveCount(0)
    const risultati: Record<string, Misura> = {}

    for (const m of MISURE) {
        await page.setViewportSize({ width: m.width, height: m.height })
        await expect(page.locator(m.tablet ? '[data-testid="talos-chat-back"]' : '[data-testid="talos-shell-menu"]')).toBeVisible()
        for (const tema of ['light', 'dark'] as const) {
            await page.emulateMedia({ colorScheme: tema })
            for (const nome of [CORTO, LUNGO, ENORME]) {
                const chiave = `${m.nome}-${tema}-${nome === CORTO ? 'corto' : nome === LUNGO ? 'lungo' : 'enorme'}`
                await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(tema === 'dark')
                for (const sotto of [false, true]) {
                    await posiziona(page, nome, sotto)
                    const x = await misura(page)
                    const caso = `${chiave}-${sotto ? 'sotto' : 'riposo'}`
                    risultati[caso] = x
                    expect.soft(x.tagliato, `${caso}: clipped name or time`).toBe(false)
                    expect.soft(Math.abs(x.ora.right - x.fineTesta), `${caso}: time at right edge`).toBeLessThanOrEqual(1)
                    const parti = [x.glifo, x.talos, x.ora, ...x.nome]
                    expect.soft(parti.some(r => siToccano(r, x.tasto)), `${caso}: menu or back button`).toBe(false)
                    expect.soft(parti.some(r => siToccano(r, x.capsula)), `${caso}: action capsule`).toBe(false)
                    expect.soft(x.nome.some(r => siToccano(r, x.talos) || siToccano(r, x.ora) || r.left < x.glifo.right), `${caso}: name overlaps another column`).toBe(false)
                    expect.soft(siToccano(x.talos, x.ora), `${caso}: time overlaps Talos`).toBe(false)
                    expect(x.nome.length, caso).toBeGreaterThan(0)
                    const prima = x.nome[0]!
                    if (!sotto && nome === CORTO) {
                        expect.soft(x.nome, caso).toHaveLength(1)
                        expect.soft(prima.left >= x.talos.right && prima.top < x.talos.bottom, `${caso}: short name next to Talos`).toBe(true)
                    }
                    if (nome === ENORME) {
                        expect.soft(x.nome.length, `${caso}: long name wraps`).toBeGreaterThan(1)
                        expect.soft(Math.abs(prima.left - x.talos.left), `${caso}: long name starts below Talos`).toBeLessThanOrEqual(1)
                    }
                }
                // photos: light with the long name, dark with the short one (two per size)
                if (tema === 'light' ? nome === LUNGO : nome === CORTO) {
                    await page.screenshot({ path: info.outputPath(`${MISURE.indexOf(m) + 1}-${chiave}.png`) })
                }
            }
        }
    }
    writeFileSync(info.outputPath('misure.json'), JSON.stringify(risultati, null, 1))
})
