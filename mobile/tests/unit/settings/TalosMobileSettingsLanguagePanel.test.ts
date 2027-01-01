// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import TalosMobileSettingsLanguagePanel from '@/components/talos/settings/TalosMobileSettingsLanguagePanel.vue'

const setMode = vi.fn(async () => {})

vi.mock('@/i18n', () => ({
    useTalosLocalization: () => ({
        state: reactive({
            mode: 'system',
            locale: 'it',
            systemLocale: 'it',
            switching: false,
            error: null,
        }),
        setMode,
    }),
    talosT: (key: string) => key,
}))

describe('TalosMobileSettingsLanguagePanel', () => {
    it('I18N-03 exposes system, Italian and English as one dedicated setting', async () => {
        const wrapper = mount(TalosMobileSettingsLanguagePanel)
        const choices = wrapper.findAll('[data-testid="talos-language-choice"]')

        expect(choices).toHaveLength(3)
        expect(choices.map(choice => choice.attributes('data-language-mode'))).toEqual([
            'system',
            'it',
            'en',
        ])
        expect(choices[0]!.attributes('aria-checked')).toBe('true')

        await choices[2]!.trigger('click')
        expect(setMode).toHaveBeenCalledWith('en')
    })

    // The first run shows this panel without the settings page: rules that arrive only with the page leave it unstyled there.
    it('brings its own rules, so the first run looks like Settings', () => {
        const settings = resolve(__dirname, '../../../src/components/talos/settings')
        const panel = readFileSync(resolve(settings, 'TalosMobileSettingsLanguagePanel.vue'), 'utf8')
        const own = [...panel.matchAll(/^import '(\.\/[^']+\.css)'/gmu)]
            .map(match => readFileSync(resolve(settings, match[1]!), 'utf8'))
            .join('\n')

        expect(own).toMatch(/\.settings-language \[role="radio"\] \{[^}]*min-height: 3rem;/u)
        expect(own).toMatch(/\.settings-language \[role="radio"\]:focus-visible/u)
        expect(readFileSync(resolve(settings, 'settingsCenter.css'), 'utf8')).not.toContain('.settings-language')
    })
})

