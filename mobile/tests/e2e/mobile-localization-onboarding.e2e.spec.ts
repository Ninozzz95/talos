import { expect, test } from '@playwright/test'

const EMPTY_STATE = { cookies: [], origins: [] }

test.use({
    locale: 'it-IT',
    storageState: EMPTY_STATE,
})

test('system locale, explicit override and dedicated setting share one persistent contract', async ({ page }) => {
    // A browser has no `TalosLlama` plugin and would report the local catalogue as unread: this stands in for a phone with
    // no local models, as in mobile-f2-journeys.
    await page.addInitScript(() => {
        (window as unknown as { Capacitor: unknown }).Capacitor = {
            PluginHeaders: [{ name: 'TalosLlama', methods: [{ name: 'installed', rtype: 'promise' }] }],
            nativePromise: async () => ({ models: [], unreadable: [] }),
        }
    })
    await page.goto('/')

    const intro = page.locator('[data-testid="talos-intro-modal"]')
    await expect(intro).toBeVisible({ timeout: 15_000 })
    await expect(intro.getByRole('heading', { name: 'Scegli la tua lingua' })).toBeVisible()
    await expect(intro.locator('[data-language-mode="system"]')).toHaveAttribute('aria-checked', 'true')

    await intro.locator('[data-language-mode="en"]').click()
    await expect(intro.getByRole('heading', { name: 'Choose your language' })).toBeVisible()
    await expect(intro.locator('[data-language-mode="en"]')).toHaveAttribute('aria-checked', 'true')
    await intro.locator('[data-testid="talos-setup-skip"]').click()
    // The chat is not drawn under the introduction (9a1e23870): it speaks the chosen language as soon as it is uncovered.
    // While the chat loads, its progress row is a status too: pick the one with this sentence.
    await expect(page.getByRole('status').filter({
        hasText: 'Add a profile or choose a local model.',
    })).toBeVisible()

    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.locator('[data-testid="talos-mobile-sidebar"]')
        .getByRole('button', { name: 'Open Settings' })
        .click()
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
    const languagePanel = page.locator('[data-testid="talos-settings-language"]')
    await expect(languagePanel).toBeVisible()
    await expect(languagePanel.locator('[data-language-mode="en"]')).toHaveAttribute('aria-checked', 'true')

    await languagePanel.locator('[data-language-mode="system"]').click()
    await expect(languagePanel.locator('[data-language-mode="system"]')).toHaveAttribute('aria-checked', 'true')
    await expect(page.getByRole('dialog', { name: 'Impostazioni', exact: true })).toBeVisible()

    // The language panel has its own address, so the reload lands back on it.
    await page.reload()
    await expect(page.getByRole('dialog', { name: 'Impostazioni', exact: true })).toBeVisible({ timeout: 15_000 })
    await expect(languagePanel).toBeVisible()
    await expect(page.locator('[data-testid="talos-settings-language"] [data-language-mode="system"]'))
        .toHaveAttribute('aria-checked', 'true')

    // And back in the chat, the language of the device again.
    await page.goto('/')
    await expect(page.getByRole('status').filter({
        hasText: 'Aggiungi un profilo o scegli un modello locale.',
    })).toBeVisible({ timeout: 15_000 })
})
