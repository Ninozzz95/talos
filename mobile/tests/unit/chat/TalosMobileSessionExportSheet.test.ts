// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosSorgenteEsportazione } from '@/lib/chat/sorgenteEsportazione'
import TalosMobileSessionExportSheet from '@/components/chat/TalosMobileSessionExportSheet.vue'

const state = vi.hoisted(() => {
    const session = {
        id: 'session-copy',
        title: 'Transcript da copiare',
        surface: 'chat',
        mode: 'answer_only',
        persistence_mode: 'persistent',
        active_model_profile_id: 'gemini:gemini-live',
        metadata: {},
        created_at: '2026-07-28T08:00:00.000Z',
        updated_at: '2026-07-28T08:01:00.000Z',
    }
    const snapshot = {
        session,
        messages: [
            {
                id: 'user-copy',
                session_id: session.id,
                role: 'user',
                content: 'Mantieni **questo Markdown**.',
                state: 'persisted',
                model_profile_id: null,
                run_id: null,
                ordinal: 0,
                metadata: {},
                created_at: '2026-07-28T08:00:10.000Z',
                updated_at: '2026-07-28T08:00:10.000Z',
            },
            {
                id: 'assistant-copy',
                session_id: session.id,
                role: 'assistant',
                content: 'Riga uno.\n\n- Riga due',
                state: 'persisted',
                model_profile_id: 'gemini:gemini-live',
                run_id: null,
                ordinal: 1,
                metadata: { reasoning: 'Verifica A.\nVerifica B.' },
                created_at: '2026-07-28T08:00:20.000Z',
                updated_at: '2026-07-28T08:00:20.000Z',
            },
        ],
        activities: [],
        attachments: [],
    }
    return {
        snapshot,
        deliver: vi.fn(),
        writeClipboard: vi.fn(),
        controller: {
            chat: {
                activeSession: { value: session as typeof session | null },
                exportSnapshot: vi.fn(async () => snapshot),
            },
            attachments: {
                saveGenerated: vi.fn(),
            },
        },
    }
})

vi.mock('@/stores/chatController', () => ({
    useChatController: () => state.controller,
}))
vi.mock('@/services/clipboard', () => ({
    writeTalosClipboardText: state.writeClipboard,
}))
vi.mock('@/services/sessionExportDelivery', () => ({
    deliverTalosSessionExport: state.deliver,
}))

function mountSheet(sorgente?: TalosSorgenteEsportazione) {
    const app = document.createElement('div')
    app.id = 'app'
    document.body.append(app)
    return mount(TalosMobileSessionExportSheet, {
        props: { sorgente },
        attachTo: document.body,
        global: { stubs: { Teleport: true } },
    })
}

beforeEach(() => {
    // The Teleport stub is rebuilt at every redraw, so the entrance frame of the sheet would replace the focused button.
    vi.stubGlobal('requestAnimationFrame', () => 0)
    state.writeClipboard.mockReset().mockResolvedValue(undefined)
    state.controller.chat.activeSession.value = state.snapshot.session
    state.deliver.mockReset()
    state.controller.chat.exportSnapshot.mockClear()
    state.controller.attachments.saveGenerated.mockReset()
})

afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
})

describe('B14 export format and preview', () => {
    it('uses four labeled rows, moves focus to the preview and saves exactly that snapshot', async () => {
        const wrapper = mountSheet()
        expect(wrapper.findAll('[data-testid="talos-export-formats"] button')).toHaveLength(4)
        // the person is told that the source list does not carry where the files live
        expect(wrapper.get('[data-testid="talos-export-formats"]').text()).toContain('without storage paths')
        const json = wrapper.get('[aria-label="Export JSON evidence pack"]')
        expect(json.text()).toContain('JSON evidence pack')
        expect(json.attributes('aria-describedby')).toBeTruthy()
        await json.trigger('click')
        await flushPromises()
        expect(wrapper.find('[data-testid="talos-export-formats"]').exists()).toBe(false)
        const preview = wrapper.get('[data-testid="talos-session-export-preview"]')
        expect(preview.attributes('tabindex')).toBe('0')
        expect(document.activeElement).toBe(preview.element.closest('section'))
        expect(wrapper.text()).toContain('Benchmark ready')
        await wrapper.get('[data-testid="talos-export-save-library"]').trigger('click')
        await flushPromises()
        expect(state.controller.chat.exportSnapshot).toHaveBeenCalledTimes(1)
        expect(state.controller.attachments.saveGenerated).toHaveBeenCalledWith(
            expect.objectContaining({ text: preview.element.textContent }),
            { model: null, provider: null },
        )
        expect(wrapper.get('[data-testid="talos-export-save-library"]').attributes('disabled')).toBeDefined()
        wrapper.unmount()
    })

    it('disables every format when there is no active conversation', () => {
        state.controller.chat.activeSession.value = null
        const wrapper = mountSheet()
        expect(wrapper.text()).toContain('No active session')
        expect(wrapper.findAll('[data-testid="talos-export-formats"] button:disabled')).toHaveLength(4)
        expect(state.controller.chat.exportSnapshot).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('shows the incomplete exchange warning without blocking delivery of the actual report', async () => {
        state.controller.chat.exportSnapshot.mockResolvedValueOnce({ ...state.snapshot, messages: [] })
        const wrapper = mountSheet()
        await wrapper.get('[aria-label="Export Benchmark scenario"]').trigger('click')
        await flushPromises()
        const text = wrapper.get('[data-testid="talos-session-export-preview"]').text()
        expect(JSON.parse(text).export_status).toBe('blocked')
        expect(wrapper.text()).toContain('A benchmark requires a complete exchange')
        expect(wrapper.text()).not.toContain('Benchmark ready')
        await wrapper.get('[data-testid="talos-export-share"]').trigger('click')
        expect(state.deliver).toHaveBeenCalledWith(expect.objectContaining({ content: text }))
        wrapper.unmount()
    })

    it('uses only the supplied Code formats and never interprets raw JSON as a chat benchmark', async () => {
        state.controller.chat.activeSession.value = null
        const genera = vi.fn(async () => ({
            reportType: 'code-session', content: '{"code":true}', fileName: 'session.json', contentType: 'application/json',
        }))
        const wrapper = mountSheet({
            titolo: 'Code session', dettaglio: 'Raw session data', genera,
            formati: [
                { format: 'json', label: 'Raw JSON', detail: 'Details', action: 'Generate JSON' },
                { format: 'markdown', label: 'Markdown', detail: 'Text', action: 'Generate Markdown' },
            ],
        })
        expect(wrapper.findAll('[data-testid="talos-export-formats"] button')).toHaveLength(2)
        await wrapper.get('[aria-label="Generate JSON"]').trigger('click')
        await flushPromises()
        expect(genera).toHaveBeenCalledWith('json')
        expect(wrapper.get('[data-testid="talos-session-export-preview"]').text()).toBe('{"code":true}')
        expect(wrapper.text()).not.toContain('A benchmark requires')
        expect(state.controller.chat.exportSnapshot).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('keeps the format choice available after a generation error', async () => {
        state.controller.chat.exportSnapshot.mockRejectedValueOnce(new Error('Snapshot failed'))
        const wrapper = mountSheet()
        await wrapper.get('[aria-label="Export Context manifest"]').trigger('click')
        await flushPromises()
        expect(wrapper.get('[role="alert"]').text()).toBe('Snapshot failed')
        expect(wrapper.find('[data-testid="talos-session-export-preview"]').exists()).toBe(false)
        expect(wrapper.get('[aria-label="Export Context manifest"]').attributes('disabled')).toBeUndefined()
        wrapper.unmount()
    })
})

describe('P1 Copy Markdown transcript', () => {
    it('COPY-MD-01/02/03 copies the exact generated Markdown and reports success only there', async () => {
        const wrapper = mountSheet()
        expect(wrapper.find('[aria-label="Copy Markdown transcript"]').exists()).toBe(false)

        await wrapper.get('[aria-label="Export Markdown transcript"]').trigger('click')
        await flushPromises()

        const preview = wrapper.get('[data-testid="talos-session-export-preview"]')
        const expected = preview.element.textContent ?? ''
        expect(expected).toContain('# TALOS Session Export')
        expect(expected).toContain('> **Reasoning**')

        await wrapper.get('[aria-label="Copy Markdown transcript"]').trigger('click')
        await flushPromises()

        expect(state.writeClipboard).toHaveBeenCalledTimes(1)
        expect(state.writeClipboard).toHaveBeenCalledWith(expected)
        expect(wrapper.get('[aria-label="Copy Markdown transcript"]').text())
            .toContain('Copied Markdown transcript')
        expect(wrapper.get('[data-testid="talos-export-copy-status"]').text())
            .toBe('Markdown transcript copied.')

        await wrapper.get('[data-testid="talos-export-change-format"]').trigger('click')
        await flushPromises()
        expect(document.activeElement).toBe(wrapper.get('[aria-label="Export Markdown transcript"]').element)
        await wrapper.get('[aria-label="Export JSON evidence pack"]').trigger('click')
        await flushPromises()
        expect(wrapper.find('[aria-label="Copy Markdown transcript"]').exists()).toBe(false)
        wrapper.unmount()
    })

    it('COPY-MD-04 keeps the preview and Share / Save usable after a controlled rejection', async () => {
        state.writeClipboard.mockRejectedValueOnce(new DOMException('Not allowed', 'NotAllowedError'))
        const wrapper = mountSheet()
        await wrapper.get('[aria-label="Export Markdown transcript"]').trigger('click')
        await flushPromises()
        await wrapper.get('[aria-label="Copy Markdown transcript"]').trigger('click')
        await flushPromises()

        expect(wrapper.get('[role="alert"]').text()).toBe(
            'TALOS could not copy the Markdown transcript. Use Share / Save instead.',
        )
        expect(wrapper.get('[role="alert"]').text()).not.toContain('NotAllowedError')
        expect(wrapper.get('[data-testid="talos-session-export-preview"]').exists()).toBe(true)
        expect(wrapper.get('[data-testid="talos-export-share"]').attributes('disabled')).toBeUndefined()
        wrapper.unmount()
    })
})
