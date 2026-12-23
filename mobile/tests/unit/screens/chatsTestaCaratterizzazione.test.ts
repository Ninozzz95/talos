// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'

/**
 * UI-161, Desktop 05/11 16:48: the Chats list moves onto the shared list header (`TalosMobileElencoTesta.vue`), so a phone lying
 * sideways gets the two-row header there too. Condition: portrait and tablet must not change by a pixel. These are the
 * characterization checks of the Chats header AS IT WAS before the move (file snapshot written first), for the three forms the
 * screen has: phone, full-page tablet, and the tablet side panel (`embedded`). They must stay green after the move.
 *
 * `forma()` keeps what draws pixels or what tests and assistive tech read: tag, classes (sorted: order in the attribute draws
 * nothing), role, aria, type, tabindex, placeholder, test ids and text. A `contents` wrapper has no box, so it is opened, not kept.
 * The one difference written here on purpose: the shared header names the tablet «+ New chat» label (`-new-label`) for its own
 * tests; a name for tests is not a pixel.
 */

const mockState = vi.hoisted(() => ({ controller: null as unknown }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => mockState.controller }))

import ChatsScreen from '@/screens/ChatsScreen.vue'
import { __resetTalosTabletLayoutForTests } from '@/composables/useTalosTabletLayout'
import { __resetTalosBassoDiLatoForTests } from '@/composables/useTalosBassoDiLato'
import { installaSchermo, ripristinaSchermo } from '../../helpers/talosSchermoFinto'
import { __resetToastsForTests } from '@/stores/toasts'

function makeController() {
    const sessions = reactive([
        { id: 's1', title: 'Pancake recipe', updated_at: '2026-07-23T08:00:00.000Z', metadata: {} as Record<string, unknown> },
        { id: 's2', title: 'Streaming design', updated_at: '2026-07-23T09:00:00.000Z', metadata: {} as Record<string, unknown> },
    ])
    return {
        searchMessages: vi.fn().mockResolvedValue([]),
        pendingToolAuthorizations: ref<Array<{ session_id: string }>>([]),
        toolAuthorizationRecoveries: ref<Array<{ session_id: string }>>([]),
        chat: {
            sessions,
            state: reactive({ sending: false, sendingSessionId: null as string | null, queues: {} }),
            messages: reactive([]),
            get history() {
                return sessions
            },
            activeSession: ref<{ id: string } | null>({ id: 's2' }),
            setSessionArchived: vi.fn().mockResolvedValue(undefined),
            setSessionOrder: vi.fn().mockResolvedValue(undefined),
        },
        newSession: vi.fn().mockResolvedValue(undefined),
        sessionLifecycle: {
            register: () => undefined,
            unregister: () => undefined,
            newSession: vi.fn().mockResolvedValue(undefined),
            selectSession: vi.fn().mockResolvedValue(undefined),
            renameSession: vi.fn().mockResolvedValue(undefined),
            deleteSession: vi.fn().mockResolvedValue(undefined),
        },
        selectSession: vi.fn().mockResolvedValue(undefined),
        renameSession: vi.fn().mockResolvedValue(undefined),
        deleteSession: vi.fn().mockResolvedValue(undefined),
        planSessionCleanup: vi.fn(() => ({ documents: [], sources: [] })),
        deleteSessionMedia: vi.fn().mockResolvedValue([]),
        listSessionIdsWithAttachments: vi.fn().mockResolvedValue([] as string[]),
        attachments: reactive({
            vaultFiles: [],
            vaultError: ref<string | null>(null),
            refreshVault: vi.fn().mockResolvedValue(undefined),
        }),
        profiles: ref([]),
    }
}

type Schermo = 'telefono' | 'tablet' | 'telefono-di-lato'
let wrapper: VueWrapper | null = null

/** Cure C1: the device is a real screen and window; the tablet layout reads the window, the sideways gate reads the screen. */
const DISPOSITIVI = {
    telefono: { schermo: { larghezza: 360, altezza: 800 }, tipo: 'portrait-primary' },
    tablet: { schermo: { larghezza: 1280, altezza: 800 }, tipo: 'landscape-primary', finestra: { larghezza: 1280, altezza: 752 } },
    'telefono-di-lato': { schermo: { larghezza: 800, altezza: 360 }, tipo: 'landscape-primary' },
} as const

function schermo(tipo: Schermo): void {
    const d = DISPOSITIVI[tipo]
    installaSchermo({ schermo: { ...d.schermo }, tipo: d.tipo, ...('finestra' in d ? { finestra: { ...d.finestra } } : {}) })
    __resetTalosTabletLayoutForTests()
    __resetTalosBassoDiLatoForTests()
}

function monta(tipo: Schermo, embedded = false): VueWrapper {
    schermo(tipo)
    wrapper = mount(ChatsScreen, { props: embedded ? { embedded: true } : {}, attachTo: document.body })
    return wrapper
}

const ATTRIBUTI = ['role', 'type', 'tabindex', 'placeholder', 'data-testid', 'data-talos-indicator'] as const

interface Forma { tag: string; classi?: string; attr?: Record<string, string>; testo?: string; figli?: Forma[] }

function figliDi(el: Element): Element[] {
    return [...el.children].flatMap((figlio) => (figlio.getAttribute('class') === 'contents' ? figliDi(figlio) : [figlio]))
}

function forma(el: Element): Forma {
    const out: Forma = { tag: el.tagName.toLowerCase() }
    const classi = (el.getAttribute('class') ?? '').split(/\s+/u).filter(Boolean).sort().join(' ')
    if (classi) out.classi = classi
    const attr: Record<string, string> = {}
    for (const nome of el.getAttributeNames().sort()) {
        if (!(ATTRIBUTI as readonly string[]).includes(nome) && !nome.startsWith('aria-')) continue
        const valore = el.getAttribute(nome) ?? ''
        if (nome === 'data-testid' && valore.endsWith('-new-label')) continue
        attr[nome] = valore
    }
    if (Object.keys(attr).length) out.attr = attr
    if (el.tagName.toLowerCase() === 'svg') return out
    const testo = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join('').trim()
    if (testo) out.testo = testo
    const figli = figliDi(el).map(forma)
    if (figli.length) out.figli = figli
    return out
}

/** The screen's children from the top down to the count row, the header and nothing below it. */
function testaDelleChat(w: VueWrapper): Forma[] {
    const radice = w.get('[data-testid="talos-chats-screen"]').element
    const fuori: Forma[] = []
    for (const figlio of figliDi(radice)) {
        fuori.push(forma(figlio))
        if (figlio.querySelector('[data-testid="talos-chats-count"]')) return fuori
    }
    throw new Error('the count row was not found')
}

beforeEach(() => {
    __resetToastsForTests()
    mockState.controller = makeController()
    document.body.innerHTML = ''
})

afterEach(() => {
    wrapper?.unmount()
    wrapper = null
    ripristinaSchermo()
    __resetTalosTabletLayoutForTests()
    __resetTalosBassoDiLatoForTests()
})

describe('Chats header characterization (UI-161, before and after the move to the shared header)', () => {
    it('CHATS-TESTA-01 phone in portrait: the header is today\'s, element by element', () => {
        expect(testaDelleChat(monta('telefono'))).toMatchSnapshot()
    })

    it('CHATS-TESTA-02 full-page tablet: the header is today\'s, element by element', () => {
        expect(testaDelleChat(monta('tablet'))).toMatchSnapshot()
    })

    it('CHATS-TESTA-03 tablet side panel: the header is today\'s, element by element', () => {
        expect(testaDelleChat(monta('tablet', true))).toMatchSnapshot()
    })

    it('CHATS-TESTA-04 phone lying sideways: two rows, title with search and «+», no subtitle', () => {
        const w = monta('telefono-di-lato')
        const testa = w.get('[data-testid="talos-chats-testa"]')
        expect(testa.attributes('data-di-lato')).toBe('true')
        expect(w.find('[data-testid="talos-chats-subtitle"]').exists()).toBe(false)
        expect(w.findAll('h1')).toHaveLength(1)
        expect(w.findAll('[data-testid="talos-chats-new"]')).toHaveLength(1)
        const riga1 = w.get('[data-testid="talos-chats-testa-riga1"]')
        expect(riga1.find('h1').exists()).toBe(true)
        expect(riga1.find('[data-testid="talos-chats-search"]').exists()).toBe(true)
        expect(riga1.find('[data-testid="talos-chats-new"]').exists()).toBe(true)
        const riga2 = w.get('[data-testid="talos-chats-testa-riga2"]')
        expect(riga2.find('[data-testid="talos-chats-filters"]').exists()).toBe(true)
        expect(riga2.find('[data-testid="talos-chats-count"]').exists()).toBe(true)
        expect(riga2.find('[data-testid="talos-chats-select-header"]').exists()).toBe(true)
    })
})
