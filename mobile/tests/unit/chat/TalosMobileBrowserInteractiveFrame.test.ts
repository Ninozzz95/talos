// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const apri = vi.hoisted(() => vi.fn<(url: string, presentation?: string) => Promise<boolean>>())
vi.mock('@/services/inAppBrowserService', () => ({ openTalosLinkOnce: apri }))
import TalosMobileBrowserInteractiveFrame from '@/components/chat/TalosMobileBrowserInteractiveFrame.vue'
import type { TalosMobileBrowserEvidenceArtifact } from '@/lib/browser/browserContracts'

const artifacts: TalosMobileBrowserEvidenceArtifact[] = [
    {
        id: 'artifact-1', type: 'screenshot', media_type: 'image/png',
        preview_uri: 'data:image/png;base64,iVBORw0KGgo=', sha256: 'a'.repeat(64),
        width: 1000, height: 500, source_url: 'https://example.com/one',
        created_at: '2026-07-22T12:00:00.000Z',
    },
    {
        id: 'artifact-2', type: 'screenshot', media_type: 'image/png',
        preview_uri: 'data:image/png;base64,iVBORw0KGgo=', sha256: 'b'.repeat(64),
        width: 1000, height: 500, source_url: 'https://example.com/two',
        created_at: '2026-07-22T12:00:01.000Z',
    },
]

describe('TalosMobileBrowserInteractiveFrame', () => {
    beforeEach(() => {
        apri.mockReset()
        apri.mockResolvedValue(true)
    })

    it('opens an accessible Dialog, navigates captures and clamps zoom', async () => {
        const wrapper = mount(TalosMobileBrowserInteractiveFrame, {
            attachTo: document.body,
            props: { artifacts },
        })
        wrapper.vm.openArtifact('artifact-1')
        await flushPromises()

        const frame = document.body.querySelector('[data-testid="talos-mobile-browser-frame"]')!
        expect(frame).not.toBeNull()
        expect(frame.textContent).toContain('Capture 1 of 2')
        expect(frame.textContent).not.toContain('Trusted interaction unavailable')

        const zoomIn = document.body.querySelector('[aria-label="Zoom browser capture in"]') as HTMLButtonElement
        for (let index = 0; index < 10; index += 1) zoomIn.click()
        await flushPromises()
        expect(frame.getAttribute('data-zoom')).toBe('4')
        ;(document.body.querySelector('[aria-label="Next browser capture"]') as HTMLButtonElement).click()
        await flushPromises()
        expect(frame.textContent).toContain('Capture 2 of 2')
        wrapper.unmount()
    })

    it("opens the live page in the user's own browser and offers no dead Retry", async () => {
        const wrapper = mount(TalosMobileBrowserInteractiveFrame, {
            attachTo: document.body,
            props: { artifacts },
        })
        wrapper.vm.openArtifact('artifact-2')
        await flushPromises()

        expect(document.body.querySelector('[aria-label="Retry browser action on current frame"]')).toBeNull()
        expect(document.body.querySelector('.cursor-crosshair')).toBeNull()
        const live = document.body.querySelector('[data-testid="talos-mobile-browser-open-live"]') as HTMLButtonElement
        expect(live.textContent).toContain('Open live page')
        live.click()
        await flushPromises()

        expect(apri).toHaveBeenCalledTimes(1)
        expect(apri).toHaveBeenCalledWith('https://example.com/two', 'system_browser')
        expect(wrapper.emitted('openLive')).toBeUndefined()
        expect(document.body.querySelector('[data-testid="talos-mobile-browser-frame"] [role="alert"]')).toBeNull()
        wrapper.unmount()
    })

    it('says so when the page will not open instead of staying silent', async () => {
        apri.mockResolvedValue(false)
        const wrapper = mount(TalosMobileBrowserInteractiveFrame, {
            attachTo: document.body,
            props: { artifacts },
        })
        wrapper.vm.openArtifact('artifact-1')
        await flushPromises()
        ;(document.body.querySelector('[data-testid="talos-mobile-browser-open-live"]') as HTMLButtonElement).click()
        await flushPromises()

        const alert = document.body.querySelector('[data-testid="talos-mobile-browser-frame"] [role="alert"]')
        expect(alert?.textContent).toContain('https://example.com/one could not be opened on this device.')
        wrapper.unmount()
    })
})
