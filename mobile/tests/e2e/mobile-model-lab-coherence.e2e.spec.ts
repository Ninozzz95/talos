import { expect, test, type Page } from '@playwright/test'
import { TALOS_PROVIDER_STATE } from './chatFixtures'

const REVISION = 'd'.repeat(40)
const REPO_ID = 'unsloth/Qwen Coder 3B Very Long Repository Name GGUF'

test.use({ storageState: TALOS_PROVIDER_STATE })

async function openHub(page: Page): Promise<void> {
    await page.goto('/')
    await page.getByTestId('talos-shell-menu').click()
    await page.getByTestId('talos-mobile-sidebar').getByRole('button', { name: 'Open Settings' }).click()
    await page.getByTestId('settings-model-lab-link').click()
    await expect(page.getByTestId('talos-model-lab-hub')).toBeVisible()
}

async function openDestination(page: Page, label: string): Promise<void> {
    await openHub(page)
    await page.getByTestId('talos-model-lab-destination').filter({ hasText: label }).click()
}

async function mockLargeGeminiCatalog(page: Page): Promise<void> {
    const models = Array.from({ length: 96 }, (_, index) => ({
        name: `models/gemini-catalog-${String(index + 1).padStart(3, '0')}`,
        displayName: `Gemini Catalog ${String(index + 1).padStart(3, '0')}`,
        inputTokenLimit: 128_000,
        outputTokenLimit: 8_192,
        supportedGenerationMethods: ['generateContent'],
    }))
    await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
        if (route.request().method() === 'GET') {
            await route.fulfill({ status: 200, contentType: 'application/json', json: { models } })
            return
        }
        await route.fulfill({ status: 200, contentType: 'application/json', json: { candidates: [] } })
    })
}

async function mockRepository(page: Page): Promise<void> {
    await page.route('https://huggingface.co/**', async (route) => {
        const request = route.request()
        const url = new URL(request.url())
        const path = decodeURIComponent(url.pathname)

        if (path === '/api/models' && request.method() === 'GET') {
            await route.fulfill({
                status: 200,
                json: [{
                    id: REPO_ID,
                    sha: REVISION,
                    downloads: 91_000,
                    downloadsAllTime: 410_000,
                    likes: 210,
                    pipeline_tag: 'text-generation',
                    tags: ['gguf', 'conversational', 'code-generation', 'license:apache-2.0'],
                    cardData: { license: 'apache-2.0' },
                    gguf: { total: 3_000_000_000, chat_template: '{{ messages }}' },
                    siblings: [{ rfilename: 'Qwen-Coder-Q4_K_M.gguf', lfs: { size: 1_800_000_000, oid: 'a'.repeat(64) } }],
                }],
            })
            return
        }
        if (path.endsWith(`/api/models/${REPO_ID}/tree/${REVISION}`)) {
            await route.fulfill({ status: 200, json: [{ type: 'file', path: 'Qwen-Coder-Q4_K_M.gguf' }] })
            return
        }
        if (path.endsWith(`/api/models/${REPO_ID}/paths-info/${REVISION}`)) {
            await route.fulfill({
                status: 200,
                json: [{ path: 'Qwen-Coder-Q4_K_M.gguf', lfs: { oid: 'a'.repeat(64), size: 1_800_000_000 }, security: { safe: true } }],
            })
            return
        }
        if (path === `/api/models/${REPO_ID}`) {
            await route.fulfill({
                status: 200,
                json: { author: 'unsloth', lastModified: '2026-08-05T00:00:00Z', cardData: { license: 'apache-2.0' } },
            })
            return
        }
        if (path === `/${REPO_ID}/raw/main/README.md`) {
            await route.fulfill({
                status: 200,
                contentType: 'text/markdown',
                body: '# Qwen Coder\n\nThis model is designed for long coding sessions with tool use and careful instruction following across large repositories.\n\n## Complete notes\nThe complete README remains available behind the disclosure.',
            })
            return
        }
        await route.fulfill({ status: 404, body: 'not mocked' })
    })
}

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 792 })
})

test('catalog mounts forty profiles, adds forty, and never overflows a phone', async ({ page }) => {
    await mockLargeGeminiCatalog(page)
    await openDestination(page, 'Model catalog')

    const screen = page.getByTestId('settings-models-catalog-screen')
    const cards = screen.locator('[data-model-card]')
    await expect(cards).toHaveCount(40)
    await expect(page.getByTestId('talos-model-catalog-count')).toContainText(/^40 of \d+ profiles$/)
    const firstIds = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-model-id')))
    expect(new Set(firstIds).size).toBe(40)
    const initialHeight = await screen.evaluate((node) => node.scrollHeight)

    await page.getByTestId('talos-model-catalog-load-more').click()
    await expect(cards).toHaveCount(80)
    await expect(page.getByTestId('talos-model-catalog-count')).toContainText(/^80 of \d+ profiles$/)
    const nextIds = await cards.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-model-id')))
    expect(new Set(nextIds).size).toBe(80)
    expect(nextIds.slice(0, 40)).toEqual(firstIds)
    expect(await screen.evaluate((node) => node.scrollHeight)).toBeGreaterThan(initialHeight)

    expect(await screen.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
})

test('repository detail owns its URL, reload, README disclosure, and single header Back', async ({ page }) => {
    await mockRepository(page)
    await openDestination(page, 'Local models')
    await page.getByTestId('talos-lmp-tab-hub').click()
    await expect(page.getByTestId('talos-models-result')).toHaveCount(1)
    await expect(page.getByTestId('talos-models-result')).toContainText('Q4_K_M')

    await page.getByTestId('talos-models-result').click()
    await expect(page).toHaveURL(/\/settings\/models\/local\/unsloth\/Qwen(?:%20| )Coder/)
    const screen = page.getByTestId('settings-models-local-repo-screen')
    const detail = page.getByTestId('talos-models-repo-detail')
    const pick = page.getByTestId('talos-lmp-pick')
    await expect(screen).toBeVisible()
    await expect(detail).toContainText(REPO_ID)
    // The repository has a single version: the card judges it, and there is no list of others to open. A browser cannot
    // measure the memory, so the card names no version here: the name was read on the row above.
    await expect(pick).toHaveCount(1)
    await expect(pick.getByTestId('talos-model-fit')).toHaveCount(1)
    await expect(pick).toContainText('Not measured')
    await expect(pick).not.toContainText('No version fits this device')
    await expect(page.getByTestId('talos-lmp-other')).toHaveCount(0)
    // The page says in one line what the model is for; the whole README is one tap away, with its own way back.
    await expect(detail).toContainText('long coding sessions')
    await expect(detail).not.toContainText('complete README remains available')
    await page.getByTestId('talos-lmp-nav-card').click()
    await expect(page.getByTestId('talos-lmp-card')).toContainText('complete README remains available')
    await expect(page.getByTestId('talos-sheet-back')).toHaveCount(1)
    await page.getByTestId('talos-sheet-back').click()
    await expect(pick).toBeVisible()
    await expect(page.getByTestId('talos-models-back')).toHaveCount(0)
    await expect(page.getByTestId('talos-model-lab-device')).toHaveCount(0)
    await expect(page.getByTestId('talos-sheet-back')).toHaveCount(1)
    await expect(page.getByTestId('talos-sheet-back')).toHaveAttribute('data-back-target', 'parent')

    await page.reload()
    await expect(detail).toContainText(REPO_ID)
    await expect(pick.getByTestId('talos-model-fit')).toHaveCount(1)
    await expect(page.getByTestId('talos-lmp-other')).toHaveCount(0)
    expect(await screen.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)

    await page.getByTestId('talos-sheet-back').click()
    await expect(page).toHaveURL(/\/settings\/models\/local$/)
    await expect(page.getByTestId('settings-models-local-screen')).toBeVisible()
})
