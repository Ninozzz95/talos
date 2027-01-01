import { expect, test, type Page } from '@playwright/test'

const REVISION = 'c'.repeat(40)
const MODELS = [
    {
        id: 'unsloth/Qwen-Coder-3B-GGUF',
        sha: REVISION,
        downloads: 91_000,
        downloadsAllTime: 410_000,
        likes: 210,
        pipeline_tag: 'text-generation',
        tags: ['gguf', 'conversational', 'code-generation', 'license:apache-2.0'],
        cardData: { license: 'apache-2.0' },
        gguf: { total: 3_000_000_000, chat_template: '{{ messages }}' },
        siblings: [{
            rfilename: 'Qwen-Coder-3B-Q4_K_M.gguf',
            lfs: { size: 1_800_000_000, oid: 'a'.repeat(64) },
        }],
    },
    {
        id: 'bartowski/Plain-Chat-3B-GGUF',
        sha: REVISION,
        downloads: 50_000,
        downloadsAllTime: 200_000,
        likes: 100,
        pipeline_tag: 'text-generation',
        tags: ['gguf', 'conversational', 'license:llama3.1'],
        cardData: { license: 'llama3.1' },
        gguf: { total: 3_000_000_000 },
        siblings: [{
            rfilename: 'Plain-Chat-3B-Q4_K_M.gguf',
            lfs: { size: 1_800_000_000, oid: 'b'.repeat(64) },
        }],
    },
    {
        id: 'newpublisher/Code-3B-GGUF',
        sha: REVISION,
        downloads: 30_000,
        downloadsAllTime: 120_000,
        likes: 70,
        pipeline_tag: 'text-generation',
        tags: ['gguf', 'code-generation', 'license:mit'],
        cardData: { license: 'mit' },
        gguf: { total: 3_000_000_000 },
        siblings: [{
            rfilename: 'Code-3B-Q4_K_M.gguf',
            lfs: { size: 1_800_000_000, oid: 'd'.repeat(64) },
        }],
    },
    {
        id: 'another/Chat-Coder-7B-GGUF',
        sha: REVISION,
        downloads: 20_000,
        downloadsAllTime: 80_000,
        likes: 40,
        pipeline_tag: 'text-generation',
        tags: ['gguf', 'conversational', 'code-generation', 'license:mit'],
        cardData: { license: 'mit' },
        // Sette miliardi di parametri: è la sola cosa che la fascia «1-4» lascia fuori.
        gguf: { total: 7_000_000_000, chat_template: '{{ messages }}' },
        siblings: [{
            rfilename: 'Chat-Coder-7B-Q4_K_M.gguf',
            lfs: { size: 4_200_000_000, oid: 'e'.repeat(64) },
        }],
    },
] as const

async function mockHub(page: Page): Promise<void> {
    await page.route('https://huggingface.co/api/models?*', async (route) => {
        await route.fulfill({ status: 200, json: MODELS })
    })
}

async function openModelLab(page: Page, destination: 'Local models' | 'Providers and access'): Promise<void> {
    await page.goto('/')
    await page.getByLabel('Open menu').click()
    await page.getByTestId('talos-mobile-sidebar').getByRole('button', { name: 'Open Settings' }).click()
    await page.getByTestId('settings-model-lab-link').click()
    await page.getByTestId('talos-model-lab-destination').filter({ hasText: destination }).click()
}

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 792 })
    await mockHub(page)
})

test('combined Hugging Face facets are ANDed and every chip stays reachable at phone width', async ({ page }) => {
    await openModelLab(page, 'Local models')
    await page.getByTestId('talos-lmp-tab-hub').click()

    const results = page.getByTestId('talos-models-result')
    const repos = async () => (await results.evaluateAll((rows) =>
        rows.map((row) => row.getAttribute('data-model-repo') ?? ''))).sort()
    const [qwen, plainChat, codeOnly, chatCoder] = MODELS.map((model) => model.id)
    await expect(results).toHaveCount(MODELS.length)

    const filters = page.getByRole('group', { name: 'Filters', exact: true })
    const chip = (id: string) => page.getByTestId(`talos-lmp-filter-${id}`)
    await expect(chip('code')).toHaveText('Code')
    await expect(chip('open-licence')).toHaveText('Open licence')

    // Da solo, ogni filtro lascia fuori un modello diverso.
    for (const [id, kept] of [
        ['chat', [qwen, plainChat, chatCoder]],
        ['code', [qwen, codeOnly, chatCoder]],
        ['open-licence', [qwen, codeOnly, chatCoder]],
    ] as const) {
        await chip(id).click()
        await expect(chip(id)).toHaveAttribute('aria-pressed', 'true')
        await expect.poll(repos).toEqual([...kept].sort())
        await chip(id).click()
        await expect(chip(id)).toHaveAttribute('aria-pressed', 'false')
        await expect(results).toHaveCount(MODELS.length)
    }

    // Insieme valgono tutti: resta solo chi li passa uno per uno.
    for (const id of ['chat', 'code', 'open-licence']) await chip(id).click()
    await expect.poll(repos).toEqual([qwen, chatCoder].sort())
    await page.getByTestId('talos-lmp-weight').selectOption('1-4')
    await expect.poll(repos).toEqual([qwen])
    await expect(results).toContainText('Qwen Coder 3B')
    await expect(results).toContainText('unsloth')
    await expect(results).toContainText('downloads')
    for (const id of ['chat', 'code', 'open-licence']) {
        await expect(chip(id)).toHaveAttribute('aria-pressed', 'true')
    }

    // I filtri oggi vanno a capo: nessuno deve restare tagliato fuori dal bordo.
    const box = await filters.evaluate((node) => ({
        overflow: node.scrollWidth - node.clientWidth,
        chips: [...node.querySelectorAll('button')].map((button) => {
            const rect = button.getBoundingClientRect()
            return { left: rect.left, right: rect.right, height: rect.height }
        }),
    }))
    expect(box.overflow).toBeLessThanOrEqual(0)
    expect(box.chips).toHaveLength(3)
    for (const rect of box.chips) {
        expect(rect.left).toBeGreaterThanOrEqual(0)
        expect(rect.right).toBeLessThanOrEqual(360)
        expect(rect.height).toBeGreaterThanOrEqual(48)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
        .toBe(true)
})

test('Hugging Face has one empty secret control only on Providers and access', async ({ page }) => {
    await openModelLab(page, 'Providers and access')
    const card = page.getByTestId('talos-hf-access-card')
    await expect(card).toHaveCount(1)
    const input = page.getByTestId('talos-hf-access-input')
    await expect(input).toHaveAttribute('type', 'password')
    await expect(input).toHaveValue('')
    await expect(page.getByTestId('settings-models-providers-screen').getByTestId('talos-hf-access-input'))
        .toHaveCount(1)

    await page.getByTestId('talos-sheet-back').click()
    await page.getByTestId('talos-model-lab-destination').filter({ hasText: 'Local models' }).click()
    await expect(page.getByTestId('settings-models-local-screen').getByTestId('talos-hf-access-input'))
        .toHaveCount(0)
    await expect(page.getByTestId('settings-models-local-screen').getByTestId('talos-models-token-input'))
        .toHaveCount(0)
})

test('Hugging Face access header keeps readable copy at phone width', async ({ page }) => {
    await openModelLab(page, 'Providers and access')
    const card = page.getByTestId('talos-hf-access-card')
    const copy = page.getByTestId('talos-hf-access-copy')
    const status = page.getByTestId('talos-hf-access-status')

    await expect(copy).toBeVisible()
    await expect(status).toBeVisible()
    // Both rectangles must belong to the same animation frame.
    const { copyBox, statusBox } = await copy.evaluate((node) => ({
        copyBox: node.getBoundingClientRect().toJSON(),
        statusBox: node.querySelector('[data-testid="talos-hf-access-status"]')!.getBoundingClientRect().toJSON(),
    }))
    expect(copyBox).not.toBeNull()
    expect(statusBox).not.toBeNull()
    expect(copyBox!.width).toBeGreaterThanOrEqual(200)
    expect(statusBox!.x).toBeGreaterThanOrEqual(copyBox!.x - 1)
    expect(statusBox!.y).toBeGreaterThan(copyBox!.y)
    expect(statusBox!.y + statusBox!.height).toBeLessThanOrEqual(copyBox!.y + copyBox!.height + 1)
    expect(await card.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
})
