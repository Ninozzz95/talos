// @vitest-environment jsdom

import { beforeEach, describe, it, expect, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { mount } from '@vue/test-utils'
import ResearchNewScreen from '@/screens/ResearchNewScreen.vue'

const mockState = vi.hoisted(() => ({ controller: null as unknown }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => mockState.controller }))

import ContextScreen from '@/screens/ContextScreen.vue'

function makeContextController() {
    return {
        init: vi.fn().mockResolvedValue(undefined),
        // R-1: the station now drives real runs, so the double has to answer
        // the two questions it asks on mount.
        catalogs: { local: { models: [], configured: true, status: 'idle', error: null, errorDetail: null } },
        selectedProfile: ref(null),
        selectedProviderModel: ref(null),
        research: {
            list: vi.fn().mockResolvedValue([]),
            unfinished: vi.fn().mockResolvedValue([]),
            start: vi.fn().mockResolvedValue(undefined),
            resume: vi.fn().mockResolvedValue(undefined),
        },
        attachments: {
            items: reactive([]),
            vaultFiles: reactive([]),
            selecting: ref(false),
            error: ref(null),
            vaultLoading: ref(false),
            vaultError: ref(null),
            hasAuthorized: ref(false),
            blocking: ref(false),
            bindings: ref([]),
            initialize: vi.fn().mockResolvedValue(undefined),
            refreshVault: vi.fn().mockResolvedValue(undefined),
            selectFiles: vi.fn().mockResolvedValue(undefined),
            attachExisting: vi.fn().mockResolvedValue(true),
            remove: vi.fn().mockResolvedValue(undefined),
            deleteVaultFile: vi.fn().mockResolvedValue(undefined),
            discardAll: vi.fn().mockResolvedValue(undefined),
            clearSent: vi.fn(),
            clearError: vi.fn(),
        },
    }
}

beforeEach(() => {
    mockState.controller = makeContextController()
})

describe('standard tab screens (verbatim desktop parity, step-1 empty states)', () => {
    /**
     * R-1 landed here on 2026-08-02: the station stopped being a stub, so the
     * assertion that it says "Not in this build" stopped being true. The header
     * parity stays — that was never about the stub — and what replaces the stub
     * copy is the thing the phase is FOR: a rehearsal run you can start.
     */
    /**
     * R-2, 2026-08-02: you cannot start a run you have not seen.
     *
     * The station no longer offers a start button next to the question. A plan
     * is proposed first, it can be edited, and only then can anything be spent
     * — which is the phase in one sentence. Gemini shows a plan; nobody shows
     * what it will cost, and that is the line this asserts on.
     */
    it('research: proposes a plan first, and states the work before anything is spent', async () => {
        // The setup moved behind the station's button on 2026-08-03, so this
        // mounts the page that now owns it. The contract is unchanged: no plan,
        // no start, and the work stated before anything is spent.
        const w = mount(ResearchNewScreen)
        expect(w.get('[data-testid="mobile-screen-title"]').text()).toBe('New research')

        /**
         * Nothing to start yet, so there is no start button — not a disabled
         * one. Walking the tablet on 2026-08-03 found the previous version:
         * question typed, models chosen, and a full-accent «Avvia» that did
         * nothing when pressed, with no line anywhere saying a plan had to come
         * first. From the outside that is indistinguishable from a broken app.
         */
        expect(w.find('[data-testid="talos-research-start"]').exists()).toBe(false)
        // The one live action carries the accent instead.
        expect(w.get('[data-testid="talos-research-propose"]').classes().join(' ')).toContain('bg-')

        await w.get('[data-testid="talos-research-question"]').setValue('quale tablet conviene')
        await w.get('[data-testid="talos-research-propose"]').trigger('click')

        expect(w.find('[data-testid="talos-research-plan"]').exists()).toBe(true)
        expect(w.get('[data-testid="talos-research-totals"]').text()).toContain('pages')
        // The money is refused, not invented: no model is chosen, so no price is known.
        expect(w.get('[data-testid="talos-research-cost"]').text()).toBe('We do not know the price of this model.')
        expect(w.get<HTMLButtonElement>('[data-testid="talos-research-start"]').element.disabled).toBe(false)
    })

    /*
     * ⛔ Qui c'era la prova del «Runtime cockpit», e diceva una cosa vera di una
     * schermata che non doveva esistere: titolo, occhiello, e il testo «Not in
     * this build». Una stazione raggiungibile in due tocchi dalla chat che si
     * apriva solo per dichiararsi assente.
     *
     * Tolta insieme alla schermata il 2026-08-09, su decisione dell'owner. Quel
     * posto nella navigazione e' prenotato per **Codice** (fase agentica B), e
     * quando arrivera' avra' la sua prova qui — con del contenuto vero da
     * verificare, non con un rifiuto.
     */

    /**
     * ⛔ «No files yet» non c'e' piu', e non e' una regressione: e' U-20.
     * L'intro lunga e' sparita dalla pagina su decisione dell'owner
     * (12/09/2026) — diceva in tre righe come funziona la Libreria, ogni volta,
     * a chi la Libreria l'aveva gia' aperta. Al suo posto c'e' lo stato vuoto
     * del mockup, che e' un invito ad agire e non una spiegazione.
     *
     * L'INTENTO del test resta intero, ed e' quello che conta: la stazione si
     * NOMINA da sola, e' LOCAL-FIRST (nessun indirizzo di server nella pagina),
     * e una Libreria vuota lo DICE invece di mostrare uno spazio bianco.
     */
    it('context: the station names itself, stays local-first, and says when it is empty', () => {
        const w = mount(ContextScreen)
        expect(w.get('[data-testid="mobile-screen-title"]').text()).toBe('Library')
        // Il titolo della pagina, quello del mockup: dentro il foglio della
        // stazione e' l'unico visibile, perche' li' l'intestazione di
        // `TalosMobileScreen` si nasconde da sola.
        expect(w.get('h1[data-talos-sheet-title]').text()).toBe('Library')
        expect(w.text()).toContain('Documents, images and saved pages.')
        expect(w.get('[data-testid="talos-library-empty"]').text()).toContain('Nothing here yet')
        expect(w.text()).not.toContain('/api/talos/context-sets')
    })
})
