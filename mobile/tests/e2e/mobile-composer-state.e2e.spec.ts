import { expect, test, type Page } from '@playwright/test'
import { openAiCompletionFulfill } from './completionMock'
import { closeToolSheet } from './toolSheet'

const MENU = '[aria-label="Open menu"]'
const SIDEBAR = '[data-testid="talos-mobile-sidebar"]'
const SHEET = '[data-testid="talos-mobile-tool-sheet"]'

async function configureReasoningModel(page: Page): Promise<void> {
    await page.route('https://api.openai.com/v1/models', async (route) => {
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                data: [{
                    id: 'gpt-e2e-reasoner',
                    name: 'GPT E2E Reasoner',
                    supported_parameters: ['reasoning_effort'],
                }],
            }),
        })
    })
    await page.route('https://api.openai.com/v1/responses', async (route) => {
        await route.fulfill(openAiCompletionFulfill(
            route.request().postDataJSON() as Record<string, unknown>,
            'gpt-e2e-reasoner',
            'The draft arrived.',
        ))
    })

    await page.goto('/')
    await page.locator(MENU).click()
    await page.locator(`${SIDEBAR} [aria-label="Open Settings"]`).click()
    await expect(page.locator(SHEET)).toBeVisible()
    await page.getByTestId('settings-model-lab-link').click()
    await page.getByTestId('talos-model-lab-destination').filter({ hasText: 'Providers and access' }).click()
    await expect(page.getByTestId('settings-models-providers-screen')).toBeVisible()
    if (await page.locator('[data-provider="openai"] button[aria-controls="provider-openai-body"]').getAttribute('aria-expanded') === 'false') await page.locator('[data-provider="openai"] button[aria-controls="provider-openai-body"]').click()
    await page.getByLabel('OpenAI API key').fill('e2e-composer-openai-key')
    await page.getByLabel('Save OpenAI key').click()
    await expect(page.getByText('1 model available', { exact: true })).toBeVisible()

    await page.getByTestId('talos-sheet-back').click()
    await page.getByTestId('talos-model-lab-destination').filter({ hasText: 'Model catalog' }).click()
    const model = page.locator('[data-model-card][data-model-id="openai:gpt-e2e-reasoner"]')
    await expect(model).toBeVisible()
    await model.getByRole('button', { name: /Use .* as default model/ }).click()
    await page.getByTestId('talos-sheet-back').click()
    await page.getByTestId('talos-sheet-back').click()
    await closeToolSheet(page)
    await expect(page.locator(SHEET)).toHaveCount(0)
}

async function verifyDurableComposerState(page: Page, viewport: { width: number; height: number }): Promise<void> {
    await page.setViewportSize(viewport)
    await configureReasoningModel(page)

    const composer = page.getByLabel('Message TALOS')
    await composer.fill('Keep this unsent mobile draft exactly.')

    // The effort lives in the model sheet, on one slider: a level other than Off also turns extended thinking on.
    const modelChip = page.getByTestId('talos-composer-model-chip')
    const modelSheet = page.getByRole('dialog', { name: 'Model & reasoning' })
    const effortSlider = modelSheet.getByTestId('talos-mobile-effort-slider')
    await modelChip.click()
    await expect(modelSheet).toBeVisible()
    await effortSlider.getByRole('slider').focus()
    // From the lowest level up, so the choice is a real gesture whatever level is proposed first.
    await page.keyboard.press('Home')
    for (let step = 0; step < 8 && await effortSlider.getAttribute('data-value') !== 'medium'; step += 1) {
        await page.keyboard.press('ArrowRight')
    }
    await expect(effortSlider).toHaveAttribute('data-value', 'medium')
    await expect(modelSheet.getByTestId('talos-mobile-effort-selected')).toHaveText('Medium')
    // Showing the reasoning is on by default: the choice that has to survive is the other one.
    const showReasoning = modelSheet.getByTestId('talos-mobile-show-reasoning')
    await expect(showReasoning).toHaveAttribute('aria-checked', 'true')
    await showReasoning.click()
    await expect(showReasoning).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('Escape')
    await expect(modelSheet).toHaveCount(0)

    await page.waitForTimeout(500)
    await expect(page.locator(SHEET)).toHaveCount(0)
    await page.reload()

    await expect(composer).toHaveValue('Keep this unsent mobile draft exactly.', { timeout: 15_000 })
    // At rest the composer is a single line: its tools, the model chip among them, come back with the focus.
    await composer.click()
    await expect(modelChip).toHaveAttribute('title', 'GPT E2E Reasoner')
    await expect(modelChip).toHaveAttribute('aria-label', 'Choose model profile: GPT E2E Reasoner · Medium')
    await expect(page.locator(SHEET)).toHaveCount(0)
    await expect(modelSheet).toHaveCount(0)

    await modelChip.click()
    await expect(effortSlider).toHaveAttribute('data-value', 'medium')
    await expect(modelSheet.getByTestId('talos-mobile-effort-selected')).toHaveText('Medium')
    await expect(showReasoning).toHaveAttribute('aria-checked', 'false')
    await page.keyboard.press('Escape')
    await expect(modelSheet).toHaveCount(0)

    // What the screen promises is what leaves: the draft goes out with the restored model and effort.
    const sent = page.waitForRequest('https://api.openai.com/v1/responses')
    await expect(page.getByTestId('talos-composer-action')).toBeEnabled({ timeout: 15_000 })
    await composer.press('Enter')
    const wire = (await sent).postDataJSON() as { model?: string; reasoning?: { effort?: string } }
    expect(wire.model).toBe('gpt-e2e-reasoner')
    expect(wire.reasoning?.effort).toBe('medium')
    expect(JSON.stringify(wire)).toContain('Keep this unsent mobile draft exactly.')
    await expect(page.getByText('The draft arrived.', { exact: true })).toBeVisible()

    await composer.click()
    await modelChip.click()
    await modelSheet.getByRole('button', { name: 'Open Model Lab', exact: true }).click()

    await expect(page).toHaveURL(/\/settings\/models$/)
    await expect(page.locator(SHEET)).toHaveCount(1)
    await expect(page.getByTestId('talos-model-lab-hub')).toBeVisible()

    const horizontalOverflow = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
    ))
    expect(horizontalOverflow).toBeLessThanOrEqual(0)
}

test('persists draft and model controls across reload without opening unrelated UI', async ({ page }) => {
    await verifyDurableComposerState(page, { width: 390, height: 844 })
})

test('keeps the durable composer and direct Model Lab path reachable at 360x640', async ({ page }) => {
    await verifyDurableComposerState(page, { width: 360, height: 640 })
})
