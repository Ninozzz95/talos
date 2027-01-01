// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { reactive } from 'vue'
import { talosT } from '@/i18n'
import type { TalosLocalNote } from '@/repositories/chatRepository'
import NoteItemScreen from '@/screens/NoteItemScreen.vue'
import NoteNewScreen from '@/screens/NoteNewScreen.vue'
import NotesScreen from '@/screens/NotesScreen.vue'

const notes = vi.hoisted(() => ({ list: vi.fn(), update: vi.fn(), create: vi.fn(), remove: vi.fn() }))
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const route = vi.hoisted(() => ({ name: 'note-item', params: { id: 'one' } }))
const { share, notify } = vi.hoisted(() => ({ share: vi.fn(), notify: vi.fn() }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => ({ notes }) }))
vi.mock('@/components/talos/notes/noteExport', () => ({ exportTalosNoteText: share }))
vi.mock('@/stores/notificationCentre', () => ({ talosNotify: notify }))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => settings }))
const shell = reactive({ notes_view: 'list' })
const settings = { state: { shell }, setShell: (change: object) => Object.assign(shell, change) }

const note: TalosLocalNote = {
    id: 'one', title: 'Libro A & B', pinned: true, trust_level: 'untrusted', content_origin: 'user-direct',
    created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-02T10:00:00Z',
    content: 'Prima\r\n* [X] Leggere\r\n\r\n## In tipografia\r\n  - [ ] Leggere\r\n> Dopo\r\n<img src=x>',
}
const by = (id: string) => `[data-testid="talos-${id}"]`
let wrapper: VueWrapper
beforeEach(() => {
    vi.resetAllMocks()
    shell.notes_view = 'list'
    route.name = 'note-item'
    notes.list.mockResolvedValue([note])
    notes.update.mockImplementation(async (change) => ({ ...note, ...change }))
})
afterEach(() => {
    wrapper?.unmount()
    document.body.replaceChildren()
})

async function detail() {
    wrapper = mount(NoteItemScreen, { attachTo: document.body })
    await flushPromises()
}

describe('B16 · reading and editing notes', () => {
    it('keeps prose and headings at their original positions and treats user input as text', async () => {
        await detail()
        expect(wrapper.get('article').text()).toMatch(/Prima.*Leggere.*In tipografia.*Leggere.*Dopo.*<img src=x>/s)
        expect(wrapper.find('img').exists()).toBe(false)
        expect(wrapper.get('progress').attributes('value')).toBe('1')
        expect(wrapper.get('progress').attributes('max')).toBe('2')
        expect(wrapper.get(by('note-item-origin')).text()).toBe(talosT('notes.userProvided'))
    })

    it('distinguishes duplicate labels and edits exactly one mark, preserving CRLF and indentation', async () => {
        await detail()
        const boxes = wrapper.findAll('[role=checkbox]')
        expect(boxes).toHaveLength(2)
        expect(boxes[0]!.attributes('aria-label')).not.toBe(boxes[1]!.attributes('aria-label'))
        expect(boxes[1]!.attributes('aria-label')).toContain(note.title)
        await boxes[1]!.trigger('click')
        await flushPromises()
        expect(notes.update).toHaveBeenCalledExactlyOnceWith({ id: note.id, content: note.content.replace('[ ]', '[x]') })
        expect(wrapper.get('progress').attributes('value')).toBe('2')
    })

    it('prevents a second pending write and reports a failed check without changing the saved value', async () => {
        let reject!: () => void
        notes.update.mockReturnValueOnce(new Promise((_, fail) => { reject = () => fail(new Error('offline')) }))
        await detail()
        const box = wrapper.get('[role=checkbox]')
        await box.trigger('click')
        await box.trigger('click')
        expect(notes.update).toHaveBeenCalledTimes(1)
        reject()
        await flushPromises()
        expect(wrapper.get('[role=alert]').text()).toBe(talosT('notes.checkSaveFailed'))
        expect(box.attributes('aria-checked')).toBe('true')
    })

    it.each(['external', 'derived'])('avoids attributing a %s note to the user', async (content_origin) => {
        notes.list.mockResolvedValue([{ ...note, content_origin }])
        await detail()
        const origin = wrapper.get(by('note-item-origin'))
        expect(origin.text()).not.toBe(talosT('notes.userProvided'))
        expect(origin.attributes('title')).toBe(talosT('notes.intro'))
    })

    it('names the note in inline confirmation, focuses cancel and restores focus without deleting', async () => {
        await detail()
        await wrapper.get(by('note-item-delete')).trigger('click')
        await flushPromises()
        const confirm = wrapper.get(by('note-item-delete-confirm'))
        expect(confirm.attributes('aria-label')).toContain(note.title)
        expect(document.activeElement?.textContent?.trim()).toBe(talosT('common.cancel'))
        ;(document.activeElement as HTMLElement).click()
        await flushPromises()
        expect(document.activeElement).toBe(wrapper.get(by('note-item-delete')).element)
        expect(notes.remove).not.toHaveBeenCalled()
    })

    it('retains the confirmation on error and only leaves the note after a successful retry', async () => {
        notes.remove.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
        await detail()
        await wrapper.get(by('note-item-delete')).trigger('click')
        await wrapper.get(by('note-item-delete-confirm')).trigger('click')
        await flushPromises()
        expect(wrapper.get('[role=alert]').text()).toContain('offline')
        expect(router.replace).not.toHaveBeenCalled()
        await wrapper.get(by('note-item-delete-confirm')).trigger('click')
        await flushPromises()
        expect(router.replace).toHaveBeenCalledExactlyOnceWith({ name: 'notes' })
    })

    it('reports the clipboard fallback only when export actually used it', async () => {
        share.mockResolvedValueOnce('cancelled').mockResolvedValueOnce('copied')
        await detail()
        await wrapper.get(by('note-item-export')).trigger('click')
        await flushPromises()
        expect(notify).not.toHaveBeenCalled()
        await wrapper.get(by('note-item-export')).trigger('click')
        await flushPromises()
        expect(notify).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: talosT('notes.exportCopied') }))
    })

    it('describes the checkbox syntax and retains the draft after failed creation', async () => {
        route.name = 'note-new'
        notes.create.mockRejectedValueOnce(new Error('offline'))
        wrapper = mount(NoteNewScreen)
        const area = wrapper.get(by('note-content'))
        expect(wrapper.get(`[id="${area.attributes('aria-describedby')}"]`).text()).toContain('- [ ]')
        await wrapper.get(by('note-title')).setValue(' Titolo ')
        expect(wrapper.get(by('note-save')).attributes('disabled')).toBeDefined()
        await area.setValue('Paragrafo\n- [ ] Punto')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(notes.create).toHaveBeenCalledExactlyOnceWith({ title: 'Titolo', content: 'Paragrafo\n- [ ] Punto' })
        expect(wrapper.get('[role=alert]').text()).toContain('offline')
        expect((area.element as HTMLTextAreaElement).value).toBe('Paragrafo\n- [ ] Punto')
        expect(router.replace).not.toHaveBeenCalled()
    })

    it('updates just the existing title and text, returning to the same detail', async () => {
        route.name = 'note-edit'
        wrapper = mount(NoteNewScreen)
        await flushPromises()
        await wrapper.get(by('note-content')).setValue('  Revisione  ')
        await wrapper.get('form').trigger('submit')
        await flushPromises()
        expect(notes.update).toHaveBeenCalledExactlyOnceWith({ id: 'one', title: note.title, content: 'Revisione' })
        expect(router.replace).toHaveBeenCalledWith({ name: 'note-item', params: { id: 'one' } })
    })
})

describe('B16 · finding notes', () => {
    it('associates the right preview and metadata with each identically titled note', async () => {
        notes.list.mockResolvedValue([note, { ...note, id: 'two', content: 'Altro testo' }])
        wrapper = mount(NotesScreen, { attachTo: document.body })
        await flushPromises()
        for (const layout of ['list', 'grid']) {
            await wrapper.get(by('notes-view-' + layout)).trigger('click')
            await flushPromises()
            const buttons = wrapper.findAll(by('note-open'))
            expect(buttons).toHaveLength(2)
            const descriptions = buttons.map(button => {
                const ids = button.attributes('aria-describedby')
                expect(ids).toBeTruthy()
                return ids!.split(' ').map(id => {
                    const el = document.getElementById(id)
                    expect(el).not.toBeNull()
                    expect(button.element.closest('article')?.contains(el)).toBe(true)
                    return el!.textContent
                }).join(' ')
            })
            expect(descriptions.some(text => text.includes('Altro testo'))).toBe(true)
            if (layout === 'list') expect(descriptions.some(text => text.includes('Prima'))).toBe(true)
            expect(descriptions[0]).not.toBe(descriptions[1])
        }
    })

    it('navigates both radio groups from the keyboard and only toggles the chosen check in grid view', async () => {
        wrapper = mount(NotesScreen, { attachTo: document.body })
        await flushPromises()
        await wrapper.get(by('notes-filter-all')).trigger('keydown', { key: 'ArrowLeft' })
        expect(document.activeElement).toBe(wrapper.get(by('notes-filter-checklist')).element)
        expect(wrapper.get(by('notes-filter-checklist')).attributes('aria-checked')).toBe('true')
        await wrapper.get(by('notes-view-list')).trigger('keydown', { key: 'ArrowRight' })
        await flushPromises()
        expect(shell.notes_view).toBe('grid')
        await wrapper.findAll('[role=checkbox]')[1]!.trigger('click')
        await flushPromises()
        expect(notes.update).toHaveBeenCalledExactlyOnceWith({ id: 'one', content: note.content.replace('[ ]', '[x]') })
        expect(router.push).not.toHaveBeenCalled()
    })

    it('distinguishes a read failure from an empty collection and lets the user retry', async () => {
        notes.list.mockRejectedValueOnce(new Error('offline'))
        wrapper = mount(NotesScreen)
        await flushPromises()
        expect(wrapper.get('[role=alert]').text()).toContain('offline')
        expect(wrapper.find(by('notes-empty')).exists()).toBe(false)
        await wrapper.get(by('notes-retry')).trigger('click')
        await flushPromises()
        expect(wrapper.get(by('note-open')).text()).toContain(note.title)
    })

    it('allows the pinned row action without opening the note or writing its body', async () => {
        wrapper = mount(NotesScreen)
        await flushPromises()
        await wrapper.get(by('note-row-pinned')).trigger('click')
        await flushPromises()
        expect(notes.update).toHaveBeenCalledExactlyOnceWith({ id: 'one', pinned: false })
        expect(router.push).not.toHaveBeenCalled()
    })
})
