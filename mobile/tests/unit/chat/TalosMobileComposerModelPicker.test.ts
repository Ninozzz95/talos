// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import { h } from 'vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import TalosMobileComposerModelPicker from '@/components/chat/TalosMobileComposerModelPicker.vue'
import type {
    TalosMobileModelProfileView,
    TalosMobileRoutingProfileView,
} from '@/components/chat/mobileChatTypes'

let wrapper: VueWrapper | null = null

afterEach(() => {
    wrapper?.unmount()
    wrapper = null
})

function profile(overrides: Partial<TalosMobileModelProfileView> = {}): TalosMobileModelProfileView {
    return {
        id: 'profile-openai',
        provider: 'openai',
        model: 'gpt-5.2',
        display_name: 'GPT-5.2',
        status: 'healthy',
        has_secret: true,
        effort_levels: ['low', 'medium', 'high'],
        supports_thinking: false,
        show_in_composer: true,
        capabilities: null,
        probe_ok: true,
        ...overrides,
    }
}

function route(overrides: Partial<TalosMobileRoutingProfileView> = {}): TalosMobileRoutingProfileView {
    return {
        id: 'route-balanced',
        name: 'Balanced routing',
        status: 'enabled',
        lane_count: 2,
        ...overrides,
    }
}

function mountPicker(overrides: Record<string, unknown> = {}) {
    wrapper = mount(TalosMobileComposerModelPicker, {
        attachTo: document.body,
        props: {
            modelProfiles: [
                profile(),
                profile({ id: 'profile-deepseek', provider: 'deepseek', display_name: 'DeepSeek', model: 'deepseek-chat' }),
            ],
            routingProfiles: [route()],
            selectedModelProfileId: 'profile-openai',
            selectedRoutingProfileId: null,
            ...overrides,
        },
    })
    return wrapper
}

describe('TalosMobileComposerModelPicker', () => {
    it('PICK-B-01 names and public IDs wrap in full, with stable space for selection and no private paths', async () => {
        const nome = 'Modello con versione e data '.repeat(5).trim()
        const id = 'provider/' + 'identificativo'.repeat(12)
        const view = mountPicker({
            schede: true,
            modelProfiles: [profile({ display_name: nome, model: id }), profile({ id: 'altro' }),
                profile({ id: 'locale', provider: 'local', model: '/privato/file.gguf', display_name: 'Locale' }),
                profile({ id: 'pc:remoto', model: 'id-privato' }), profile({ id: 'r4:remoto', model: 'id-interno' })],
        })
        const row = view.get('[data-model-profile-id="profile-openai"]')
        expect(row.find('.truncate').exists()).toBe(false)
        expect(row.text()).toContain(nome)
        expect(row.get('.font-mono').text()).toContain(id)
        expect(row.get('[data-talos-model-check]').find('svg').exists()).toBe(true)
        expect(view.get('[data-model-profile-id="altro"] [data-talos-model-check]').find('svg').exists()).toBe(false)
        expect(view.text()).not.toContain('id-privato')
        expect(view.text()).not.toContain('id-interno')
        await row.trigger('click')
        expect(view.emitted('selectModelProfile')).toEqual([['profile-openai']])
        await view.setProps({ openingModelProfileId: 'profile-openai' })
        expect(row.text()).toContain(id)
        expect(row.attributes('aria-busy')).toBe('true')
        await view.get('[data-model-profile-id="altro"]').trigger('click')
        expect(view.emitted('selectModelProfile')).toHaveLength(1)
        await view.get('[data-scheda="local"]').trigger('click')
        expect(view.text()).toContain('Locale')
        expect(view.text()).not.toContain('/privato/')
    })

    it('PICK-B-02 the executor follows the listbox within the same results scroller', () => {
        wrapper = mount(TalosMobileComposerModelPicker, {
            props: { modelProfiles: [profile()], dentroAlFoglio: true, schede: true },
            slots: {
                esecutore: () => h(TalosMobileComposerModelPicker, {
                    modelProfiles: [profile()], dentroAlFoglio: true, modelsSectionLabel: 'Executor models',
                }),
            },
        })
        const results = wrapper.get('[data-talos-model-results]')
        const executor = results.get('[data-testid="talos-mobile-composer-model-picker"]')
        expect(results.get('[role="listbox"]').element.nextElementSibling).toBe(executor.element)
        expect(executor.find('footer').exists()).toBe(false)
        expect(executor.find('[data-talos-model-find]').exists()).toBe(false)
        expect(wrapper.findAll('footer')).toHaveLength(0)
    })

    it('PICK-B-03 the executor list is labelled by its own unique heading', () => {
        const view = mountPicker({ modelsSectionLabel: 'Executor models', routingProfiles: [], dentroAlFoglio: true })
        const heading = view.get('[role="group"] header')
        expect(heading.text()).toBe('Executor models')
        expect(heading.attributes('id')).not.toBe('talos-mobile-model-picker-models')
        expect(view.get('[role="group"]').attributes('aria-labelledby')).toBe(heading.attributes('id'))
        expect(view.find('footer').exists()).toBe(false)
    })

    it('PICK-B-04 executor cards also keep the name and public ID fully readable', () => {
        const view = mountPicker({ modelsSectionLabel: 'Executor models', routingProfiles: [], dentroAlFoglio: true })
        const card = view.get('[data-model-profile-id="profile-deepseek"]')
        expect(card.find('.truncate').exists()).toBe(false)
        expect(card.get('.nome-modello').text()).toBeTruthy()
        expect(card.get('.id-modello').text()).toBeTruthy()
    })

    it('is a themed listbox with grouped Auto and model rows and no native select', () => {
        const view = mountPicker()

        expect(view.findAll('footer')).toHaveLength(1)
        expect(view.get('[role="listbox"]').attributes('aria-label')).toBe('Model for this conversation')
        expect(view.find('select').exists()).toBe(false)
        expect(view.find('option').exists()).toBe(false)
        expect(view.findAll('[data-testid="talos-mobile-model-route-option"]')).toHaveLength(1)
        expect(view.findAll('[data-testid="talos-mobile-model-option"]')).toHaveLength(2)
        expect(view.text()).toContain('Auto')
        expect(view.text()).toContain('Models')
    })

    it('emits exact IDs for callable model and enabled Auto route', async () => {
        const view = mountPicker()

        await view.get('[data-model-profile-id="profile-deepseek"]').trigger('click')
        await view.get('[data-routing-profile-id="route-balanced"]').trigger('click')

        expect(view.emitted('selectModelProfile')).toEqual([['profile-deepseek']])
        expect(view.emitted('selectModelRoutingProfile')).toEqual([['route-balanced']])
    })

    it('keeps unavailable profiles visible but disabled and unselectable', async () => {
        const view = mountPicker({
            modelProfiles: [profile({ id: 'profile-disabled', status: 'failed' })],
            routingProfiles: [route({ id: 'route-disabled', lane_count: 0 })],
        })

        const model = view.get<HTMLButtonElement>('[data-model-profile-id="profile-disabled"]')
        const routing = view.get<HTMLButtonElement>('[data-routing-profile-id="route-disabled"]')
        expect(model.element.disabled).toBe(true)
        expect(routing.element.disabled).toBe(true)
        await model.trigger('click')
        await routing.trigger('click')
        expect(view.emitted('selectModelProfile')).toBeUndefined()
        expect(view.emitted('selectModelRoutingProfile')).toBeUndefined()
    })

    it('shows compatibility and context metadata for every discovered model', () => {
        const view = mountPicker({
            modelProfiles: [profile({
                capabilities: {
                    chat_compatibility: 'supported',
                    context_length: 128000,
                    input_modalities: ['text', 'image'],
                },
            })],
            routingProfiles: [],
        })

        const option = view.get('[data-model-profile-id="profile-openai"]')
        expect(option.text()).toContain('supported')
        expect(option.text()).toContain('128k context')
        expect(option.text()).toContain('text + image')
    })

    /**
     * ⛔ A local GGUF has no chat_compatibility to report, and 'unknown' is the
     * literal value localAdapter writes for it. Printing it put an English
     * protocol word under every local model on the owner's Pad ("unknown -
     * testo"). A field we do not have is omitted, not filled with a placeholder.
     */
    it('omits the compatibility word when the catalog does not know it', () => {
        const view = mountPicker({
            modelProfiles: [profile({
                id: 'profile-local',
                provider: 'local',
                model: '/storage/emulated/0/models/gemma.gguf',
                display_name: 'gemma-3-4b-it-Q4_K_M',
                capabilities: {
                    chat_compatibility: 'unknown',
                    input_modalities: ['text'],
                },
            })],
            routingProfiles: [],
        })

        const detail = view.get('[data-model-profile-id="profile-local"]')
            .get('[data-testid="talos-mobile-model-option-detail"]')
        expect(detail.text()).toBe('text')
        expect(view.text()).not.toContain('unknown')
        expect(view.text()).not.toContain('Unknown')
        // Pad 12/09/2026: the second line was the file path. Now it says where
        // the model lives; the path never reaches the screen.
        const row = view.get('[data-model-profile-id="profile-local"]').text()
        expect(row).toContain('On this device')
        expect(view.text()).not.toContain('/storage/')
        expect(view.text()).not.toContain('untested')
    })

    /*
     * Pad 22/10/2026 (5 models × 3 versions): every local model read «On this device - not tried yet», even one used for hours.
     * «Tried» is the connection test of a provider in the cloud (`probe_results`), which a file on the device never gets. A local
     * model says only where it lives; a cloud model that was never tested still says so.
     */
    it('PICK-UNTESTED-01 a local model never reads «not tried yet», a cloud one still does', () => {
        const view = mountPicker({
            modelProfiles: [
                profile({ id: 'profile-local', provider: 'local', model: '/storage/emulated/0/models/gemma.gguf', display_name: 'gemma-4-E2B-it-Q4_0', status: 'untested' }),
                profile({ id: 'profile-openai', status: 'untested' }),
            ],
            routingProfiles: [],
        })

        const locale = view.get('[data-model-profile-id="profile-local"]').text()
        expect(locale).toContain('On this device')
        expect(locale).not.toContain('not tried yet')
        expect(view.get('[data-model-profile-id="profile-openai"]').text()).toContain('not tried yet')
    })

    /*
     * Pad 22/10/2026 16:07: the Code session's model was a local file deleted since. Its row (`profiloDelModelloR4`, id `r4:…`) must
     * not claim «On this device»: it says the file is gone.
     */
    /*
     * Pad 22/10/2026 16:07 (photo): the groups were headed by the raw provider id, uppercased by CSS: «LOCAL» even in Italian,
     * «CHATGPT», «OPENROUTER». A group says where its models run: the device in the person's language, a provider by its own name.
     */
    it('PICK-GROUP-01 a group is headed by a name the person reads, never the raw provider id', () => {
        const view = mountPicker({
            modelProfiles: [
                profile({ id: 'profile-local', provider: 'local', model: '/storage/emulated/0/models/gemma.gguf', display_name: 'gemma-4-E2B-it-Q4_0', status: 'untested' }),
                profile({ id: 'profile-chatgpt', provider: 'chatgpt', model: 'gpt-5.5', display_name: 'GPT-5.5', status: 'healthy' }),
            ],
            routingProfiles: [],
        })

        expect(view.get('[data-testid="talos-model-group-local"]').text()).toContain('On this device')
        expect(view.get('[data-testid="talos-model-group-local"]').text()).not.toMatch(/local/)
        expect(view.get('[data-testid="talos-model-group-chatgpt"]').text()).toContain('ChatGPT')
    })

    /* Pad 22/10/2026 16:08: the Code screen opens a local model for seconds before it is chosen; the tapped row says so. */
    it('PICK-OPENING-01 the row of the model being opened says so, is busy, and ignores taps meanwhile', async () => {
        const view = mountPicker({
            modelProfiles: [
                profile({ id: 'profile-local', provider: 'local', model: '/storage/emulated/0/models/gemma.gguf', display_name: 'gemma-4-E2B-it-Q4_0', status: 'untested' }),
                profile({ id: 'profile-openai', status: 'healthy' }),
            ],
            routingProfiles: [],
            openingModelProfileId: 'profile-local',
        })

        const riga = view.get('[data-model-profile-id="profile-local"]')
        expect(riga.text()).toContain('Opening the model…')
        expect(riga.attributes('aria-busy')).toBe('true')
        expect(view.get('[data-model-profile-id="profile-openai"]').attributes('aria-busy')).toBeUndefined()
        await riga.trigger('click')
        await view.get('[data-model-profile-id="profile-openai"]').trigger('click')
        expect(view.emitted('selectModelProfile')).toBeUndefined()
    })

    /* Adversarial review 22/10, finding 12: the other rows ignore taps, so they say so; TalkBack hears what is happening. */
    it('PICK-OPENING-02 while a model opens the other rows are disabled for assistive tech and a live region says why', () => {
        const view = mountPicker({
            modelProfiles: [
                profile({ id: 'profile-local', provider: 'local', model: '/storage/emulated/0/models/gemma.gguf', display_name: 'gemma-4-E2B-it-Q4_0', status: 'untested' }),
                profile({ id: 'profile-openai', status: 'healthy' }),
            ],
            routingProfiles: [],
            openingModelProfileId: 'profile-local',
        })

        expect(view.get('[data-model-profile-id="profile-openai"]').attributes('aria-disabled')).toBe('true')
        expect(view.get('[data-testid="talos-mobile-model-opening-live"]').text()).toBe('Opening the model…')
        expect(view.get('[data-testid="talos-mobile-model-opening-live"]').attributes('aria-live')).toBe('polite')
    })

    /* Finding 13: a cloud model is not «opened» on the device; its row says the model is being switched. */
    it('PICK-OPENING-03 a cloud model being chosen says it is switching, not opening', () => {
        const view = mountPicker({
            modelProfiles: [profile({ id: 'profile-openai', status: 'healthy' })],
            routingProfiles: [],
            openingModelProfileId: 'profile-openai',
        })

        const riga = view.get('[data-model-profile-id="profile-openai"]').text()
        expect(riga).toContain('Switching model…')
        expect(riga).not.toContain('Opening the model…')
    })

    it('PICK-MISSING-01 a local model the app no longer lists says it is not found on the device', () => {
        const view = mountPicker({
            modelProfiles: [
                profile({ id: 'r4:locale-ospite:LFM2.5-2.6B-Q4_K_M.gguf', provider: 'local', model: 'LFM2.5-2.6B-Q4_K_M.gguf', display_name: 'LFM2.5-2.6B-Q4_K_M', status: 'untested' }),
                profile({ id: 'profile-local', provider: 'local', model: '/storage/emulated/0/models/gemma.gguf', display_name: 'gemma-4-E2B-it-Q4_0', status: 'untested' }),
            ],
            routingProfiles: [],
        })

        const sparito = view.get('[data-model-profile-id="r4:locale-ospite:LFM2.5-2.6B-Q4_K_M.gguf"]').text()
        // finding 7: the app may simply not have read its catalogue yet, so it says what it knows («not found»), not «gone»
        expect(sparito).toContain('Not found on this device')
        expect(sparito).not.toContain('locale-ospite')
        expect(view.get('[data-model-profile-id="profile-local"]').text()).toContain('On this device')
    })

    /** Same for a value nobody taught us to translate: jargon either way. */
    it('omits a compatibility value it cannot say in words', () => {
        const view = mountPicker({
            modelProfiles: [profile({
                capabilities: { chat_compatibility: 'partially_supported', context_length: 8192 },
            })],
            routingProfiles: [],
        })

        const detail = view.get('[data-model-profile-id="profile-openai"]')
            .get('[data-testid="talos-mobile-model-option-detail"]')
        expect(detail.text()).toBe('8k context')
        expect(view.text()).not.toContain('partially_supported')
    })

    /** And the whole line disappears when there is nothing at all to say. */
    it('draws no detail line for a model with no capabilities', () => {
        const view = mountPicker({
            modelProfiles: [profile({ capabilities: null })],
            routingProfiles: [],
        })

        expect(view.get('[data-model-profile-id="profile-openai"]')
            .find('[data-testid="talos-mobile-model-option-detail"]').exists()).toBe(false)
    })

    /** AL CONTRARIO: a compatibility we DO know still reads as before. */
    it('still says supported when the catalog says supported', () => {
        const view = mountPicker({
            modelProfiles: [profile({
                capabilities: {
                    chat_compatibility: 'supported',
                    context_length: 128000,
                    input_modalities: ['text', 'image'],
                },
            })],
            routingProfiles: [],
        })

        expect(view.get('[data-model-profile-id="profile-openai"]')
            .get('[data-testid="talos-mobile-model-option-detail"]').text())
            .toBe('supported - 128k context - text + image')
    })

    it('marks the selected profile independently from DOM focus', () => {
        const view = mountPicker()
        expect(view.get('[data-model-profile-id="profile-openai"]').attributes('aria-selected')).toBe('true')
        expect(view.get('[data-model-profile-id="profile-deepseek"]').attributes('aria-selected')).toBe('false')
    })

    it('moves focus across enabled rows with Arrow keys and Home End', async () => {
        const view = mountPicker()
        const routeOption = view.get<HTMLButtonElement>('[data-routing-profile-id="route-balanced"]')
        const firstModel = view.get<HTMLButtonElement>('[data-model-profile-id="profile-openai"]')
        const lastModel = view.get<HTMLButtonElement>('[data-model-profile-id="profile-deepseek"]')

        routeOption.element.focus()
        await routeOption.trigger('keydown', { key: 'ArrowDown' })
        expect(document.activeElement).toBe(firstModel.element)

        await firstModel.trigger('keydown', { key: 'End' })
        expect(document.activeElement).toBe(lastModel.element)

        await lastModel.trigger('keydown', { key: 'ArrowDown' })
        expect(document.activeElement).toBe(routeOption.element)

        await routeOption.trigger('keydown', { key: 'Home' })
        expect(document.activeElement).toBe(routeOption.element)

        await routeOption.trigger('keydown', { key: 'ArrowUp' })
        expect(document.activeElement).toBe(lastModel.element)
    })

    it('emits a close request on Escape', async () => {
        const view = mountPicker()
        await view.get('[role="listbox"]').trigger('keydown', { key: 'Escape' })
        expect(view.emitted('requestClose')).toHaveLength(1)
    })

    /**
     * An empty list has two causes and they need opposite advice.
     *
     * "No models available, add one in the Model Lab" is right when discovery
     * SUCCEEDED and found nothing, and wrong — confidently, in the user's face —
     * when discovery failed. On 2026-08-01 that sentence was shown on a tablet
     * with a two-gigabyte model sitting in a folder the app could not open, and
     * it sent the search in the wrong direction for three rounds.
     */
    it('says why the list is empty instead of advising a download that will not help', () => {
        const view = mountPicker({
            modelProfiles: [],
            discoveryProblems: [{
                message: 'TALOS cannot read the local models folder.',
                detail: '/storage/emulated/0/Android/data/ai.talos/files/models',
            }],
        })

        const shown = view.findAll('[data-testid="talos-model-discovery-problem"]')
        expect(shown).toHaveLength(1)
        expect(shown[0].text()).toContain('cannot read the local models folder')
        // The path arrives readable. It used to be interpolated into the
        // sentence, where HTML escaping turned every slash into `&#x2F;` and
        // handed the user a correct diagnosis they could not read.
        const detail = view.get('[data-testid="talos-model-discovery-detail"]')
        expect(detail.text()).toBe('/storage/emulated/0/Android/data/ai.talos/files/models')
        expect(detail.text()).not.toContain('&#x2F;')
        expect(view.text()).not.toContain('open Model Lab to add one')
    })

    it('PICK-NUCLEO-01 a provider whose list failed is said also with other models present, and Try again reads it again', async () => {
        const view = mountPicker({ discoveryProblems: [{ message: 'Z.AI has reached its request limit.' }] })
        expect(view.findAll('[data-model-profile-id]').length).toBeGreaterThan(0)
        expect(view.get('[data-testid="talos-model-discovery-problem"]').text()).toContain('Z.AI has reached')
        await view.get('[data-testid="talos-model-discovery-retry"]').trigger('click')
        expect(view.emitted('refreshModels')).toHaveLength(1)
        expect(view.text()).not.toContain('open Model Lab to add one')
    })

    it('still gives the ordinary hint when discovery succeeded and found nothing', () => {
        const view = mountPicker({ modelProfiles: [], discoveryProblems: [] })

        expect(view.findAll('[data-testid="talos-model-discovery-problem"]')).toHaveLength(0)
        expect(view.text()).toContain('open Model Lab to add one')
    })

    it('keeps Refresh and Model Lab commands outside the listbox', async () => {
        const view = mountPicker()
        const listbox = view.get('[role="listbox"]')
        const refresh = view.get('[aria-label="Refresh model catalog"]')
        const modelLab = view.get('[aria-label="Open Model Lab"]')

        expect(listbox.element.contains(refresh.element)).toBe(false)
        expect(listbox.element.contains(modelLab.element)).toBe(false)
        await refresh.trigger('click')
        await modelLab.trigger('click')
        expect(view.emitted('refreshModels')).toHaveLength(1)
        expect(view.emitted('openModelLab')).toHaveLength(1)
    })

    it('CMR-06 D-RM4-3 (20/10/2026): Model Lab can be withheld by prop, Refresh stays; by default it is offered', async () => {
        expect(mountPicker().find('[aria-label="Open Model Lab"]').exists()).toBe(true)
        wrapper?.unmount()
        const byProp = mountPicker({ showModelLab: false })
        expect(byProp.find('[aria-label="Open Model Lab"]').exists()).toBe(false)
        expect(byProp.find('[aria-label="Refresh model catalog"]').exists()).toBe(true)
    })
})

/*
 * ⛔ PICK-SCROLL-01 (Pad, 27/10/2026, dito vero sul mockup del compositore): dentro il foglio «Modello» l'elenco ha un suo
 * scorrimento con `overscroll-contain`. Quando i modelli ci stanno tutti, il dito si ferma lì e il foglio, che deve scorrere per
 * mostrare ciò che sta sotto, resta fermo. Dentro un foglio lo scorrimento è UNO, quello del foglio; fuori (la barra) resta com'è.
 */
describe('PICK-SCROLL-01 dentro il foglio lo scorrimento è quello del foglio', () => {
    it('dentro il foglio l\'elenco non ha un suo scorrimento che trattiene il dito', () => {
        const picker = mountPicker({ dentroAlFoglio: true })
        const elenco = picker.get('[role="listbox"]')
        expect(elenco.classes()).not.toContain('overscroll-contain')
        expect(elenco.classes()).not.toContain('overflow-y-auto')
    })

    it('fuori dal foglio (la barra) l\'elenco scorre da sé come oggi', () => {
        const picker = mountPicker()
        const elenco = picker.get('[role="listbox"]')
        expect(elenco.classes()).toContain('overflow-y-auto')
        expect(elenco.classes()).toContain('overscroll-contain')
    })
})
