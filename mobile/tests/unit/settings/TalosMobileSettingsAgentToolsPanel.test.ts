// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const enabled = {
    library_find: true,
    library_read: true,
    library_file_origin: true,
    notes_find: true,
    tasks_find: true,
    memory_find: true,
    time_now: true,
    web_search: true,
    naviga: true,
    document_create: true,
    generate_image: true,
    library_export: true,
    library_context_policy_update: false,
    local_models_search: true,
    local_model_inspect: true,
    local_model_download: true,
    local_models_status: true,
}

const settings = vi.hoisted(() => ({
    state: {
        // The three trust levels moved here from AI defaults on 2026-08-02:
        // the panel now frames the tool list with how far the model may go.
        tools: { read: 'allow', write: 'ask', outbound: 'ask' },
        // ⛔ Scelti TUTTI e tre: qui i permessi non sono l'oggetto della prova,
        // e senza questa riga i tre valori sopra verrebbero riportati al
        // default di oggi — la regola provata in `permessiEffettiviAschermo`.
        tools_chosen: ['read', 'write', 'outbound'],
        // ⛔ Motore scelto: qui non è l'oggetto della prova, e senza motore le
        // due righe web mostrerebbero l'avviso «manca un motore di ricerca» —
        // che ha il suo test in `interruttoreCheMente`.
        search: { source: 'tavily' as string | null },
        agent_tools: {
            library_find: true,
            library_read: true,
            notes_find: true,
            tasks_find: true,
            memory_find: true,
            time_now: true,
            web_search: true,
            naviga: true,
            document_create: true,
            generate_image: true,
            library_export: true,
            library_context_policy_update: false,
        },
        tool_authorizations: {
            schema_version: 1,
            revision: 0,
            grants: {},
        } as {
            schema_version: 1
            revision: number
            grants: Record<string, {
                schema_version: 1
                tool: string
                actions: readonly ('read' | 'write' | 'outbound')[]
                scope: 'device'
                granted_at: string
            }>
        },
    },
    setAgentToolEnabled: vi.fn(async () => {}),
    setShell: vi.fn(async () => {}),
    revokeToolAuthorization: vi.fn(async () => {}),
    effectiveToolPermissions: () => settings.state.tools,
}))

vi.mock('@/stores/settings', () => ({ useSettingsStore: () => settings }))

const disco = vi.hoisted(() => ({ voci: new Map<string, string>(), rifiuta: false }))
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: async ({ key }: { key: string }) => ({ value: disco.voci.get(key) ?? null }),
        set: async ({ key, value }: { key: string; value: string }) => {
            if (disco.rifiuta) throw new Error('private')
            disco.voci.set(key, value)
        },
    },
}))

import TalosMobileSettingsAgentToolsPanel from '@/components/talos/settings/TalosMobileSettingsAgentToolsPanel.vue'
import { TALOS_AGENT_TOOL_CONTROLS } from '@/lib/tools/toolControlCatalog'
import { talosPlanFor, talosResetPlans, talosSetPlan } from '@/lib/tools/planStore'
import { talosPlanReplacesConsent, type TalosPlan } from '@/lib/tools/plan'
import { TALOS_EMPTY_CHAIN } from '@/lib/tools/security'

/*
 * ⛔ Contati dal CATALOGO, non scritti a mano.
 *
 * Il numero a mano era 38 e diceva la cosa giusta finche' i tool erano 38: da
 * quel momento in poi cadeva ogni volta che ne aggiungevamo uno, anche quando
 * il pannello funzionava perfettamente — cioe' proprio quando il pannello
 * FUNZIONAVA, visto che il suo lavoro e' mostrarli TUTTI. Un test che codifica
 * l'implementazione impedisce di migliorarla.
 *
 * L'invariante vero e' un altro, e non ha numeri dentro: **una riga per ogni
 * voce del catalogo**, e **il contatore d'accordo con gli interruttori accesi**
 * — calcolato qui con la stessa regola del pannello, cosi' se la regola cambia
 * da una parte sola il test se ne accorge.
 */
const righeAttese = TALOS_AGENT_TOOL_CONTROLS.length
const accesiAttesi = TALOS_AGENT_TOOL_CONTROLS.filter(
    (control) => (enabled as Record<string, boolean>)[control.id],
).length

beforeEach(() => {
    vi.clearAllMocks()
    disco.voci.clear()
    disco.rifiuta = false
    settings.setAgentToolEnabled.mockResolvedValue(undefined)
    settings.revokeToolAuthorization.mockResolvedValue(undefined)
    settings.state.tool_authorizations = {
        schema_version: 1,
        revision: 0,
        grants: {},
    }
    settings.state.search.source = 'tavily'
    Object.assign(settings.state.agent_tools, enabled)
})

describe('TalosMobileSettingsAgentToolsPanel', () => {
    it('AGENT-TOOLS-07 renders every real tool with persistent accessible switches', async () => {
        const wrapper = mount(TalosMobileSettingsAgentToolsPanel)

        // 26 dal 2026-08-06, non 24: `research_find` e `memory_write`
        // esistevano da settimane e non comparivano in questo pannello, perché
        // mancavano dal catalogo. Due tool che il modello poteva usare e che
        // nessuno poteva spegnere.
        expect(wrapper.findAll('[data-agent-tool]')).toHaveLength(righeAttese)
        expect(wrapper.text()).toContain(`${accesiAttesi} of ${righeAttese} enabled`)
        /**
         * Found by an adversarial review, 2026-07-31: a tool was added to the
         * catalog with no strings, and this test still passed because it only
         * counted rows. The user would have read
         * `agentTools.tools.library_file_origin.title` in bold, in both
         * languages. Counting rows is not reading them.
         */
        expect(wrapper.text()).not.toContain('agentTools.tools.')

        const search = wrapper.get('[data-agent-tool="library_find"]')
        const toggle = search.get('[role="switch"]')
        expect(toggle.attributes('aria-label')).toBe('Enable Find in the Library')
        expect(toggle.attributes('aria-checked')).toBe('true')

        await toggle.trigger('click')

        expect(settings.setAgentToolEnabled).toHaveBeenCalledWith('library_find', false)
        const policy = wrapper.get('[data-agent-tool="library_context_policy_update"]')
        expect(policy.text()).toContain('Manage Library context')
        // The one tool that ships off: announced off, not merely unchecked.
        expect(policy.get('[role="switch"]').attributes('aria-checked')).toBe('false')
    })

    it('AGENT-TOOLS-10 shows exactly one switch per row, and it is the shared one', () => {
        const wrapper = mount(TalosMobileSettingsAgentToolsPanel)
        const row = wrapper.get('[data-agent-tool="library_find"]')

        // The hand-drawn track is gone with the private implementation. Two
        // controls in one row would be the bug this asserts against: the old
        // markup kept a real input and a fake pill, and only one of them worked.
        expect(row.findAll('[role="switch"]')).toHaveLength(1)
        expect(row.findAll('[data-agent-tool-toggle-visual]')).toHaveLength(0)
        expect(row.get('[role="switch"]').attributes('data-testid')).toBe('talos-themed-switch')
    })

    it('TOOL-AUTH-27 keeps the whole row tappable, not just the switch itself', async () => {
        const wrapper = mount(TalosMobileSettingsAgentToolsPanel)
        const row = wrapper.get('[data-agent-tool="library_find"]')
        const target = row.get('[data-agent-tool-label="library_find"]')

        // `for` does nothing when the control is a button, so the row carries
        // the tap itself. The assertion is the effect, not the element: after
        // touching the row area, the store was asked to flip that tool.
        await target.trigger('click')
        expect(settings.setAgentToolEnabled).toHaveBeenCalledWith('library_find', false)
    })

    it('AGENT-TOOLS-PERSIST-03 restores the controlled switch and announces a failed save', async () => {
        settings.setAgentToolEnabled.mockRejectedValueOnce(new Error('native detail'))
        const wrapper = mount(TalosMobileSettingsAgentToolsPanel)
        const toggle = wrapper.get(
            '[data-agent-tool="library_find"] [role="switch"]',
        )

        await toggle.trigger('click')
        await flushPromises()

        // Still announced ON: the save failed, and a controlled switch cannot
        // show a value that was never stored.
        expect(toggle.attributes('aria-checked')).toBe('true')
        expect(wrapper.text()).toContain(`${accesiAttesi} of ${righeAttese} enabled`)
        expect(wrapper.get('[data-testid="agent-tools-save-error"]').attributes('role')).toBe('alert')
        expect(wrapper.get('[data-testid="agent-tools-save-error"]').text())
            .toBe('Could not save Find in the Library. The previous setting is still active.')
        expect(wrapper.text()).not.toContain('native detail')
        expect(toggle.attributes('disabled')).toBeUndefined()
    })

    it('TOOL-AUTH-20 shows and revokes an exact saved tool authorization', async () => {
        settings.state.tool_authorizations = {
            schema_version: 1,
            revision: 1,
            grants: {
                document_create: {
                    schema_version: 1,
                    tool: 'document_create',
                    actions: ['write'],
                    scope: 'device',
                    granted_at: '2026-07-29T12:00:00.000Z',
                },
            },
        }
        const wrapper = mount(TalosMobileSettingsAgentToolsPanel)
        const row = wrapper.get('[data-agent-tool="document_create"]')

        expect(row.text()).toContain('Always allowed')
        await row.get('[data-agent-tool-revoke="document_create"]').trigger('click')
        await flushPromises()

        expect(settings.revokeToolAuthorization).toHaveBeenCalledWith('document_create')
    })

    /**
     * P0-COPY-01, re-homed 2026-08-02. The promise about what leaves the device
     * has to be made where the choice is made; when the trust levels moved out
     * of AI defaults, the sentence that explains them moved too, and this is the
     * test that proves it did not get lost on the way.
     */
    it('P0-COPY-01 states the active outbound and persistent-write web contract', () => {
        const wrapper = mount(TalosMobileSettingsAgentToolsPanel, {
            global: { stubs: { TalosThemedSelect: true } },
        })

        expect(wrapper.text()).toMatch(
            /web search.*send.*off this device.*encrypted Library.*create or change/is,
        )
        expect(wrapper.text()).not.toMatch(/Nothing in TALOS does this today/i)
    })
})

describe('B19-RULES · accessible tool groups', () => {
    it('links each group to one body and allows multiple groups to remain open', async () => {
        const panel = mount(TalosMobileSettingsAgentToolsPanel)
        const buttons = panel.findAll('[data-agent-tool-group]')
        for (const button of buttons) {
            const id = button.attributes('aria-controls')
            expect(id).toBeTruthy()
            const bodies = panel.findAll('#' + id)
            expect(bodies).toHaveLength(1)
            expect(bodies[0]!.attributes('data-agent-tool-group-body')).toBe(button.attributes('data-agent-tool-group'))
        }
        await buttons[1]!.trigger('click')
        expect(buttons[0]!.attributes('aria-expanded')).toBe('true')
        expect(buttons[1]!.attributes('aria-expanded')).toBe('true')
    })

    it('names the affected tool and tells apart disabled and enabled tools without a search source', async () => {
        settings.state.search.source = null
        settings.state.agent_tools.web_search = false
        const panel = mount(TalosMobileSettingsAgentToolsPanel)
        const inactive = panel.get('[data-agent-tool="web_search"]')
        expect(inactive.get('[data-agent-tool-missing]').text()).toMatch(/off.*search engine/i)
        expect(panel.get('[data-agent-tool-missing="naviga"]').text()).toMatch(/on.*search engine/i)
        const link = inactive.get('[data-agent-tool-fix]')
        expect(link.attributes('aria-label')).toContain(link.text())
        const toggle = inactive.get('[role="switch"]')
        expect(toggle.attributes('aria-checked')).toBe('false')
        expect(toggle.attributes('aria-describedby')?.split(' ')).toContain(inactive.get('[data-agent-tool-missing]').attributes('id'))
        await link.trigger('click')
        expect(panel.emitted('vaiAlMotore')).toHaveLength(1)
        expect(settings.setAgentToolEnabled).not.toHaveBeenCalled()
    })

    it('distinguishes saved permissions from enabled tools, including grants outside the catalog', () => {
        for (const tool of ['library_find', 'custom']) {
            settings.state.tool_authorizations.grants[tool] = {
                schema_version: 1, tool, actions: ['read'], scope: 'device', granted_at: '2026-07-29T12:00:00Z',
            }
        }
        const panel = mount(TalosMobileSettingsAgentToolsPanel)
        const toolbar = panel.get('[data-testid="agent-tools-toolbar"]')
        expect(toolbar.text()).toContain('2 saved authorizations')
        expect(toolbar.text()).toContain(`${accesiAttesi} of ${righeAttese} enabled`)
        expect(panel.get('[data-agent-tool-revoke="library_find"]').attributes('aria-label'))
            .toContain('Find in the Library')
    })

    it('reports the active operation inside the affected row until the store replies', async () => {
        let finish!: () => void
        settings.setAgentToolEnabled.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
        const panel = mount(TalosMobileSettingsAgentToolsPanel)
        const row = panel.get('[data-agent-tool="library_find"]')
        await row.get('[role="switch"]').trigger('click')
        expect(row.get('[role="status"]').text()).toMatch(/saving/i)
        expect(row.get('[role="switch"]').attributes('disabled')).toBeDefined()
        finish()
        await flushPromises()
        expect(row.find('[role="status"]').exists()).toBe(false)
    })
    it('keeps the previous duration and reports the failed save beside the selector', async () => {
        settings.setShell.mockRejectedValueOnce(new Error('private'))
        const panel = mount(TalosMobileSettingsAgentToolsPanel)
        const scope = panel.getComponent('[data-testid="talos-plan-scope"]')
        scope.vm.$emit('update:modelValue', 'conversation')
        await flushPromises()
        expect(settings.setShell).toHaveBeenCalledExactlyOnceWith({ plan_scope: 'conversation' })
        expect(scope.props('modelValue')).toBe('turn')
        const alert = panel.get('[role="alert"]')
        expect(alert.text()).toContain('The previous choice is still active.')
        expect(alert.element.closest('section')?.contains(scope.element)).toBe(true)
        expect(panel.text()).not.toContain('private')
    })

    it('keeps one error visible when the affected group closes or opens again', async () => {
        settings.setAgentToolEnabled.mockRejectedValueOnce(new Error('private'))
        const panel = mount(TalosMobileSettingsAgentToolsPanel)
        const group = panel.get('[data-agent-tool-group="library"]')
        const row = panel.get('[data-agent-tool="library_find"]')
        await row.get('[role="switch"]').trigger('click')
        await flushPromises()
        expect(row.get('[role="alert"]').text()).toContain('Find in the Library')
        await group.trigger('click')
        expect(panel.get('[data-testid="agent-tools-toolbar"] [role="alert"]').text()).toContain('Find in the Library')
        expect(panel.findAll('[role="alert"]')).toHaveLength(1)
        await group.trigger('click')
        expect(row.get('[role="alert"]').text()).toContain('Find in the Library')
        expect(panel.findAll('[role="alert"]')).toHaveLength(1)
    })
    const NESSUNA_REVOCA = { tutti: null, strumenti: new Map<string, string | null>() }

    it('AT-REV-01 «revoca tutto» closes the approved plan of every chat, even when saving the revocation fails', async () => {
        settings.state.tool_authorizations.grants.library_find = {
            schema_version: 1, tool: 'library_find', actions: ['read'], scope: 'device', granted_at: '2026-07-29T12:00:00Z',
        }
        settings.revokeToolAuthorization.mockRejectedValueOnce(new Error('private'))
        for (const [chat, scope] of [['chat-a', 'conversation'], ['chat-b', 'turn'], [null, 'conversation']] as const) {
            talosSetPlan(chat, { id: 'piano', steps: [], state: 'approved', scope } as unknown as TalosPlan, NESSUNA_REVOCA)
        }
        const panel = mount(TalosMobileSettingsAgentToolsPanel, { attachTo: document.body })
        try {
            await panel.get('[data-testid="agent-tools-revoke-all"]').trigger('click')
            expect(talosPlanFor('chat-a'), 'opening the dialog is not a revocation').not.toBeNull()
            document.querySelector<HTMLButtonElement>('[data-testid="agent-tools-revoke-confirm"]')!.click()
            await flushPromises()
            expect([talosPlanFor('chat-a'), talosPlanFor('chat-b'), talosPlanFor(null)]).toEqual([null, null, null])
        } finally {
            panel.unmount()
            talosResetPlans()
        }
    })

    const pianoCon = (...tools: string[]) => ({
        id: 'piano', state: 'approved', scope: 'conversation', matchArguments: false, risk: 'R2', approvedChain: TALOS_EMPTY_CHAIN,
        steps: tools.map((tool) => ({ id: tool, tool, title: tool, input: {}, digest: tool, state: 'pending' })),
    }) as unknown as TalosPlan
    const concedi = (...tools: string[]) => {
        for (const tool of tools) {
            settings.state.tool_authorizations.grants[tool] = {
                schema_version: 1, tool, actions: ['read'], scope: 'device', granted_at: '2026-07-29T12:00:00Z',
            }
        }
    }

    it('AT-REV-02 an approved plan alone can be closed here, and the note follows plans that start or end while the panel is open', async () => {
        const panel = mount(TalosMobileSettingsAgentToolsPanel, { attachTo: document.body })
        const button = () => panel.get('[data-testid="agent-tools-revoke-all"]')
        const nota = () => panel.find(`#${button().attributes('aria-describedby')}`).text()
        try {
            // A plan approved in the side bar cannot be seen from here: the button stays usable.
            expect(button().attributes('disabled')).toBeUndefined()
            expect(nota()).toContain('No saved authorizations')
            talosSetPlan('chat-a', pianoCon('library_find'), NESSUNA_REVOCA)
            await flushPromises()
            expect(button().attributes('disabled')).toBeUndefined()
            expect(panel.find('[data-testid="agent-tools-no-authorizations"]').exists()).toBe(false)
            expect(nota()).toContain('approved plan')
            talosSetPlan('chat-a', null)
            await flushPromises()
            expect(nota(), 'the plan ended by itself').toContain('No saved authorizations')

            talosSetPlan('chat-a', pianoCon('library_find'), NESSUNA_REVOCA)
            await flushPromises()
            await button().trigger('click')
            document.querySelector<HTMLButtonElement>('[data-testid="agent-tools-revoke-confirm"]')!.click()
            await flushPromises()
            expect(talosPlanFor('chat-a')).toBeNull()
            expect(settings.revokeToolAuthorization).not.toHaveBeenCalled()
            expect(document.querySelector('[role="dialog"]')).toBeNull()
            expect(nota()).toContain('No saved authorizations')
        } finally {
            panel.unmount()
            talosResetPlans()
        }
    })

    it('AT-REV-05 without anything saved or approved here, the button still writes the revocation for the side bar', async () => {
        const panel = mount(TalosMobileSettingsAgentToolsPanel, { attachTo: document.body })
        try {
            await panel.get('[data-testid="agent-tools-revoke-all"]').trigger('click')
            document.querySelector<HTMLButtonElement>('[data-testid="agent-tools-revoke-confirm"]')!.click()
            await flushPromises()
            expect([...disco.voci.keys()]).toEqual(['talos.planRevocations.v1'])
            expect(document.querySelector('[role="dialog"]')).toBeNull()
            expect(panel.find('[role="alert"]').exists()).toBe(false)
        } finally {
            panel.unmount()
        }
    })

    /** Like the real store: a revoked authorization is gone. */
    const revocaDavvero = () => settings.revokeToolAuthorization.mockImplementation((async (tool: string) => {
        delete settings.state.tool_authorizations.grants[tool]
    }) as never)
    const PIANI = 'An approved plan may still be active. Try again.'

    it.each([
        ['only the plans', false, PIANI],
        ['the plans and one authorization', true, `${PIANI} Some authorizations could not be revoked. You can retry those remaining.`],
    ])('AT-REV-06 «revoca tutto»: a refused disk is said for what it is, and the saved authorizations are revoked anyway (%s)', async (_case, anche, atteso) => {
        concedi('library_find', 'custom')
        revocaDavvero()
        if (anche) settings.revokeToolAuthorization.mockRejectedValueOnce(new Error('private'))
        disco.rifiuta = true
        const panel = mount(TalosMobileSettingsAgentToolsPanel, { attachTo: document.body })
        const revocaTutto = async () => {
            await panel.get('[data-testid="agent-tools-revoke-all"]').trigger('click')
            document.querySelector<HTMLButtonElement>('[data-testid="agent-tools-revoke-confirm"]')!.click()
            await flushPromises()
        }
        try {
            await revocaTutto()
            expect(settings.revokeToolAuthorization.mock.calls).toEqual([['library_find'], ['custom']])
            expect(panel.get('[role="alert"]').text()).toBe(atteso)
            disco.rifiuta = false
            await revocaTutto()
            expect(panel.find('[role="alert"]').exists()).toBe(false)
            expect(disco.voci.has('talos.planRevocations.v1')).toBe(true)
        } finally {
            panel.unmount()
        }
    })

    it('AT-REV-07 «Ask again» with the plan mark refused: says the plan may live, and the button stays until it is written', async () => {
        concedi('library_find')
        revocaDavvero()
        disco.rifiuta = true
        const panel = mount(TalosMobileSettingsAgentToolsPanel, { attachTo: document.body })
        const row = () => panel.get('[data-agent-tool="library_find"]')
        const button = () => panel.find('[data-agent-tool-revoke="library_find"]')
        try {
            expect(row().text()).toContain('Always allowed')
            await button().trigger('click')
            await flushPromises()
            expect(settings.state.tool_authorizations.grants.library_find).toBeUndefined()
            expect(row().get('[role="alert"]').text()).toBe(PIANI)
            expect(row().text(), 'the saved authorization is really gone').not.toContain('Always allowed')
            expect(button().exists(), 'without the button there is no way to try again').toBe(true)

            disco.rifiuta = false
            await button().trigger('click')
            await flushPromises()
            expect(disco.voci.has('talos.planRevocations.v1.library_find')).toBe(true)
            expect(settings.revokeToolAuthorization.mock.calls, 'nothing left to revoke the second time').toEqual([['library_find']])
            expect([button().exists(), panel.find('[role="alert"]').exists()]).toEqual([false, false])
        } finally {
            panel.unmount()
        }
    })

    it.each([
        // A plan approved in the side bar cannot be seen from here, but it is closed all the same: the words say so every time.
        ['only authorizations', ['library_find', 'custom'], false, 'Revoke saved authorizations', ['saved authorizations (2)', 'every approved plan'], []],
        ['only a plan', [], true, 'Close approved plans', ['every approved plan'], ['saved authorization']],
        ['both', ['library_find'], true, 'Revoke saved authorizations', ['saved authorizations (1)', 'every approved plan'], []],
    ] as const)('AT-REV-03 the confirmation says what will be closed: %s', async (_case, grants, piano, title, says, omits) => {
        concedi(...grants)
        if (piano) talosSetPlan('chat-a', pianoCon('library_find'), NESSUNA_REVOCA)
        const panel = mount(TalosMobileSettingsAgentToolsPanel, { attachTo: document.body })
        try {
            await panel.get('[data-testid="agent-tools-revoke-all"]').trigger('click')
            const text = document.querySelector('[role="dialog"]')?.textContent ?? ''
            expect(text).toContain(title)
            for (const words of says) expect(text).toContain(words)
            for (const words of omits) expect(text).not.toContain(words)
        } finally {
            panel.unmount()
            talosResetPlans()
        }
    })

    it('AT-REV-04 «Ask again» on one tool also takes it out of the approved plans, and leaves the other tools there', async () => {
        concedi('library_find')
        talosSetPlan('chat-a', pianoCon('library_find', 'notes_find'), NESSUNA_REVOCA)
        talosSetPlan('chat-b', pianoCon('library_find'), NESSUNA_REVOCA)
        const copre = (chat: string, tool: string) => talosPlanReplacesConsent(talosPlanFor(chat), { tool, digest: 'nuovo' }, TALOS_EMPTY_CHAIN)
        const panel = mount(TalosMobileSettingsAgentToolsPanel)
        try {
            expect(copre('chat-a', 'library_find')).toBe(true)
            await panel.get('[data-agent-tool-revoke="library_find"]').trigger('click')
            await flushPromises()
            expect([copre('chat-a', 'library_find'), copre('chat-a', 'notes_find')]).toEqual([false, true])
            expect(talosPlanFor('chat-b'), 'a plan left without tools is closed').toBeNull()
        } finally {
            panel.unmount()
            talosResetPlans()
        }
    })

    it('keeps the confirmation actions inside the dialog and reports a partial revocation', async () => {
        for (const tool of ['library_find', 'custom']) {
            settings.state.tool_authorizations.grants[tool] = {
                schema_version: 1, tool, actions: ['read'], scope: 'device', granted_at: '2026-07-29T12:00:00Z',
            }
        }
        settings.revokeToolAuthorization.mockRejectedValueOnce(new Error('private'))
        const panel = mount(TalosMobileSettingsAgentToolsPanel, { attachTo: document.body })
        try {
            await panel.get('[data-testid="agent-tools-revoke-all"]').trigger('click')
            const actions = document.querySelector('[role="dialog"] [data-testid="agent-tools-revoke-dialog"]')
            expect(actions?.querySelectorAll('button')).toHaveLength(2)
            actions!.querySelector<HTMLButtonElement>('[data-testid="agent-tools-revoke-confirm"]')!.click()
            await flushPromises()
            expect(settings.revokeToolAuthorization.mock.calls).toEqual([['library_find'], ['custom']])
            expect(document.querySelector('[role="dialog"]')).toBeNull()
            expect(panel.get('[role="alert"]').text()).toContain('retry those remaining')
            expect(settings.setAgentToolEnabled).not.toHaveBeenCalled()
        } finally {
            panel.unmount()
        }
    })

})
