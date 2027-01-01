import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { TALOS_IMMERSIVE_SEED, configureChatProvider, mockChatProvider, sendChatMessage } from './chatFixtures'

/*
 * Judge, round 285 (09/12), photos 103-111 of the 0.1.53 APK in portrait: the reply header was indented by the width of the
 * bar's buttons (~120 device px on the Pad) while the reply text and the bubbles stayed on the column's 12 px margin, in the
 * Chat and in Code. The v2245/v2261 rule stays (the header must never run under the bar), but it applies only where it is
 * needed: while the header REALLY sits under the bar. Everywhere else the header, the text and the bubbles share one margin.
 *
 * Measured with rectangles, never by eye, at the three sizes the judge named: phone portrait, tablet portrait, tablet landscape.
 *   1. at rest (the header well below the bar) the header starts where the reply text starts;
 *   2. scrolled under the bar, the orb, author, model and time stay clear of both buttons;
 *   3. the user's bubble never touches the right edge of the chat pane.
 * The phone pass is repeated with reduced motion (the global rule in style.css shortens every animation to 0.001 ms).
 */

const MISURE = [
    { nome: 'telefono-verticale', width: 411, height: 914, tablet: false },
    { nome: 'tablet-verticale', width: 914, height: 1292, tablet: true },
    { nome: 'tablet-orizzontale', width: 1292, height: 914, tablet: true },
] as const
const FILLER = Array.from({ length: 30 }, () => 'river stone cloud green small bright quiet garden window paper').join(' ')
/** A long reply: lots of content after the first header, so it can be scrolled right under the bar at every size. */
const RISPOSTA = `Talos answers here. ${FILLER}`

interface Rettangolo { left: number, right: number, top: number, bottom: number }
interface Misura {
    glifo: Rettangolo
    /** Where the glyphs of the reply text start. */
    testoInizio: number
    testaTop: number
    barraFondo: number
    tasto: Rettangolo
    capsula: Rettangolo
    talos: Rettangolo
    metadati: Rettangolo[]
    bolla: Rettangolo
    riquadroDestra: number
    padding: string
}

test.use({ storageState: { cookies: [], origins: [] } })

async function seme(page: Page) {
    const { name, value } = TALOS_IMMERSIVE_SEED.origins[0].localStorage[0]
    await page.addInitScript(([k, v]) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, v) }, [name, value] as const)
}

/** Scrolls the chat so the FIRST reply header's top sits at `y` px from the top of the screen; returns where it really went. */
async function testaA(page: Page, y: number | 'barra'): Promise<number> {
    return page.evaluate((dove) => {
        const testa = document.querySelector('.assistant-header') as HTMLElement
        const scorrimento = document.querySelector('[data-testid="talos-chat-scroll"]') as HTMLElement
        const barra = document.querySelector('[data-testid="talos-immersive-actions"]') as HTMLElement
        const meta = dove === 'barra' ? barra.getBoundingClientRect().top : dove
        scorrimento.scrollTop += testa.getBoundingClientRect().top - meta
        return testa.getBoundingClientRect().top
    }, y)
}

/** Two frames: a scroll-driven value follows the scroll on the next frame, never in the same task. */
const dueFotogrammi = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))

async function misura(page: Page): Promise<Misura> {
    return page.evaluate(() => {
        const rettangolo = ({ left, right, top, bottom }: DOMRect) => ({ left, right, top, bottom })
        const delTesto = (n: Node) => { const r = document.createRange(); r.selectNodeContents(n); return r }
        const testa = document.querySelector('.assistant-header') as HTMLElement
        const messaggio = testa.closest('.chat-message') as HTMLElement
        const testo = messaggio.querySelector('.assistant-text p, .assistant-text') as HTMLElement
        const talos = testa.querySelector('.talos-autore') ?? testa.querySelector('.talos-orb + span')!
        const tasto = document.querySelector('[data-testid="talos-shell-menu"], [data-testid="talos-chat-back"]')!
        const azioni = document.querySelector('[data-testid="talos-immersive-actions"]') as HTMLElement
        const bolle = [...document.querySelectorAll('.user-bubble')] as HTMLElement[]
        const bolla = bolle.reduce((a, b) => (b.getBoundingClientRect().right > a.getBoundingClientRect().right ? b : a))
        const riquadro = document.querySelector('[data-testid="talos-mobile-immersive-chrome"]') as HTMLElement
        const riga = testa.querySelector('.talos-meta-riga')!
        const nome = riga.querySelector('.talos-meta-nome')!
        const ora = riga.querySelector('.talos-meta-tempo') ?? riga.lastElementChild!
        // The orb occupies its own column. Measure the painted lines separately as the model wraps.
        const metadati = [nome, ora].flatMap(n => [...delTesto(n).getClientRects()].filter(r => r.width > 0).map(rettangolo))
        return {
            glifo: rettangolo(testa.querySelector('.talos-orb')!.getBoundingClientRect()),
            testoInizio: delTesto(testo).getBoundingClientRect().left,
            testaTop: Math.round(testa.getBoundingClientRect().top * 100) / 100,
            barraFondo: Math.max(azioni.getBoundingClientRect().bottom, tasto.getBoundingClientRect().bottom),
            tasto: rettangolo(tasto.getBoundingClientRect()),
            capsula: rettangolo(azioni.getBoundingClientRect()),
            talos: rettangolo(delTesto(talos).getBoundingClientRect()),
            metadati,
            bolla: rettangolo(bolla.getBoundingClientRect()),
            riquadroDestra: riquadro.getBoundingClientRect().right,
            padding: getComputedStyle(testa).paddingInline,
        }
    })
}

const siToccano = (a: Rettangolo, b: Rettangolo) =>
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

test('the reply header shares the text margin, and leaves it only while it sits under the bar (judge, round 285)', async ({ page }, info) => {
    test.setTimeout(120_000)
    await seme(page)
    await mockChatProvider(page, RISPOSTA)
    await page.setViewportSize({ width: 411, height: 914 })
    await page.goto('/')
    await configureChatProvider(page)
    await sendChatMessage(page, 'Reply with a long paragraph.', RISPOSTA)
    await sendChatMessage(page, `Reply again. ${FILLER}`, RISPOSTA)
    // the helper waits for the FIRST copy of the reply: wait for the second one too, or the chat's live edge scrolls under the test
    await expect(page.locator('.assistant-header')).toHaveCount(2)
    await expect(page.getByTestId('talos-mobile-streaming')).toHaveCount(0)
    const risultati: Record<string, Misura> = {}

    // the last pass again with reduced motion: style.css shortens every animation to 0.001 ms, and the switch must still follow the scroll
    for (const [i, m] of [...MISURE, { ...MISURE[0], nome: 'telefono-verticale-movimento-ridotto' }].entries()) {
        if (i === MISURE.length) await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.setViewportSize({ width: m.width, height: m.height })
        await expect(page.locator(m.tablet ? '[data-testid="talos-chat-back"]' : '[data-testid="talos-shell-menu"]')).toBeVisible()

        // 1. at rest: the header well below the bar shares the reply text's left edge
        const fondo = (await misura(page)).barraFondo
        // the reply's paced reveal can still pull the chat to its live edge: place the header again until it stays put
        await expect.poll(async () => { await testaA(page, fondo + 160); await dueFotogrammi(page); return (await misura(page)).testaTop },
            { message: `${m.nome}: the header could not be put below the bar` }).toBeGreaterThan(fondo + 40)
        const riposo = await misura(page)
        risultati[`${m.nome}-riposo`] = riposo
        expect.soft(Math.abs(riposo.glifo.left - riposo.testoInizio), `${m.nome}: header and reply text on different margins at rest`).toBeLessThanOrEqual(1)
        // 3. the user's bubble keeps a margin from the right edge of the pane
        expect.soft(riposo.riquadroDestra - riposo.bolla.right, `${m.nome}: the user bubble touches the right edge`).toBeGreaterThanOrEqual(8)
        await page.screenshot({ path: info.outputPath(`${i + 1}a-${m.nome}-riposo.png`) })

        // 2. The scroll inset protects each visible part of the header.
        await expect.poll(async () => { await testaA(page, 'barra'); await dueFotogrammi(page); const x = await misura(page); return x.testaTop >= 0 && x.testaTop < x.barraFondo },
            { message: `${m.nome}: the header could not be put under the bar` }).toBe(true)
        const sotto = await misura(page)
        risultati[`${m.nome}-sotto-la-barra`] = sotto
        expect.soft(sotto.metadati.length, `${m.nome}: missing name or time`).toBeGreaterThanOrEqual(2)
        const parti = [sotto.glifo, sotto.talos, ...sotto.metadati]
        expect.soft(parti.some(r => siToccano(r, sotto.tasto)), `${m.nome}: header under the left button`).toBe(false)
        expect.soft(parti.some(r => siToccano(r, sotto.capsula)), `${m.nome}: header under the capsule`).toBe(false)
        await page.screenshot({ path: info.outputPath(`${i + 1}b-${m.nome}-sotto-la-barra.png`) })
    }
    writeFileSync(info.outputPath('misure.json'), JSON.stringify(risultati, null, 1))
})
