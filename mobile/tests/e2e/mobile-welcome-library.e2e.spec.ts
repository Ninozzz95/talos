import { expect, test, type Page } from '@playwright/test'
import { closeToolSheet } from './toolSheet'

// The home has one fixed title and one line under it, in every season; the date only changes the decoration.
const ENGLISH = {
    title: 'What shall we do today?',
}
const ITALIAN = {
    title: 'Cosa facciamo oggi?',
}

const HERO = '[data-testid="talos-empty-brand"]'
const SHEET = '[data-testid="talos-mobile-tool-sheet"]'

async function waitForBoot(page: Page): Promise<void> {
    const boot = page.locator('[data-testid="talos-boot-logo"]')
    await boot.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => undefined)
    await boot.waitFor({ state: 'detached', timeout: 15_000 })
    await expect(page.getByTestId('talos-mobile-composer')).toBeVisible()
}

async function createPersistedEmptyChat(page: Page): Promise<void> {
    await page.getByTestId('talos-mobile-header').getByLabel('Chat options').click()
    await page.getByRole('menuitem', { name: 'New chat' }).click()
    await expect(page.locator(HERO)).toBeVisible()
}

async function openLanguageSettings(page: Page): Promise<void> {
    await page.getByLabel('Open menu').click()
    await page.locator('[data-testid="talos-mobile-sidebar"]')
        .getByLabel('Open Settings').click()
    await expect(page.locator(SHEET)).toBeVisible()
    /*
     * ⛔ Si porta la voce SOTTO GLI OCCHI prima di toccarla.
     *
     * Le impostazioni sono una lista lunga dentro uno scorrevole. La voce
     * si trova nel DOM ma non diventa mai «visible, enabled and stable»
     * per Playwright, che aspetta sessanta secondi e poi rinuncia — pur
     * essendo cliccabile, come ho verificato sondando la pagina viva.
     */
    await page.locator('[data-settings-tab="language"]').scrollIntoViewIfNeeded()
    await page.locator('[data-settings-tab="language"]').click()
    await expect(page.locator('[data-testid="talos-settings-language"]')).toBeVisible()
}

async function closeSettings(page: Page): Promise<void> {
    await closeToolSheet(page)
    await expect(page.locator(SHEET)).toHaveCount(0)
}

test.use({ locale: 'en-US', contextOptions: { reducedMotion: 'reduce' } })

test('WELCOME-E2E-01/02/03 keeps the localized title and the Christmas decoration on phone, reload and tablet', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 25, 10, 0, 0))
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await waitForBoot(page)
    await createPersistedEmptyChat(page)

    const hero = page.locator(HERO)
    const heading = hero.getByRole('heading', { level: 1 })
    await expect(heading).toHaveText(ENGLISH.title)
    // the subtitle belongs to the temporary chat only (PR 57)
    await expect(hero.getByTestId('talos-home-subtitle')).toHaveCount(0)
    const decoration = hero.getByTestId('talos-welcome-easter-egg')
    await expect(decoration).toHaveAttribute('data-welcome-easter-egg', 'gift')

    await expect(decoration).toHaveAttribute('aria-hidden', 'true')
    await expect(decoration.locator('svg.lucide-gift')).toHaveCount(1)
    expect(await decoration.evaluate(element => element.getAnimations().length)).toBe(0)

    await openLanguageSettings(page)
    await page.locator('[data-testid="talos-settings-language"] [data-language-mode="it"]').click()
    await closeSettings(page)
    await expect(heading).toHaveText(ITALIAN.title)

    await page.reload()
    await waitForBoot(page)
    await expect(heading).toHaveText(ITALIAN.title)

    await page.setViewportSize({ width: 1024, height: 768 })
    await expect(heading).toBeVisible()
    await expect(heading).toHaveText(ITALIAN.title)
    await expect(page.locator(HERO).getByTestId('talos-welcome-easter-egg'))
        .toHaveAttribute('data-welcome-easter-egg', 'gift')
    await expect(page.getByTestId('talos-mobile-composer')).toBeVisible()
})
