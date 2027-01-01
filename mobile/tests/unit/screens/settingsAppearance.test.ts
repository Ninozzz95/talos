// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createDefaultTalosMotionV6Preferences } from '@/motion-v6/defaults'
import { talosChatTextSize } from '@/lib/talosChatLayout'
import { createTalosI18n } from '@/i18n'
import Appearance from '@/components/talos/settings/TalosMobileSettingsAppearancePanel.vue'
import Launcher from '@/components/talos/settings/TalosLauncherIconDialog.vue'
import Select from '@/components/talos/ui/TalosThemedSelect.vue'

const theme = { state: reactive({ theme: 'calm', mode: 'dark' }), setTheme: vi.fn(), setMode: vi.fn() }
const settings = {
    state: reactive({
        motion_v6: createDefaultTalosMotionV6Preferences(),
        shell: { ui_font_scale: 'default', immersive_header: true, launcher_icon_follows_theme: true, streaming_animation: 'fade' },
        chat_layout: { bubble_scale: 'balanced', message_style: 'sections', mobile_window_presentation: 'drawer' },
    }),
    setMotionPreferences: vi.fn(), resetMotionPreferences: vi.fn(), setChatLayout: vi.fn(), setShell: vi.fn(),
}
const icon = {
    state: reactive<{ pending: null | { target: string } }>({ pending: null }),
    confirmNow: vi.fn(), later: vi.fn(), dismiss: vi.fn(() => { icon.state.pending = null }),
}
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => settings }))
vi.mock('@/stores/theme', () => ({ useThemeStore: () => theme }))
vi.mock('@/services/launcherIcon', () => ({ useLauncherIconController: () => icon }))
const by = (id: string) => '[data-testid="talos-' + id + '"]'
const panel = () => mount(Appearance, { attachTo: document.body })
const element = (id: string) => document.querySelector<HTMLElement>(by('launcher-icon-' + id))!
enableAutoUnmount(afterEach)
beforeEach(() => {
    document.body.replaceChildren()
    localStorage.clear()
    vi.clearAllMocks()
    settings.state.motion_v6 = createDefaultTalosMotionV6Preferences()
    settings.state.motion_v6.mode = 'complex'
    settings.state.shell.ui_font_scale = 'default'
    settings.state.chat_layout.bubble_scale = 'balanced'
    settings.state.chat_layout.message_style = 'sections'
    theme.state.theme = 'calm'
    icon.state.pending = null
})

async function motion() {
    const view = panel()
    await view.get('[data-talos-tab="motion"]').trigger('mousedown', { button: 0 })
    await flushPromises()
    expect(view.get('[data-appearance-section="motion"]').isVisible()).toBe(true)
    return view
}

describe('B17 · Appearance', () => {
    it('shows three actual swatches per theme and exactly one selected choice', async () => {
        const view = panel()
        const entries = view.findAll('[data-theme-choice]')
        expect(entries).toHaveLength(14)
        expect(entries.every(e => e.findAll('i').length === 3)).toBe(true)
        expect(view.findAll('[role=radio][aria-checked=true]')).toHaveLength(1)
        await view.get('[data-theme-choice="terminal"]').trigger('click')
        expect(theme.setTheme).toHaveBeenCalledExactlyOnceWith('terminal')
        expect(settings.setMotionPreferences).not.toHaveBeenCalled()
    })

    it('names the palette and the independent scene, and follows a later palette change', async () => {
        const { global } = await createTalosI18n()
        const view = panel()
        const preview = () => view.get(by('appearance-preview'))
        expect(preview().attributes('data-scene')).toBe('calm')
        settings.state.motion_v6.scene_override = 'terminal'
        await nextTick()
        expect(preview().attributes('data-scene')).toBe('terminal')
        expect(view.get(by('appearance-scene-caption')).text()).toContain(global.t('appearance.themeLabels.terminal'))
        theme.state.theme = 'forge'
        await nextTick()
        expect(preview().text()).toContain(global.t('appearance.themeLabels.forge'))
        expect(preview().attributes('data-scene')).toBe('terminal')
    })

    it('maps Follow theme to a null scene without touching palette or mode', () => {
        const view = panel()
        const scene = view.findAllComponents(Select).find(s => s.attributes('data-testid') === 'talos-scene-override-select')!
        scene.vm.$emit('update:modelValue', '')
        expect(settings.setMotionPreferences).toHaveBeenCalledExactlyOnceWith({ scene_override: null })
        expect(theme.setMode).not.toHaveBeenCalled()
        expect(theme.setTheme).not.toHaveBeenCalled()
    })

    it('keeps chat preview typography independent of interface scaling', async () => {
        const view = panel()
        const sample = () => view.get(by('appearance-chat-preview') + ' p').element as HTMLElement
        expect(sample().style.fontSize).toBe(talosChatTextSize('balanced'))
        settings.state.shell.ui_font_scale = 'xlarge'
        await nextTick()
        expect(sample().style.fontSize).toBe(talosChatTextSize('balanced'))
        settings.state.chat_layout.bubble_scale = 'xcompact'
        settings.state.chat_layout.message_style = 'bubbles'
        await nextTick()
        expect(sample().style.fontSize).toBe(talosChatTextSize('xcompact'))
        expect(view.get(by('appearance-chat-preview')).attributes('data-style')).toBe('bubbles')
    })

    it('keeps the production scaling options and shows their independent values', () => {
        const view = panel()
        expect(view.get(by('font-scale-select')).text()).toContain('100%')
        expect(view.get(by('chat-font-scale-select')).text()).toContain('17 px')
        const fields = view.findAllComponents(Select)
        fields[2]!.vm.$emit('update:modelValue', 'xlarge')
        fields[3]!.vm.$emit('update:modelValue', 'xcompact')
        expect(settings.setShell).toHaveBeenCalledExactlyOnceWith({ ui_font_scale: 'xlarge' })
        expect(settings.setChatLayout).toHaveBeenCalledExactlyOnceWith({ bubble_scale: 'xcompact' })
    })

    it('renders the drawer choice as translated copy and leaves its value unchanged', async () => {
        const view = panel()
        await view.get(by('appearance-advanced') + ' summary').trigger('click')
        expect(view.text()).not.toContain('appearance.windowModes.drawer')
        const field = view.findAllComponents(Select).find(s => s.props('modelValue') === 'drawer')!
        expect(field.text().trim()).not.toBe('')
        field.vm.$emit('update:modelValue', 'fullscreen')
        expect(settings.setChatLayout).toHaveBeenCalledExactlyOnceWith({ mobile_window_presentation: 'fullscreen' })
    })

    it('reports the off renderer instead of drawing a moving preview and preserves the simple promotion', async () => {
        settings.state.motion_v6.mode = 'off'
        const view = await motion()
        const preview = view.get(by('appearance-preview'))
        expect(preview.find('svg[data-scene-art]').exists()).toBe(false)
        expect(preview.attributes('data-motion')).toBe('off')
        const toggle = view.get('[role=switch]')
        expect(toggle.attributes('aria-checked')).toBe('false')
        await toggle.trigger('click')
        expect(settings.setMotionPreferences).toHaveBeenCalledExactlyOnceWith({ background_enabled: true, mode: 'simple' })
    })

    it('renders a static scene, and hides it when the preference is turned off', async () => {
        settings.state.motion_v6.mode = 'static'
        const view = await motion()
        const preview = view.get(by('appearance-preview'))
        expect(preview.attributes('data-motion')).toBe('static')
        expect(preview.find('svg[data-scene-art]').exists()).toBe(true)
        settings.state.motion_v6.background_enabled = false
        await nextTick()
        expect(preview.find('svg[data-scene-art]').exists()).toBe(false)
    })

    it('associates each of the eleven range values to its own accessible input', async () => {
        const view = await motion()
        const ranges = view.findAll('input[type=range]')
        expect(ranges).toHaveLength(11)
        expect(new Set(ranges.map(r => r.attributes('id'))).size).toBe(11)
        for (const range of ranges) {
            expect(range.attributes('aria-label')).toBeTruthy()
            expect(view.get('output[for="' + range.attributes('id') + '"]').text()).toBe((range.element as HTMLInputElement).value)
        }
        await ranges[0]!.setValue('150')
        await ranges[8]!.setValue('75')
        expect(settings.setMotionPreferences).toHaveBeenNthCalledWith(1, { speed: 150 })
        expect(settings.setMotionPreferences).toHaveBeenNthCalledWith(2, { interface: { duration_scale: 75 } })
    })

    it('shows performance limits with units and refuses out-of-contract values', async () => {
        const view = await motion()
        expect(view.get(by('motion-fps-limit')).text()).toMatch(/\d+ fps/)
        expect(view.get(by('motion-dpr-limit')).text()).toContain('×')
        const fps = view.findAllComponents(Select).find(s => s.attributes('data-testid') === 'talos-motion-fps-limit')!
        fps.vm.$emit('update:modelValue', '900')
        fps.vm.$emit('update:modelValue', '24')
        expect(settings.setMotionPreferences).toHaveBeenCalledExactlyOnceWith({ fps_cap: 24 })
    })

    it('links motion reset to its consequence and leaves color and typography intact', async () => {
        const view = await motion()
        const reset = view.get(by('motion-reset'))
        expect(view.get('#' + reset.attributes('aria-describedby')).text().length).toBeGreaterThan(30)
        await reset.trigger('click')
        expect(settings.resetMotionPreferences).toHaveBeenCalledOnce()
        expect(theme.setTheme).not.toHaveBeenCalled()
        expect(settings.setShell).not.toHaveBeenCalled()
        expect(settings.setChatLayout).not.toHaveBeenCalled()
    })

    it('writes one change to a motion category and remembers the chosen tab', async () => {
        const view = await motion()
        expect(view.findAll('fieldset [role=switch]')).toHaveLength(6)
        await view.get('fieldset [role=switch]').trigger('click')
        expect(settings.setMotionPreferences).toHaveBeenCalledExactlyOnceWith({ interface: { categories: { windows: false } } })
        view.unmount()
        expect(panel().get('[data-talos-tab="motion"]').attributes('aria-selected')).toBe('true')
    })
})

describe('B17 · Launcher icon consent', () => {
    it('keeps the host active until the prompt opens, traps focus and returns it on Escape', async () => {
        const host = document.createElement('main')
        host.id = 'app'
        const opener = document.createElement('button')
        host.append(opener)
        document.body.append(host)
        opener.focus()
        mount(Launcher, { attachTo: document.body })
        expect(host.hasAttribute('inert')).toBe(false)
        icon.state.pending = { target: 'paper' }
        await flushPromises()
        expect(host.hasAttribute('inert')).toBe(true)
        expect(element('dialog').contains(document.activeElement)).toBe(true)
        element('dismiss').focus()
        element('dismiss').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
        expect(document.activeElement).toBe(element('restart'))
        element('restart').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        await flushPromises()
        expect(icon.dismiss).toHaveBeenCalledOnce()
        expect(icon.confirmNow).not.toHaveBeenCalled()
        expect(icon.later).not.toHaveBeenCalled()
        expect(host.hasAttribute('inert')).toBe(false)
        expect(document.activeElement).toBe(opener)
    })

    it('contains reverse tabbing from the initial prompt before any action has focus', async () => {
        icon.state.pending = { target: 'paper' }
        mount(Launcher, { attachTo: document.body })
        await flushPromises()
        expect(document.activeElement).toBe(element('dialog'))
        const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true, bubbles: true })
        element('dialog').dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
        expect(document.activeElement).toBe(element('dismiss'))
        expect(icon.dismiss).not.toHaveBeenCalled()
        expect(icon.confirmNow).not.toHaveBeenCalled()
    })

    it.each(['restart', 'later', 'dismiss'])('retains the native preview and routes only %s to the controller', (choice) => {
        icon.state.pending = { target: 'terminal' }
        mount(Launcher, { attachTo: document.body })
        expect(element('final-frame')).toBeTruthy()
        expect(element('dialog').getAttribute('aria-describedby')).toBeTruthy()
        element(choice).click()
        expect(icon.confirmNow).toHaveBeenCalledTimes(choice === 'restart' ? 1 : 0)
        expect(icon.later).toHaveBeenCalledTimes(choice === 'later' ? 1 : 0)
        expect(icon.dismiss).toHaveBeenCalledTimes(choice === 'dismiss' ? 1 : 0)
    })
})
