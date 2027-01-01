// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TalosMobileLibraryDocumentViewer from '@/components/talos/library/TalosMobileLibraryDocumentViewer.vue'
import type { TalosLocalVaultFile } from '@/repositories/chatRepository'

const ADDRESS = 'https://example.org/page'

function file(id: string, extra: Partial<TalosLocalVaultFile> = {}): TalosLocalVaultFile {
    return {
        id, display_name: id + '.txt', media_type: 'text/plain', size_bytes: 2048,
        private_uri: 'talos-vault/files/' + id, status: 'available', trust: 'untrusted',
        metadata: {}, ...extra,
    } as TalosLocalVaultFile
}

function show(props: Record<string, unknown> = {}) {
    return mount(TalosMobileLibraryDocumentViewer, {
        attachTo: document.body,
        props: {
            file: file('notes'), text: 'plain words', origin: null, attached: false,
            busy: false, saving: false, optionClass: () => '', ...props,
        },
    })
}

let wrapper: ReturnType<typeof show>
afterEach(() => { wrapper.unmount() })

describe('TalosMobileLibraryDocumentViewer', () => {
    it('DOC-VIEW-01 sends every action to the Library, each one once', async () => {
        wrapper = show({
            file: file('page', { media_type: 'text/html', metadata: { source_url: ADDRESS } }),
            origin: { title: 'Made by TALOS', lines: ['Today'], originSessionId: 'chat-1', kind: 'generated' },
        })
        await wrapper.get('[data-testid="talos-file-origin-open-chat"]').trigger('click')
        expect(wrapper.emitted('openOriginChat')).toEqual([['chat-1']])
        await wrapper.get('[data-testid="talos-library-doc-open-source"]').trigger('click')
        await wrapper.get('[data-testid="talos-library-doc-view-as-page"]').trigger('click')
        await wrapper.get('[aria-label="Attach page.txt to message"]').trigger('click')
        await wrapper.get('[data-testid="talos-library-save-overlay-page"]').trigger('click')
        await wrapper.get('[aria-label="Delete page.txt"]').trigger('click')
        await wrapper.get('[aria-label="Close"]').trigger('click')
        expect(wrapper.emitted('openSource')).toEqual([[ADDRESS]])
        for (const name of ['viewAsPage', 'attach', 'save', 'delete', 'close']) {
            expect(wrapper.emitted(name), name).toHaveLength(1)
        }
    })

    it('DOC-VIEW-02 closes on Escape and on no other key', async () => {
        wrapper = show()
        await wrapper.trigger('keydown', { key: 'Tab' })
        expect(wrapper.emitted('close')).toBeUndefined()
        await wrapper.trigger('keydown', { key: 'Escape' })
        expect(wrapper.emitted('close')).toHaveLength(1)
    })

    it('DOC-VIEW-03 offers only what this file and this moment allow', async () => {
        wrapper = show({ attached: true, saving: true })
        expect(wrapper.find('[data-testid="talos-library-doc-open-source"]').exists()).toBe(false)
        expect(wrapper.find('[data-testid="talos-library-doc-view-as-page"]').exists()).toBe(false)
        expect(wrapper.find('[aria-label="Attach notes.txt to message"]').exists()).toBe(false)
        expect(wrapper.get('[data-testid="talos-library-save-overlay-notes"]').attributes('disabled')).toBeDefined()
        await wrapper.setProps({ attached: false, saving: false, busy: true })
        expect(wrapper.get('[aria-label="Attach notes.txt to message"]').attributes('disabled')).toBeDefined()
        expect(wrapper.get('[data-testid="talos-library-save-overlay-notes"]').attributes('disabled')).toBeUndefined()
        await wrapper.setProps({ file: file('broken', { status: 'failed' }) })
        expect(wrapper.find('[data-testid="talos-library-save-overlay-broken"]').exists()).toBe(false)
    })

    it('DOC-VIEW-04 goes back to the formatted reading when another document opens', async () => {
        const markdown = { media_type: 'text/markdown' }
        wrapper = show({ file: file('first', markdown), text: '**one**' })
        await wrapper.get('[data-testid="talos-library-doc-text"]').trigger('click')
        expect(wrapper.get('pre').text()).toBe('**one**')
        await wrapper.setProps({ file: file('second', markdown), text: '**two**' })
        expect(wrapper.find('pre').exists()).toBe(false)
        expect(wrapper.get('[data-testid="talos-library-doc-formatted"]').attributes('aria-checked')).toBe('true')
    })
})
