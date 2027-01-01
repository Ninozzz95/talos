import { expect, test } from '@playwright/test'
import { TALOS_AGENT_TOOL_CONTROLS } from '../../src/lib/tools/toolControlCatalog'

test.use({
    storageState: {
        cookies: [],
        origins: [{
            origin: 'http://127.0.0.1:4173',
            localStorage: [{
                name: 'CapacitorStorage.talos.mobile.settings',
                value: JSON.stringify({
                    defaults_v3: true,
                    presentation_v2: true,
                    onboarding: {
                        intro_version: 4,
                        intro_outcome: 'completed',
                        setup_dismissed: true,
                    },
                    shell: { immersive_header: false, composer_drawer: false },
                }),
            }],
        }],
    },
})

test('AGENT-TOOLS-09 switches and enabled count survive reload', async ({ page }) => {
    // The catalogue says how many rows there must be; the two names below are the only ones off by default.
    const total = TALOS_AGENT_TOOL_CONTROLS.length
    await page.goto('/')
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
    await page.locator('[data-settings-tab="agent_tools"]').scrollIntoViewIfNeeded()
    await page.locator('[data-settings-tab="agent_tools"]').click()

    const panel = page.getByTestId('talos-settings-agent-tools')
    await expect(panel).toBeVisible()
    await expect(panel.locator('[data-agent-tool]')).toHaveCount(total)
    await expect(panel).toContainText(`${total - 2} of ${total} enabled`)

    // The confirmation-gated policy mutation (R8-D) and driving the screen are
    // intentionally disabled by default; every other tool starts enabled.
    const policyUpdate = panel.locator(
        '[data-agent-tool="library_context_policy_update"] [role="switch"]',
    )
    await expect(policyUpdate).not.toBeChecked()
    await expect(panel.locator('[data-agent-tool="device_screen_drive"] [role="switch"]')).not.toBeChecked()

    // The Library group is the first one, and the first group starts open.
    await expect(panel.locator('[data-agent-tool-group="library"]')).toHaveAttribute('aria-expanded', 'true')
    // `library_search` is `library_find` today (toolControlCatalog.ts).
    const libraryFind = panel.locator('[data-agent-tool="library_find"] [role="switch"]')
    await expect(libraryFind).toBeChecked()
    await libraryFind.click()
    await expect(libraryFind).not.toBeChecked()
    await expect(panel).toContainText(`${total - 3} of ${total} enabled`)

    // The panel has its own address, so the reload lands back on it.
    await page.reload()
    const reloadedPanel = page.getByTestId('talos-settings-agent-tools')
    await expect(reloadedPanel).toBeVisible()
    await expect(reloadedPanel.locator('[data-agent-tool="library_find"] [role="switch"]'))
        .not.toBeChecked()
    await expect(reloadedPanel.locator(
        '[data-agent-tool="library_context_policy_update"] [role="switch"]',
    )).not.toBeChecked()
    await expect(reloadedPanel).toContainText(`${total - 3} of ${total} enabled`)
})
