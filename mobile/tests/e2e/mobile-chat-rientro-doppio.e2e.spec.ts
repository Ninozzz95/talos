import { expect, test, type Page, type Route } from '@playwright/test'
import { TALOS_PROVIDER_STATE } from './chatFixtures'
import { geminiCompletionFulfill } from './completionMock'

/**
 * ⛔ Riga 84 del registro dell'owner (11/11 16:03): «testo doppio durante il riassunto, uscendo e rientrando». Tester 0.1.48 R1
 * sul Pad (APK 379, riga 8): uscito dalla chat e rientrato mentre la conversazione si riassumeva, la risposta finita e la bolla
 * `talos-mobile-streaming` con lo stesso testo sono rimaste a schermo insieme per 49,4 s; R3 (APK 381) 97,4 s. La cura è in
 * `stores/chat.ts` (`senzaLeRigheDelGiro`: le righe del giro in corso stanno fuori dalla lista riletta dal disco ed entrano con
 * la bolla che si spegne); `testoDoppioDuranteIlRiassunto.test.ts` la prova sullo store.
 *
 * Questa è la prova sul PERCORSO VERO, nella pagina: la Chat con un fornitore finto, la soglia del riassunto superata dalla
 * conversazione, il riassunto tenuto fermo dal fornitore, e in mezzo l'uscita e il rientro come li fa una persona (menu → Chats →
 * l'altra chat; menu → Chats → questa). Lo spettatore dei disegni è quello di `mobile-chat-bubble-handoff.e2e.spec.ts`, col
 * segno unico di ogni risposta (`R84-n`) al posto del testo intero, così conta anche la bolla che non ha ancora finito di
 * scrivere. Rossa se in un solo disegno, o per un solo istante del DOM, lo stesso segno sta nella bolla e fuori.
 */
test.use({ storageState: TALOS_PROVIDER_STATE })

declare global {
    interface Window {
        __rientro: {
            disegni: number
            disegniDoppi: number
            msDoppio: number
            istantiDoppi: number
            dal: number | null
            segni: string[]
        }
    }
}

const segno = (n: number) => `R84-${n}`
/** ~1.100 caratteri: tre o quattro scambi superano la soglia di una finestra da 1.600 token. */
const risposta = (n: number) => `${segno(n)} ${'This answer walks through every detail of the case, the alternatives considered and the numbers that matter. '.repeat(10)}`.trim()
const RIASSUNTO = 'Summary: the person asked a series of questions and TALOS answered each one in detail.'

function geminiResponse(text: string) {
    return { modelVersion: 'gemini-live', candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }
}

async function fornitore(page: Page) {
    const richieste: string[] = []
    let rilasciaRiassunto: () => void = () => undefined
    const riassuntoFermo = new Promise<void>((r) => { rilasciaRiassunto = r })
    let risposte = 0
    let riassunti = 0
    await page.route('https://generativelanguage.googleapis.com/**', async (route: Route) => {
        const request = route.request()
        if (request.method() === 'GET') {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ models: [{
                    name: 'models/gemini-live', displayName: 'Gemini Live', inputTokenLimit: 1600,
                    outputTokenLimit: 200, supportedGenerationMethods: ['generateContent'],
                }] }),
            })
            return
        }
        const corpo = request.postData() ?? ''
        richieste.push(corpo)
        if (corpo.includes('CONTEXT COMPACTION')) {
            riassunti += 1
            await riassuntoFermo
            await route.fulfill(geminiCompletionFulfill(request.url(), JSON.stringify(geminiResponse(RIASSUNTO)), RIASSUNTO)).catch(() => undefined)
            return
        }
        risposte += 1
        const testo = corpo.includes('Other chat question.') && !corpo.includes('Question 1.') ? 'Other chat answer.' : risposta(risposte)
        await route.fulfill(geminiCompletionFulfill(request.url(), JSON.stringify(geminiResponse(testo)), testo)).catch(() => undefined)
    })
    return {
        richieste,
        riassunti: () => riassunti,
        risposte: () => risposte,
        rilasciaRiassunto: () => rilasciaRiassunto(),
    }
}

async function spettatore(page: Page, segni: string[]) {
    await page.addInitScript((tutti: string[]) => {
        const b = { disegni: 0, disegniDoppi: 0, msDoppio: 0, istantiDoppi: 0, dal: null as number | null, segni: tutti }
        window.__rientro = b
        const doppio = () => {
            const bolla = document.querySelector('[data-testid="talos-mobile-streaming"]')
            const nellaBolla = bolla?.textContent ?? ''
            if (!nellaBolla) return false
            const fuori = [...document.querySelectorAll('p')].filter((p) => !bolla?.contains(p)).map((p) => p.textContent ?? '')
            return b.segni.some((s) => nellaBolla.includes(`${s} `) && fuori.some((t) => t.includes(`${s} `)))
        }
        const disegno = () => {
            b.disegni += 1
            if (doppio()) b.disegniDoppi += 1
            requestAnimationFrame(disegno)
        }
        requestAnimationFrame(disegno)
        new MutationObserver(() => {
            const adesso = performance.now()
            if (doppio()) {
                b.istantiDoppi += 1
                if (b.dal === null) b.dal = adesso
            } else if (b.dal !== null) {
                b.msDoppio += adesso - b.dal
                b.dal = null
            }
        }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
    }, segni)
}

async function leggi(page: Page) {
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
    return page.evaluate(() => ({
        ...window.__rientro,
        msDoppio: Math.round((window.__rientro.msDoppio + (window.__rientro.dal === null ? 0 : performance.now() - window.__rientro.dal)) * 10) / 10,
    }))
}

async function scriviEInvia(page: Page, testo: string) {
    const campo = page.getByLabel('Message TALOS')
    await campo.fill(testo)
    await expect(page.getByTestId('talos-mobile-composer').getByRole('button', { name: 'Send message', exact: true }))
        .toBeEnabled({ timeout: 15_000 })
    await campo.press('Enter')
}

/** Uscire dalla chat e aprirne un'altra come fa una persona sul telefono: menu, «Chats», la riga. */
async function apriDallElenco(page: Page, titolo: string) {
    const foglio = await page.getByTestId('talos-mobile-tool-sheet').isVisible()
    await page.getByTestId(foglio ? 'talos-sheet-menu' : 'talos-shell-menu').click()
    await page.getByTestId('talos-sidebar-chats-entry').click()
    await expect(page.getByTestId('talos-chats-screen')).toBeVisible()
    await page.getByTestId('talos-chats-row').filter({ hasText: titolo }).first().getByTestId('talos-chats-open').click()
    await expect(page.getByTestId('talos-chats-screen')).toHaveCount(0)
}

test('RIENTRO-84 uscita e rientro durante il riassunto dopo la risposta: la risposta non è mai a schermo due volte', async ({ page }) => {
    test.setTimeout(120_000)
    const segni = Array.from({ length: 12 }, (_, i) => segno(i + 1))
    await spettatore(page, segni)
    const finto = await fornitore(page)
    await page.goto('/')

    // L'altra chat, dove si va durante il riassunto.
    await scriviEInvia(page, 'Other chat question.')
    await expect(page.getByText('Other chat answer.', { exact: true })).toBeVisible()
    await page.getByTestId('talos-mobile-header').getByLabel('Chat options').click()
    await page.getByRole('menuitem', { name: 'New chat' }).click()
    await expect(page.getByTestId('talos-empty-brand')).toBeVisible()

    // Questa chat: si scrive finché la conversazione supera la soglia e il riassunto parte (il fornitore lo tiene fermo).
    let n = 0
    while (finto.riassunti() === 0) {
        n += 1
        expect(n, 'il riassunto non è mai partito').toBeLessThanOrEqual(8)
        await scriviEInvia(page, `Question ${n}.`)
        await expect.poll(() => finto.risposte()).toBe(n + 1)
        await expect.poll(async () => finto.riassunti() > 0
            || (await page.getByTestId('talos-composer-action').getAttribute('aria-label')) === 'Send message', { timeout: 30_000 }).toBe(true)
    }
    const ultima = segno(finto.risposte())
    // Prima di uscire: la risposta sta solo nella bolla, che scrive ancora mentre si riassume.
    await expect(page.getByTestId('talos-mobile-streaming')).toContainText(ultima)
    await page.waitForTimeout(500)
    const prima = await leggi(page)

    await apriDallElenco(page, 'Other chat question.')
    await expect(page.getByText('Other chat answer.', { exact: true })).toBeVisible()
    await apriDallElenco(page, 'Question 1.')
    // Rientrati col riassunto ancora fermo: la bolla c'è di nuovo, e il suo segno resta solo lì.
    await expect(page.getByTestId('talos-mobile-streaming')).toContainText(ultima)
    await page.waitForTimeout(1_500)
    const rientrato = await leggi(page)

    finto.rilasciaRiassunto()
    await expect(page.getByTestId('talos-composer-action')).toHaveAccessibleName('Send message', { timeout: 30_000 })
    await expect(page.getByTestId('talos-mobile-streaming')).toHaveCount(0)
    await expect(page.locator('p', { hasText: `${ultima} ` })).toHaveCount(1)
    const fine = await leggi(page)

    expect(prima.disegni, 'lo spettatore non ha visto nessun disegno').toBeGreaterThan(0)
    expect({
        primaDiUscire: prima.disegniDoppi,
        rientrato: { disegniDoppi: rientrato.disegniDoppi, istantiDoppi: rientrato.istantiDoppi, msDoppio: rientrato.msDoppio },
        fine: { disegniDoppi: fine.disegniDoppi, istantiDoppi: fine.istantiDoppi, msDoppio: fine.msDoppio },
    }, 'lo stesso testo nella bolla e nel messaggio finito').toEqual({
        primaDiUscire: 0,
        rientrato: { disegniDoppi: 0, istantiDoppi: 0, msDoppio: 0 },
        fine: { disegniDoppi: 0, istantiDoppi: 0, msDoppio: 0 },
    })
})
