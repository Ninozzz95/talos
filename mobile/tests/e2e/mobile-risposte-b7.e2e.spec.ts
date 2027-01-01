import { expect, test, type Locator } from '@playwright/test'
import { mockChatProvider, sendChatMessage, TALOS_PROVIDER_STATE } from './chatFixtures'

test.use({ storageState: TALOS_PROVIDER_STATE, viewport: { width: 320, height: 740 } })

const end = 'Comparison complete.'
const reply = [
    '## Deployment times',
    '| Job | Build | Tests | Deploy |\n| --- | --- | --- | --- |\n| API | 12 s | 24 s | 8 s |\n| Web | 19 s | 14 s | 7 s |',
    '```python\nprint("Deployment times for the API and the web application")\n```',
    end,
].join('\n\n')

async function checkTargets(buttons: Locator, count: number) {
    await expect(buttons).toHaveCount(count)
    for (const button of await buttons.all()) {
        await expect(button).toBeVisible()
        const size = await button.evaluate((el: HTMLElement) => Math.min(el.offsetWidth, el.offsetHeight))
        expect(size).toBeGreaterThanOrEqual(48)
    }
}

test('a narrow reply keeps the row label, scrolls code locally and exposes the chat actions', async ({ page }) => {
    await mockChatProvider(page, reply)
    await page.goto('/')
    await sendChatMessage(page, 'Compare our two deployments.', end)
    const answer = page.locator('article[data-message-kind="assistant"]').filter({ hasText: end })
    await expect(answer).toBeVisible()
    const region = answer.getByRole('region', { name: 'Scrollable message table' })
    const label = region.getByRole('columnheader', { name: 'Job' })
    await expect(label).toHaveCSS('position', 'sticky')
    const left = await label.evaluate(el => el.getBoundingClientRect().left)
    await region.evaluate(el => { el.scrollLeft = el.scrollWidth })
    expect(await region.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
    expect(await label.evaluate(el => el.getBoundingClientRect().left)).toBeCloseTo(left, 0)
    await expect(region.getByRole('cell', { name: 'API' })).toHaveCSS('position', 'sticky')

    const code = answer.locator('pre')
    await code.evaluate(el => { el.scrollLeft = el.scrollWidth })
    expect(await code.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
    const header = answer.getByRole('button', { name: 'Copy code' }).locator('..')
    await expect(header).toHaveCSS('position', 'sticky')
    await checkTargets(header.getByRole('button'), 2)
    await checkTargets(answer.getByTestId('talos-message-actions').getByRole('button'), 5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)

    await answer.getByTestId('talos-message-overflow').click()
    const sheet = page.getByTestId('talos-message-actions-sheet')
    await checkTargets(sheet.getByRole('list').getByRole('button'), 4)
    await sheet.getByTestId('talos-message-select-text').click()
    await expect(page.getByTestId('talos-message-select-sheet-text')).toContainText(end)
})
