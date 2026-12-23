import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fixture = JSON.parse(readFileSync(new URL('../fixtures/consumo-sessione.json', import.meta.url), 'utf8')) as { casi: Record<string, any> }

/**
 * 029 «Consumo» of Codice r4 on the phone, with the PC faked.
 *
 * In the browser there is no native r4: the init script declares the three native plugins the Codice needs (TalosHarnessUi,
 * TalosTerminal, TalosR4Cliente) through `window.Capacitor.PluginHeaders`, and `TalosR4Cliente.richiesta` becomes a same-origin
 * `fetch` under `/r4-pc/`. `page.route` answers those r4 routes: `/consumo` from `tests/fixtures/consumo-sessione.json`, the rest
 * with an empty but valid reply.
 */

test.use({ locale: 'it-IT' })

type Caso = { stato: number; corpo: unknown }
const SESSIONE = 'sess-consumo-1'

function conCosto(costo: number): Caso {
    const caso = structuredClone(fixture.casi.tuttoBene) as { stato: number; corpo: { data: Record<string, unknown> } }
    caso.corpo.data.costoDichiarato = costo
    const riassunto = caso.corpo.data.riassunto as Record<string, unknown> | undefined
    if (riassunto && typeof riassunto === 'object') riassunto.costoDichiarato = costo
    return caso
}

async function pcFinto(page: Page, consumo: Caso): Promise<void> {
    await page.addInitScript(() => {
        const metodi = (nomi: string[]) => nomi.map((name) => ({ name, rtype: 'promise' }))
        const w = window as unknown as Record<string, unknown>
        w.Capacitor = {
            PluginHeaders: [
                { name: 'TalosHarnessUi', methods: [] },
                { name: 'TalosTerminal', methods: metodi(['statoR4Sviluppo', 'avviaR4Sviluppo']) },
                { name: 'TalosR4Cliente', methods: metodi(['richiesta', 'apriFlusso', 'chiudiFlusso', 'addListener', 'removeAllListeners']) },
            ],
            nativePromise: async (plugin: string, metodo: string, opzioni: Record<string, unknown>) => {
                if (plugin === 'TalosTerminal') return { disponibile: true, acceso: true, porta: 1, cartella: '/lavoro' }
                if (metodo === 'richiesta') {
                    const r = await fetch(`/r4-pc${String(opzioni.percorso)}`, { method: String(opzioni.metodo), body: opzioni.metodo === 'POST' ? String(opzioni.corpo ?? '') : undefined })
                    return { stato: r.status, corpo: await r.text() }
                }
                if (metodo === 'addListener') return { remove: async () => undefined }
                return undefined
            },
        }
    })
    await page.route('**/r4-pc/**', async (route) => {
        const url = new URL(route.request().url())
        const percorso = url.pathname.replace(/^\/r4-pc/u, '')
        if (/\/sessions\/[^/]+\/consumo$/u.test(percorso)) {
            await route.fulfill({ status: consumo.stato, contentType: 'application/json', body: JSON.stringify(consumo.corpo) })
            return
        }
        const vuoto = /\/sessions$/u.test(percorso) ? [] : {}
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, data: vuoto }) })
    })
}

async function apriConsumo(page: Page, id: string | null): Promise<void> {
    await page.goto(id ? `/codice-r4/${id}` : '/codice-r4')
    if (!id) {
        // a new chat has no session yet, so no row above the composer: the Usage tab is reached from the panel (▤)
        const pannello = page.getByTestId('talos-codice-r4-pannello')
        await expect(pannello).toBeVisible({ timeout: 20_000 })
        await pannello.click()
        await page.locator('[role="tab"][data-scheda="consumo"]').click()
        await expect(page.getByTestId('talos-codice-r4-consumo')).toBeVisible()
        return
    }
    const riga = page.getByTestId('talos-codice-r4-consumo-riga')
    await expect(riga).toBeVisible({ timeout: 20_000 })
    await riga.click()
    await expect(page.getByTestId('talos-codice-r4-consumo')).toBeVisible()
}

test('CONSUMO-R4-01 the Usage row opens the Usage tab with the PC numbers', async ({ page }) => {
    await pcFinto(page, conCosto(0.0026))
    await apriConsumo(page, SESSIONE)
    const scheda = page.getByTestId('talos-codice-r4-consumo')
    await expect(scheda).toHaveAttribute('data-stato', 'pronto')
    await expect(scheda).toContainText('0,0026')
    await expect(scheda).toContainText(/Le \d richieste più care/u)
    await expect(scheda).toContainText('mila')
})

/** Photos for the judge: 4 layouts × light/dark × 4 cases. Only with `FOTO_CONSUMO=<folder>`. */
const CONFIGURAZIONI = [
    { nome: 'telefono-verticale', width: 390, height: 844 },
    { nome: 'telefono-orizzontale', width: 844, height: 390 },
    { nome: 'tablet-verticale', width: 820, height: 1180 },
    { nome: 'tablet-orizzontale', width: 1180, height: 820 },
]
const CASI: { nome: string; id: string | null; caso: Caso; testid: string }[] = [
    { nome: 'normale', id: SESSIONE, caso: conCosto(0.0026), testid: 'talos-codice-r4-consumo' },
    { nome: 'pc-vecchio', id: SESSIONE, caso: fixture.casi.pcVecchio, testid: 'talos-codice-r4-consumo-pc-vecchio' },
    { nome: 'nuova', id: null, caso: fixture.casi.vuoto, testid: 'talos-codice-r4-consumo-nuova' },
    { nome: 'costo-minuscolo', id: SESSIONE, caso: conCosto(0.00003), testid: 'talos-codice-r4-consumo' },
]
const CARTELLA = process.env.FOTO_CONSUMO ?? ''

for (const conf of CONFIGURAZIONI) {
    for (const tema of ['chiaro', 'scuro'] as const) {
        test(`CONSUMO-R4-FOTO ${conf.nome} ${tema}`, async ({ browser }) => {
            test.skip(!CARTELLA, 'photos only with FOTO_CONSUMO')
            mkdirSync(CARTELLA, { recursive: true })
            for (const c of CASI) {
                const contesto = await browser.newContext({
                    viewport: { width: conf.width, height: conf.height },
                    colorScheme: tema === 'scuro' ? 'dark' : 'light',
                    storageState: test.info().project.use.storageState as never,
                    hasTouch: true,
                    locale: 'it-IT',
                    baseURL: 'http://127.0.0.1:4173',
                })
                const page = await contesto.newPage()
                await pcFinto(page, c.caso)
                await apriConsumo(page, c.id)
                await expect(page.getByTestId(c.testid)).toBeVisible()
                await page.waitForTimeout(600)
                await page.screenshot({ path: path.join(CARTELLA, `${conf.nome}-${tema}-${c.nome}.png`) })
                await contesto.close()
            }
        })
    }
}
