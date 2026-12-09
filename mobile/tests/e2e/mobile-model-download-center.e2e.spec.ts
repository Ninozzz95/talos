import { expect, test, type Page } from '@playwright/test'
import { closeToolSheet } from './toolSheet'

async function installTransferBridge(page: Page): Promise<void> {
    await page.addInitScript(() => {
        type TransferItem = {
            id: string
            jobId: number
            createdAtMs: number
            phase: 'waiting' | 'queued' | 'running' | 'paused'
            active: boolean
            repo: string
            revision: string
            paths: string[]
            modelName: string
            haveBytes: number
            totalBytes: number
            runner: 'USER_INITIATED_JOB'
            networkBound: boolean
            failure: string | null
            resumable: boolean
        }
        type TransferState = { items: TransferItem[] }
        type CapacitorHost = Window & {
            Capacitor?: {
                PluginHeaders: Array<{
                    name: string
                    methods: Array<{ name: string, rtype: 'promise' }>
                }>
                nativePromise: (
                    plugin: string,
                    method: string,
                    options?: Record<string, unknown>,
                ) => Promise<unknown>
            }
        }

        const storageKey = 'talos.e2e.model-transfer'
        const initialItem: TransferItem = {
            id: 'transfer-smol',
            jobId: 100_101,
            createdAtMs: 1,
            phase: 'running',
            active: true,
            repo: 'unsloth/SmolLM2-360M-Instruct-GGUF',
            revision: '391ed11137586e383b1be0fab9acf01d282c2e11',
            paths: ['SmolLM2-360M-Instruct-Q5_K_M.gguf'],
            modelName: 'SmolLM2 360M Q5_K_M',
            haveBytes: 72_486_040,
            totalBytes: 289_944_160,
            runner: 'USER_INITIATED_JOB',
            networkBound: true,
            failure: null,
            resumable: true,
        }
        const initial: TransferState = { items: [initialItem] }
        let state: TransferState
        try {
            state = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as TransferState ?? initial
        } catch {
            state = initial
        }
        const save = () => localStorage.setItem(storageKey, JSON.stringify(state))
        save()

        const methods = ['start', 'pause', 'resume', 'cancel', 'stop', 'status', 'leftovers', 'discard']
        const host = window as CapacitorHost
        host.Capacitor = {
            PluginHeaders: [{
                name: 'TalosModelTransfer',
                methods: methods.map((name) => ({ name, rtype: 'promise' as const })),
            }],
            nativePromise: async (plugin, method, options = {}) => {
                if (plugin !== 'TalosModelTransfer') return {}
                if (method === 'status') return {
                    items: state.items.map((item) => ({ ...item, paths: [...item.paths] })),
                }
                if (method === 'pause' || method === 'stop') {
                    const id = typeof options.id === 'string' ? options.id : state.items[0]?.id
                    state = {
                        items: state.items.map((item) => item.id === id
                            ? { ...item, phase: 'paused', active: false, resumable: true }
                            : item),
                    }
                    save()
                    return {}
                }
                if (method === 'resume') {
                    const id = typeof options.id === 'string' ? options.id : state.items[0]?.id
                    state = {
                        items: state.items.map((item) => item.id === id
                            ? { ...item, phase: 'running', active: true, failure: null, resumable: true }
                            : item),
                    }
                    save()
                    return { id, phase: 'queued', runner: 'USER_INITIATED_JOB', networkBound: true }
                }
                if (method === 'cancel') {
                    const id = typeof options.id === 'string' ? options.id : state.items[0]?.id
                    state = { items: state.items.filter((item) => item.id !== id) }
                    save()
                    return {}
                }
                if (method === 'start') {
                    const files = Array.isArray(options.files)
                        ? options.files as Array<{ path: string, bytes: number }>
                        : []
                    const id = `transfer-${state.items.length + 1}`
                    const item: TransferItem = {
                        ...initialItem,
                        id,
                        jobId: 100_101 + state.items.length,
                        createdAtMs: Date.now(),
                        repo: typeof options.repo === 'string' ? options.repo : initialItem.repo,
                        revision: typeof options.revision === 'string' ? options.revision : initialItem.revision,
                        paths: files.map((file) => file.path),
                        modelName: typeof options.modelName === 'string' ? options.modelName : initialItem.modelName,
                        totalBytes: files.reduce((total, file) => total + file.bytes, 0),
                        haveBytes: 0,
                    }
                    state = { items: [...state.items, item] }
                    save()
                    return { id, phase: 'queued', runner: 'USER_INITIATED_JOB', networkBound: true }
                }
                if (method === 'leftovers') return { items: [], totalBytes: 0 }
                return {}
            },
        }
    })
}

test.beforeEach(async ({ page }) => {
    await installTransferBridge(page)
})


/*
 * Owner 2026-12-02, mockup «Modelli locali e Hugging Face» 0.1.52 (TalosMobileDownloadRing.vue:1-10): the header
 * button is no longer a drop-down centre with its own pause, resume and cancel — a second, smaller copy of what «I miei
 * modelli» already shows. It is a ring, its name says the real state, and the tap lands on «I miei modelli», where the
 * commands live (TalosMobileLocalModels.vue:490-513, one cancel sheet at :699-706). These journeys walk that path with
 * the same promises they made on the old centre.
 */
const LOCAL_SCREEN = 'settings-models-local-screen'

async function transferState(page: Page): Promise<Array<{ id: string, phase: string, active: boolean }>> {
    return page.evaluate(() => (JSON.parse(localStorage.getItem('talos.e2e.model-transfer') ?? '{"items":[]}') as {
        items: Array<{ id: string, phase: string, active: boolean }>
    }).items.map(({ id, phase, active }) => ({ id, phase, active })))
}

test('two rows keep their actions isolated and never create a third active worker', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await page.evaluate(() => {
        const first = {
            id: 'transfer-a', jobId: 100_201, createdAtMs: 1,
            phase: 'running', active: true, repo: 'owner/Model-A-GGUF', revision: 'pin-a',
            paths: ['a.gguf'], modelName: 'Model A', haveBytes: 25, totalBytes: 100,
            runner: 'USER_INITIATED_JOB', networkBound: true,
            failure: null, resumable: true,
        }
        const second = {
            id: 'transfer-b', jobId: 100_202, createdAtMs: 2,
            phase: 'running', active: true, repo: 'owner/Model-B-GGUF', revision: 'pin-b',
            paths: ['b.gguf'], modelName: 'Model B', haveBytes: 50, totalBytes: 200,
            runner: 'USER_INITIATED_JOB', networkBound: true,
            failure: null, resumable: true,
        }
        localStorage.setItem('talos.e2e.model-transfer', JSON.stringify({ items: [first, second] }))
    })
    await page.reload()
    await page.getByTestId('talos-download-center-trigger').click()
    await expect(page.getByTestId(LOCAL_SCREEN)).toBeVisible()

    const rows = page.getByTestId('talos-lmp-dl-row')
    await expect(rows).toHaveCount(2)
    const first = rows.filter({ hasText: 'Model A' })
    const second = rows.filter({ hasText: 'Model B' })
    await first.getByTestId('talos-lmp-dl-pause').click()
    await expect(first.getByTestId('talos-lmp-dl-resume')).toBeVisible()
    await expect(second.getByTestId('talos-lmp-dl-pause')).toBeVisible()

    await second.getByTestId('talos-lmp-dl-cancel').click()
    // One question, about the row that asked: never a second sheet, never the other download's name.
    const sheet = page.getByTestId('talos-lmp-sheet')
    await expect(sheet).toHaveCount(1)
    await expect(sheet).toContainText('Model B')
    await expect(sheet).not.toContainText('Model A')
    await sheet.getByTestId('talos-lmp-dl-confirm-cancel').click()
    await expect(sheet).toHaveCount(0)
    await expect(rows).toHaveCount(1)
    await expect(rows.filter({ hasText: 'Model A' })).toBeVisible()
    await expect(rows.filter({ hasText: 'Model A' }).getByTestId('talos-lmp-dl-resume')).toBeVisible()

    // What the device was told: B is gone, A is still paused, and no worker was started or resumed on the side.
    expect(await transferState(page)).toEqual([{ id: 'transfer-a', phase: 'paused', active: false }])
})

test('C45-RED-08G a durable transfer pauses, survives reload, resumes and cancels from the global center', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')

    const trigger = page.getByTestId('talos-download-center-trigger')
    const row = page.getByTestId('talos-lmp-dl-row')
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveAttribute('aria-label', 'Downloading: SmolLM2 360M Q5_K_M 25%')
    await trigger.click()
    await expect(page.getByTestId(LOCAL_SCREEN)).toBeVisible()
    await expect(row).toHaveCount(1)
    await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25')

    await row.getByTestId('talos-lmp-dl-pause').click()
    await expect(row.getByTestId('talos-lmp-dl-resume')).toBeVisible()
    // Back in chat the global button names the real state, not «Downloading».
    await page.getByRole('button', { name: 'Close Local models' }).click()
    await expect(page.getByTestId('talos-mobile-tool-sheet')).toHaveCount(0)
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveAttribute('aria-label', 'Paused: SmolLM2 360M Q5_K_M 25%')

    await page.reload()
    await expect(trigger).toBeVisible()
    await expect(trigger).toHaveAttribute('aria-label', 'Paused: SmolLM2 360M Q5_K_M 25%')
    await trigger.click()
    await expect(page.getByTestId(LOCAL_SCREEN)).toBeVisible()
    await expect(row.getByTestId('talos-lmp-dl-resume')).toBeVisible()
    await row.getByTestId('talos-lmp-dl-resume').click()
    await expect(row.getByTestId('talos-lmp-dl-pause')).toBeVisible()

    await row.getByTestId('talos-lmp-dl-cancel').click()
    const confirmCancel = page.getByTestId('talos-lmp-dl-confirm-cancel')
    await expect(confirmCancel).toBeVisible()
    await confirmCancel.click()
    await expect(row).toHaveCount(0)
    await page.getByRole('button', { name: 'Close Local models' }).click()
    await expect(page.getByTestId('talos-mobile-tool-sheet')).toHaveCount(0)
    await expect(trigger).toHaveCount(0)
    expect(await transferState(page)).toEqual([])

    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0)
})

test('Download Center stays in chat navigation and returns after leaving Model Lab', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await page.getByLabel('Open menu').click()

    const drawer = page.getByTestId('talos-mobile-sidebar')
    await expect(drawer.getByTestId('talos-download-center-trigger')).toBeVisible()
    await drawer.getByTestId('talos-download-center-trigger').click()
    // The main menu is a native modal dialog: left open, it would sit over the page the button just opened.
    await expect(drawer).toBeHidden()
    const sheet = page.getByTestId('talos-mobile-tool-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId(LOCAL_SCREEN)).toBeVisible()
    await expect(sheet.getByTestId('talos-lmp-dl-row')).toHaveCount(1)
    await page.getByRole('button', { name: 'Close Local models' }).click()
    await expect(sheet).toHaveCount(0)

    // The same list through Settings, and the station chrome carries no second button.
    await page.getByLabel('Open menu').click()
    await drawer.getByRole('button', { name: 'Open Settings' }).click()
    await expect(sheet).toBeVisible()
    await page.getByTestId('settings-model-lab-link').click()
    await page.getByTestId('talos-model-lab-destination').filter({ hasText: 'Local models' }).click()
    await expect(page.getByTestId(LOCAL_SCREEN)).toBeVisible()
    await expect(page.getByTestId('talos-lmp-dl-row')).toHaveCount(1)
    await expect(page.getByTestId('talos-models-transfer')).toHaveCount(0)

    // Owner 2026-09-14: downloads belong in chat/sidebar, not station chrome.
    await expect(sheet.getByTestId('talos-download-center-trigger')).toHaveCount(0)

    await page.setViewportSize({ width: 1024, height: 900 })
    await page.goto('/')
    // The neutral launcher address intentionally restores the last station.
    // Leave Model Lab through its real close affordance before asserting the
    // chat rail, which Settings deliberately replaces on tablets.
    const restoredSheet = page.getByTestId('talos-mobile-tool-sheet')
    await expect(restoredSheet).toBeVisible()
    await expect(restoredSheet.getByTestId('talos-download-center-trigger')).toHaveCount(0)
    await closeToolSheet(page)
    await expect(restoredSheet).toHaveCount(0)
    const tablet = page.locator('[data-testid="talos-mobile-sidebar"][data-fixed="true"]')
    await expect(tablet).toBeVisible()
    await expect(tablet.getByTestId('talos-download-center-trigger')).toBeVisible()
    await expect(page.getByTestId('talos-download-center-trigger')).toHaveCount(1)
    await tablet.getByTestId('talos-download-center-trigger').click()
    await expect(page.getByTestId(LOCAL_SCREEN)).toBeVisible()
    await expect(page.getByTestId('talos-lmp-dl-row')).toHaveCount(1)
})
