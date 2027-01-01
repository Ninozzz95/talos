// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import Activity from '@/components/chat/TalosMobileBrowserActivity.vue'
import Gallery from '@/components/chat/TalosMobileBrowserScreenshotEvidence.vue'
import Panel from '@/components/talos/settings/TalosMobileSettingsBrowserPanel.vue'
import Select from '@/components/talos/ui/TalosThemedSelect.vue'
import Switch from '@/components/talos/ui/TalosThemedSwitch.vue'
import type { TalosMobileBrowserActivityView } from '@/components/chat/mobileChatTypes'
import { parseTalosMobileBrowserEvidenceEnvelope, TALOS_MOBILE_BROWSER_EVIDENCE_CONTRACT } from '@/lib/browser/browserContracts'

const { openLink, save } = vi.hoisted(() => ({ openLink: vi.fn(), save: vi.fn() }))
vi.mock('@/services/inAppBrowserService', () => ({ openTalosLinkOnce: openLink }))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({
        state: { browser: { hmi_mode: 'read_only', presentation: 'isolated_webview', developer_untrusted_evidence: false } },
        setBrowserPreferences: save,
    }),
}))
afterEach(() => {
    document.body.replaceChildren()
    vi.clearAllMocks()
})
enableAutoUnmount(afterEach)

function activity(n: number, source = true): TalosMobileBrowserActivityView {
    const id = 'capture-' + n
    const time = '2026-12-28T10:42:00.000Z'
    const evidence = parseTalosMobileBrowserEvidenceEnvelope({
        contract: TALOS_MOBILE_BROWSER_EVIDENCE_CONTRACT, source: 'trusted_node',
        activity: { id, operation: 'screenshot', status: 'succeeded', label: id, run_id: null,
            browser_session_id: 'session', artifact_ids: [id], occurred_at: time },
        artifacts: [{ id, type: 'screenshot', media_type: 'image/png', preview_uri: 'data:image/png;base64,AAAA',
            sha256: null, width: 640, height: 480, source_url: source ? 'https://site.example/item/' + n + '?q=private' : null,
            created_at: time }],
        snapshot: null, retry: null,
    })
    return { id, operation: 'screenshot', status: 'succeeded', occurred_at: time, evidence, failure_code: null }
}

const frame = () => document.querySelector<HTMLElement>('[data-testid="talos-mobile-browser-frame"]')!
const live = () => frame().querySelector<HTMLButtonElement>('[data-testid="talos-mobile-browser-open-live"]')
const nextCapture = () => frame().querySelector<HTMLButtonElement>('button[aria-label^="Next"], button[aria-label$="successiva"]')!
async function show() {
    const root = document.createElement('main')
    root.id = 'app'
    document.body.append(root)
    const w = mount(Gallery, { attachTo: root, props: { activities: [activity(1), activity(2, false)] } })
    const trigger = w.get<HTMLButtonElement>('[data-testid="browser-evidence-open-capture-1"]')
    trigger.element.focus()
    await trigger.trigger('click')
    await nextTick()
    return { w, root, trigger }
}

describe('B13 · browser nella chat', () => {
    it('espande solo le ultime quattro operazioni e conserva avvisi e catture quando le si nasconde', async () => {
        const invalid = { ...activity(6), evidence: null, failure_code: 'TALOS_BROWSER_EVIDENCE_INVALID' as const }
        const w = mount(Activity, { props: { activities: [...[1, 2, 3, 4, 5].map(i => activity(i)), invalid] } })
        const toggle = w.get('button[aria-controls]')
        const list = w.get('#' + toggle.attributes('aria-controls'))
        expect(toggle.attributes('aria-expanded')).toBe('true')
        expect(list.findAll('li')).toHaveLength(4)
        await toggle.trigger('click')
        expect(toggle.attributes('aria-expanded')).toBe('false')
        expect(list.isVisible()).toBe(false)
        expect(w.get('[role="alert"]').isVisible()).toBe(true)
        await vi.waitFor(() => expect(w.findAll('figure button')).toHaveLength(2), { timeout: 3000 })
        expect(w.get('figure').isVisible()).toBe(true)
        expect(w.find('[data-testid="talos-mobile-browser-raw-trigger"]').exists()).toBe(false)
    })

    it('numera le ultime due miniature sull’intera galleria di otto immagini distinte', () => {
        const activities = Array.from({ length: 10 }, (_, n) => activity(n))
        const w = mount(Gallery, { props: { activities: [...activities, activity(9)] } })
        const buttons = w.findAll('figure button')
        expect(buttons).toHaveLength(2)
        expect(buttons[0].attributes('aria-label')).toMatch(/7\D+8/)
        expect(buttons[1].get('img').attributes('alt')).toMatch(/8\D+8/)
    })

    it('mostra il dominio senza dati di ricerca, espone lo zoom e con Esc restituisce il fuoco', async () => {
        const { root, trigger } = await show()
        expect(root.hasAttribute('inert')).toBe(true)
        expect(frame().textContent).toContain('site.example')
        expect(frame().textContent).not.toContain('private')
        const zoom = frame().querySelector<HTMLButtonElement>('[data-testid="browser-zoom-in"]')!
        zoom.click()
        await nextTick()
        expect(frame().dataset.zoom).toBe('1.5')
        expect(frame().querySelector('output')?.textContent).toContain('150%')
        expect(frame().querySelector('[data-testid="browser-capture-viewport"]')?.getAttribute('tabindex')).toBe('0')
        frame().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        await nextTick()
        expect(frame()).toBeNull()
        expect(root.hasAttribute('inert')).toBe(false)
        expect(document.activeElement).toBe(trigger.element)
    })

    it('usa il browser di sistema e rimuove l’errore della cattura precedente', async () => {
        await show()
        openLink.mockResolvedValueOnce(false)
        live()!.click()
        await vi.waitFor(() => expect(frame().querySelector('[role="alert"]')).toBeTruthy())
        expect(openLink).toHaveBeenCalledWith('https://site.example/item/1?q=private', 'system_browser')
        nextCapture().click()
        await nextTick()
        expect(frame().querySelector('[role="alert"]')).toBeNull()
        expect(live()).toBeNull()
        expect(frame().dataset.zoom).toBe('1')
    })

    it('gestisce un’immagine illeggibile lasciando raggiungibili la sorgente e le altre catture', async () => {
        await show()
        frame().querySelector('img')!.dispatchEvent(new Event('error'))
        await nextTick()
        expect(frame().querySelector('[role="alert"]')).toBeTruthy()
        expect(live()).not.toBeNull()
        nextCapture().click()
        await nextTick()
        expect(frame().querySelector('[role="alert"]')).toBeNull()
        expect(frame().querySelector('img')).not.toBeNull()
    })

    it('recupera un’immagine aggiornata anche se conserva lo stesso identificativo', async () => {
        const { w } = await show()
        frame().querySelector('img')!.dispatchEvent(new Event('error'))
        await nextTick()
        expect(frame().querySelector('img')).toBeNull()
        const updated = activity(1)
        const uri = 'data:image/png;base64,BBBB'
        const evidence = { ...updated.evidence!, artifacts: [{ ...updated.evidence!.artifacts[0]!, preview_uri: uri }] }
        await w.setProps({ activities: [{ ...updated, evidence }, activity(2, false)] })
        expect(frame().querySelector('img')?.getAttribute('src')).toBe(uri)
        expect(frame().querySelector('[role="alert"]')).toBeNull()
    })

    it('conserva il fuoco su zoom in caso di errore e permette subito Esc', async () => {
        const { trigger } = await show()
        const zoom = frame().querySelector<HTMLButtonElement>('[data-testid="browser-zoom-in"]')!
        zoom.focus()
        zoom.click()
        await nextTick()
        frame().querySelector('img')!.dispatchEvent(new Event('error'))
        await nextTick()
        expect(zoom.getAttribute('aria-disabled')).toBe('true')
        expect(document.activeElement).toBe(zoom)
        zoom.click()
        await nextTick()
        expect(frame().dataset.zoom).toBe('1')
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        await nextTick()
        expect(frame()).toBeNull()
        expect(document.activeElement).toBe(trigger.element)
    })

    it('ignora un errore tardivo e ripristina lo zoom passando alla cattura senza indirizzo', async () => {
        await show()
        let settle!: (ok: boolean) => void
        openLink.mockReturnValueOnce(new Promise<boolean>(resolve => { settle = resolve }))
        live()!.click()
        await vi.waitFor(() => expect(openLink).toHaveBeenCalledOnce())
        const zoom = frame().querySelector<HTMLButtonElement>('[data-testid="browser-zoom-in"]')!
        for (let i = 0; i < 6; i += 1) {
            zoom.click()
            await nextTick()
        }
        expect(zoom.getAttribute('aria-disabled')).toBe('true')
        zoom.click()
        await nextTick()
        expect(frame().dataset.zoom).toBe('4')
        nextCapture().click()
        await nextTick()
        settle(false)
        await flushPromises()
        expect(frame().querySelector('[role="alert"]')).toBeNull()
        expect(frame().dataset.zoom).toBe('1')
        expect(live()).toBeNull()
        nextCapture().click()
        await nextTick()
        expect(live()).not.toBeNull()
    })
})

it('associa il riepilogo alla modalità attiva e mantiene le preferenze e il vincolo di sviluppo', async () => {
    const w = mount(Panel)
    const [policy, presentation] = w.findAllComponents(Select)
    expect(w.findComponent(Switch).exists()).toBe(false)
    expect(w.get('[role="status"]').text()).toMatch(/read|leggere/i)
    policy.vm.$emit('update:modelValue', 'read_only')
    presentation.vm.$emit('update:modelValue', 'system_browser')
    policy.vm.$emit('update:modelValue', 'invalid')
    await w.setProps({ developmentMode: true })
    w.getComponent(Switch).vm.$emit('update:modelValue', true)
    await flushPromises()
    expect(save.mock.calls).toEqual([[{ hmi_mode: 'read_only' }], [{ presentation: 'system_browser' }], [{ developer_untrusted_evidence: true }]])
})
