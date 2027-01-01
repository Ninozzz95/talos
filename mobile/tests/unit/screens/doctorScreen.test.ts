// @vitest-environment jsdom

/**
 * The Doctor had no unit test at all — only an end-to-end pass. Which is how
 * the screen kept its own `data-doctor-tab` hook, its own hand-drawn segmented
 * row and its own section list long after every other screen had been folded
 * into one: nothing on this side of the build ever looked at it.
 *
 * These do not try to cover the probes. They cover the part this migration
 * touched: the strip comes from the register, and the section you left is where
 * the screen opens next time.
 */
import type { TalosSendTrace } from '@/lib/diagnostics/sendTrace'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const harness = vi.hoisted(() => ({
    settings: {
        state: { shell: { debug_diagnostics: false } },
        setShell: vi.fn().mockResolvedValue(undefined),
    },
    controller: {
        /*
         * ⛔ `activeSession` MANCAVA, e non era un dettaglio del finto: la
         * scansione legge `controller.chat.activeSession.value?.id`, quindi
         * qui lanciava «Cannot read properties of undefined» a OGNI caso —
         * sei rejection non gestite, con sei test verdi. Il finto
         * incompleto nascondeva il difetto vero al posto di trovarlo.
         */
        chat: { state: { persistenceStatus: 'ready', persistenceError: null }, activeSession: { value: null } },
        selectedProviderModel: { value: null as null | {
            id: string, provider: 'local', displayName: string,
            chatCompatibility: 'unknown', supportedParameters: string[],
            inputModalities: string[], outputModalities: string[],
        } },
        traces: (): TalosSendTrace[] => [],
        clearTraces: vi.fn(),
    },
}))

vi.mock('@/stores/settings', () => ({ useSettingsStore: () => harness.settings }))
vi.mock('@/stores/chatController', () => ({ useChatController: () => harness.controller }))
vi.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
}))
vi.mock('@/services/dictationDiagnostica', () => ({
    talosDictationDiagnostics: () => Promise.resolve({
        buildId: 'test-build', pluginLoaded: true, available: true, error: null, trace: '',
    }),
}))
// Voice synthesis row (24/8): stessa scelta di dictationDiagnostica sopra —
// si mocka il MODULO di diagnosi, non la catena di registerPlugin che sta
// dietro (personalVoice.ts la userebbe per davvero, e questo file di test
// non vuole saperne la forma).
vi.mock('@/services/personalVoiceDiagnostica', () => ({
    talosPersonalVoiceDiagnostics: () => Promise.resolve({
        registered: true, supported: true, installed: true, ready: false,
        backend: null, engineBuild: null, modelState: null, failure: null,
        profileCount: 0, compatibleProfileCount: 0, diario: [], trace: '', error: null,
    }),
}))
vi.mock('@/services/databaseProtection', () => ({
    talosDatabaseLockState: () => 'engaged',
    talosDatabaseLockFailure: () => null,
}))
vi.mock('@/services/appLock', () => ({ biometricUnlockAvailable: () => Promise.resolve(true) }))
// The share probe is a dynamic import inside the scan, and the strip is behind
// `v-if="!scanning"` — an unmocked one leaves the screen showing a spinner and
// every selector below failing for the wrong reason.
vi.mock('@capacitor/share', () => ({ Share: { canShare: () => Promise.resolve({ value: true }) } }))
vi.mock('@/services/clipboard', () => ({ writeTalosClipboardText: vi.fn().mockResolvedValue(undefined) }))
const parityRunner = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock('@/services/localModelParityDiagnostics', () => ({
    runTalosLocalModelParityDiagnostics: parityRunner.run,
}))
vi.mock('@/lib/talosDeviceLog', () => ({
    talosDeviceIssues: () => [],
    talosWithTimeout: <T>(work: Promise<T>) => work,
}))

import DoctorScreen from '@/screens/DoctorScreen.vue'
import { writeTalosClipboardText } from '@/services/clipboard'

async function openDoctor() {
    const wrapper = mount(DoctorScreen, { attachTo: document.body })
    await vi.dynamicImportSettled()
    await flushPromises()
    await wrapper.vm.$nextTick()
    return wrapper
}

async function chooseSection(wrapper: Awaited<ReturnType<typeof openDoctor>>, id: string): Promise<void> {
    // Reka commits on pointerdown, so a bare click never reaches it.
    const tab = wrapper.get(`[data-talos-tab="${id}"]`).element as HTMLElement
    tab.focus()
    tab.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }))
    tab.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
    await flushPromises()
    await wrapper.vm.$nextTick()
}

beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    harness.controller.selectedProviderModel.value = null
    parityRunner.run.mockResolvedValue({
        schema: 'talos.local-model-parity/1',
        verdict: 'compatible',
        model: { name: 'gemma.gguf', bytes: 123, modifiedAt: 7 },
        appBuild: 'R-test',
        engineBuild: 'llama-test',
        toolTransport: 'prompt-json-v1',
        templateCapabilities: {
            supportsTools: false, supportsToolCalls: false, supportsSystemRole: true,
            grammarForTools: false,
        },
        fingerprint: '0123456789abcdef',
        summary: { passed: 6, failed: 0, skipped: 0 },
        checks: [
            { id: 'plain_text', status: 'pass', durationMs: 10, code: 'TALOS_LOCAL_PARITY_OK' },
        ],
    })
})

describe('DoctorScreen', () => {
    it('draws its three segments from the register, as a real tablist', async () => {
        const wrapper = await openDoctor()

        expect(wrapper.get('[role="tablist"]').attributes('aria-label')).toBe('Diagnostics sections')
        expect(wrapper.findAll('[role="tab"]').map((tab) => tab.attributes('data-talos-tab')))
            .toEqual(['status', 'data', 'advanced'])
        expect(wrapper.get('[data-talos-tab="status"]').attributes('aria-selected')).toBe('true')
        // The Doctor was left out of the shared panel animation when the other
        // two got it, so its sections changed with no transition at all — found
        // by looking at the phone, not by reading the diff.
        expect(wrapper.get('[role="tabpanel"]').classes()).toContain('talos-motion-tab-panel')
        expect(wrapper.get('[data-talos-tabs]').attributes('data-talos-tabs')).toBe('doctor')
        wrapper.unmount()
    })

    it('opens again on the section you left', async () => {
        const first = await openDoctor()
        await chooseSection(first, 'advanced')
        expect(first.get('[data-talos-tab="advanced"]').attributes('aria-selected')).toBe('true')
        first.unmount()

        const second = await openDoctor()
        expect(second.get('[data-talos-tab="advanced"]').attributes('aria-selected')).toBe('true')
        second.unmount()
    })

    it('does not open on a section a release has removed', async () => {
        // A device can hold the name of a view that no longer ships. A strip
        // pointed at one renders with nothing selected and no panel under it.
        localStorage.setItem('talos.view.doctor', 'timings')
        const wrapper = await openDoctor()

        expect(wrapper.get('[data-talos-tab="status"]').attributes('aria-selected')).toBe('true')
        wrapper.unmount()
    })

    /**
     * The gap flagged on 2026-08-02: turning the technical detail OFF discards
     * what was measured, and nothing on this side of the build checked it. The
     * report otherwise says `timingsRecorded: false` beside a list of sends,
     * which contradicts itself.
     */
    it('throws away the recorded timings when technical detail is switched off', async () => {
        harness.settings.state.shell.debug_diagnostics = true
        const wrapper = await openDoctor()
        await chooseSection(wrapper, 'advanced')

        await wrapper.get('[role="switch"][data-testid="talos-debug-diagnostics"]').trigger('click')

        expect(harness.settings.setShell).toHaveBeenCalledWith({ debug_diagnostics: false })
        expect(harness.controller.clearTraces).toHaveBeenCalled()
        harness.settings.state.shell.debug_diagnostics = false
        wrapper.unmount()
    })

    it('keeps the timings when it is switched on, because there is nothing to discard', async () => {
        harness.settings.state.shell.debug_diagnostics = false
        const wrapper = await openDoctor()
        await chooseSection(wrapper, 'advanced')

        await wrapper.get('[role="switch"][data-testid="talos-debug-diagnostics"]').trigger('click')

        expect(harness.settings.setShell).toHaveBeenCalledWith({ debug_diagnostics: true })
        expect(harness.controller.clearTraces).not.toHaveBeenCalled()
        wrapper.unmount()
    })

    it('prova esplicitamente il locale selezionato e mostra un verdetto compatto', async () => {
        harness.controller.selectedProviderModel.value = {
            id: '/models/gemma.gguf', provider: 'local', displayName: 'Gemma',
            chatCompatibility: 'unknown', supportedParameters: [],
            inputModalities: ['text'], outputModalities: ['text'],
        }
        const wrapper = await openDoctor()
        await chooseSection(wrapper, 'advanced')

        await wrapper.get('[data-testid="talos-doctor-local-parity-run"]').trigger('click')
        await flushPromises()

        expect(parityRunner.run).toHaveBeenCalledWith({
            model: harness.controller.selectedProviderModel.value,
        })
        const result = wrapper.get('[data-testid="talos-doctor-local-parity-result"]')
        expect(result.text()).toMatch(/compatibile|compatible/i)
        expect(result.text()).toContain('6')
        expect(result.get('[data-testid="talos-doctor-local-parity-transport"]').text())
            .toMatch(/prompt JSON v1/i)
        wrapper.unmount()
    })

    /**
     * ⛔⛔ LA RIGA CHE DICE SE QUESTO MODELLO SI PUO' TENERE A FRENO.
     *
     * Misurato sul Pad l'11/09/2026: alla domanda «Come ti chiami»,
     * `Llama-3.2-3B-Instruct-Q4_0` ha chiamato `tool_details` e `library_list`,
     * ha scaricato sei documenti della Libreria e ha chiesto di aprire una
     * pagina web. Nel log della stessa generazione: `grammatica: no`.
     *
     * ⛔ Prima di stasera quella differenza non si vedeva da nessuna parte:
     * `supportsToolCalls` risponde «si» per quel modello e per gemma-4 allo
     * stesso modo. Queste due prove esistono perche' la riga deve CAMBIARE fra
     * i due casi — una riga uguale sempre non informa nessuno.
     */
    it('dice quando le richieste del modello NON si possono tenere a freno, in rosso', async () => {
        harness.controller.selectedProviderModel.value = {
            id: '/models/llama32.gguf', provider: 'local', displayName: 'Llama 3.2',
            chatCompatibility: 'unknown', supportedParameters: [],
            inputModalities: ['text'], outputModalities: ['text'],
        }
        const wrapper = await openDoctor()
        await chooseSection(wrapper, 'advanced')
        await wrapper.get('[data-testid="talos-doctor-local-parity-run"]').trigger('click')
        await flushPromises()

        const riga = wrapper.get('[data-testid="talos-doctor-local-parity-grammar"]')
        expect(riga.text()).toMatch(/NON si possono tenere|CANNOT be held/i)
        // ⛔ Rossa: un avviso grigio in mezzo ad altre righe grigie non e' un avviso.
        expect(riga.attributes('class')).toContain('--talos-danger')
        wrapper.unmount()
    })

    it('AL CONTRARIO: quando si possono tenere a freno lo dice, e non in rosso', async () => {
        parityRunner.run.mockResolvedValue({
            schema: 'talos.local-model-parity/1',
            verdict: 'compatible',
            model: { name: 'gemma.gguf', bytes: 123, modifiedAt: 7 },
            appBuild: 'R-test',
            engineBuild: 'llama-test',
            toolTransport: 'native-template',
            templateCapabilities: {
                supportsTools: true, supportsToolCalls: true, supportsSystemRole: true,
                grammarForTools: true,
            },
            fingerprint: '0123456789abcdef',
            summary: { passed: 6, failed: 0, skipped: 0 },
            checks: [
                { id: 'plain_text', status: 'pass', durationMs: 10, code: 'TALOS_LOCAL_PARITY_OK' },
            ],
        })
        harness.controller.selectedProviderModel.value = {
            id: '/models/gemma.gguf', provider: 'local', displayName: 'Gemma',
            chatCompatibility: 'unknown', supportedParameters: [],
            inputModalities: ['text'], outputModalities: ['text'],
        }
        const wrapper = await openDoctor()
        await chooseSection(wrapper, 'advanced')
        await wrapper.get('[data-testid="talos-doctor-local-parity-run"]').trigger('click')
        await flushPromises()

        const riga = wrapper.get('[data-testid="talos-doctor-local-parity-grammar"]')
        expect(riga.text()).toMatch(/si possono tenere|can be held/i)
        expect(riga.text()).not.toMatch(/NON si possono|CANNOT/i)
        expect(riga.attributes('class')).not.toContain('--talos-danger')
        wrapper.unmount()
    })

    it('non mostra il banco di parità senza un modello locale selezionato', async () => {
        const wrapper = await openDoctor()
        await chooseSection(wrapper, 'advanced')
        expect(wrapper.find('[data-testid="talos-doctor-local-parity-run"]').exists()).toBe(false)
        wrapper.unmount()
    })
})

/* -------------------------------------------------------------------------- *
 * ⛔⛔ UNA SONDA CHE LANCIA COSTA LA SUA RIGA, NON TUTTA LA STAZIONE
 * -------------------------------------------------------------------------- */

describe('⛔ la Diagnostica non resta MUTA quando la scansione cade', () => {
    /*
     * Il commento su `runScan` prometteva già questo comportamento — ma il
     * codice era `try { … } finally { … }` SENZA `catch`, e un `finally` non
     * ferma il lancio: spegne la rotellina e rilancia.
     *
     * Conseguenza: `rows` non veniva mai assegnato e la stazione restava
     * BIANCA. Trovato il 2026-08-10 dalle rejection della suite (compito #57):
     * sei da questo file solo, tutte cadute nel vuoto perché nessuno aspettava
     * la promessa di `onMounted`.
     */
    it('un guasto durante la scansione diventa una riga con il suo motivo', async () => {
        // La sonda esplode dove esplodeva davvero: leggendo la sessione attiva.
        const sano = harness.controller.chat.activeSession
        Object.defineProperty(harness.controller.chat, 'activeSession', {
            configurable: true,
            get() { throw new Error('sonda esplosa') },
        })
        let testo = ''
        try {
            testo = (await openDoctor()).text()
        } finally {
            Object.defineProperty(harness.controller.chat, 'activeSession', {
                configurable: true, writable: true, value: sano,
            })
        }
        expect(testo, 'la stazione deve dire che la diagnosi non è finita')
            .toMatch(/non è riuscita fino in fondo|did not finish/i)
        expect(testo, 'e deve portare il MOTIVO, non solo il fatto')
            .toContain('sonda esplosa')
    })

    /**
     * ⭐⭐⭐ IL RAGIONAMENTO CHE NON SI PUO' SPEGNERE E' TEMPO CHE LA PERSONA ASPETTA.
     *
     * Misurato sul Pad l'11/09/2026 su `LFM2.5-2.6B-Q4_0`: fra «primo token del
     * motore» (3,1 s) e «prima parola» (10,7 s) ci sono ~130 token di
     * ragionamento. La chat chiedeva gia' di spegnerlo — il template lo ignora.
     *
     * ⛔ La riga non deve MAI dire «si puo' spegnere» quando non si sa: sarebbe
     * mandare qualcuno a cercare un interruttore che non esiste.
     */
    it('DOCTOR-THINK-01 dice se il ragionamento si puo spegnere, e in dubbio dice di no', () => {
        const sorgente = readFileSync(resolve(
            process.cwd(), 'src/screens/DoctorScreen.vue',
        ), 'utf8')
        expect(sorgente).toContain('talos-doctor-local-parity-thinking')
        // ⛔ Il ramo positivo e' quello ESPLICITO: assente o falso cadono
        // entrambi su «ragiona sempre».
        expect(sorgente).toContain('templateCapabilities?.thinkingCanBeDisabled')
        // ⛔ Il ramo POSITIVO e' quello esplicito: assente o falso cadono
        // entrambi su «ragiona sempre».
        const riga = sorgente.slice(sorgente.indexOf('talos-doctor-local-parity-thinking'))
        expect(riga.indexOf('localParityThinkingOptional'))
            .toBeLessThan(riga.indexOf('localParityThinkingAlways'))
    })
})

describe('B19-DOCTOR · verifiche e misure', () => {
    it('identifies the verdict and ties the expanded list to the toggle', async () => {
        const wrapper = await openDoctor()
        try {
            const verdict = wrapper.get('[data-testid="talos-doctor-verdict"]')
            expect(verdict.get('h2').text()).toMatch(/checks? passed|problems? found/)
            expect(verdict.text()).toContain('Device check')
            const toggle = wrapper.get('[data-testid="talos-doctor-passing-toggle"]')
            const list = wrapper.get('#' + toggle.attributes('aria-controls'))
            expect(list.isVisible()).toBe(false)
            await toggle.trigger('click')
            expect(list.isVisible()).toBe(true)
            expect(toggle.attributes('aria-expanded')).toBe('true')
            expect(list.findAll('li').length).toBeGreaterThan(0)
        } finally { wrapper.unmount() }
    })

    it('distinguishes no recorded sends from collection turned off', async () => {
        for (const enabled of [false, true]) {
            harness.settings.state.shell.debug_diagnostics = enabled
            const wrapper = await openDoctor()
            try {
                await chooseSection(wrapper, 'data')
                expect(wrapper.get('[role="tabpanel"] h3').text()).toBe(enabled ? 'No sends recorded' : 'Recording off')
                expect(wrapper.find('[data-testid="talos-doctor-trace"]').exists()).toBe(false)
            } finally {
                wrapper.unmount()
                harness.settings.state.shell.debug_diagnostics = false
            }
        }
    })

    it('separates permission waits from tool time, keeping long model names and the wall duration', async () => {
        const trace = {
            model: 'model-with-a-long-name'.repeat(5), provider: 'local', outcome: 'ok' as const,
            durationMs: 3500, wallDurationMs: 9700, clockSuspect: true,
            rounds: [{
                startedAtMs: 0, durationMs: 3500, timeToFirstChunkMs: 410, cache: null, parallel: true,
                tools: [2300, 0].map((waitedForConsentMs, index) => ({
                    name: 'test-' + index, startedAtMs: 10, durationMs: 320, ok: true, errorCode: null, waitedForConsentMs,
                })),
            }],
        }
        harness.settings.state.shell.debug_diagnostics = true
        const spy = vi.spyOn(harness.controller, 'traces').mockReturnValue([trace])
        const wrapper = await openDoctor()
        try {
            await chooseSection(wrapper, 'data')
            const row = wrapper.get('[data-testid="talos-doctor-trace"]')
            expect(row.text()).toContain('9.7s')
            expect(row.text()).toContain(trace.model)
            expect(row.text()).toContain('320ms')
            expect(row.findAll('[data-testid="talos-doctor-wait"]').map(w => w.text())).toEqual(['Consent wait · 2.3s'])
        } finally {
            wrapper.unmount()
            spy.mockRestore()
            harness.settings.state.shell.debug_diagnostics = false
        }
    })

    it('warns about timing loss on the switch and separates copying from thread measurement', async () => {
        const wrapper = await openDoctor()
        try {
            await chooseSection(wrapper, 'advanced')
            const control = wrapper.get('[data-testid="talos-debug-diagnostics"]')
            expect(wrapper.get('#' + control.attributes('aria-describedby')).text()).toContain('clears recorded timings')
            const copy = wrapper.get('[data-testid="talos-doctor-copy"]')
            const tune = wrapper.get('[data-testid="talos-doctor-tune-threads"]')
            expect(copy.element.closest('section')?.textContent).toContain('Full report')
            expect(tune.element.closest('section')?.textContent).toContain('Performance')
            expect(tune.element.closest('section')?.textContent).not.toContain('Copy diagnostics')
        } finally { wrapper.unmount() }
    })

    it('clears the success indication if a second clipboard request fails immediately', async () => {
        const wrapper = await openDoctor()
        try {
            const button = wrapper.get('[data-testid="talos-doctor-copy"]')
            await button.trigger('click')
            await flushPromises()
            expect(button.text()).toContain('Copied')
            vi.mocked(writeTalosClipboardText).mockRejectedValueOnce(new Error('unavailable'))
            await button.trigger('click')
            await flushPromises()
            expect(button.text()).not.toContain('Copied')
            expect(wrapper.get('[role="alert"]').text()).toContain('clipboard')
            expect(wrapper.text()).not.toContain('Diagnostics copied')
        } finally { wrapper.unmount() }
    })

    it('does not send an oversized report to the clipboard', async () => {
        const spy = vi.spyOn(harness.controller, 'traces').mockReturnValue([{
            model: 'm'.repeat(64000), provider: 'local', outcome: 'ok', rounds: [],
            durationMs: 100, wallDurationMs: null, clockSuspect: false,
        }])
        const wrapper = await openDoctor()
        try {
            await wrapper.get('[data-testid="talos-doctor-copy"]').trigger('click')
            expect(writeTalosClipboardText).not.toHaveBeenCalled()
            expect(wrapper.get('[role="alert"]').text()).toContain('too large')
        } finally {
            spy.mockRestore()
            wrapper.unmount()
        }
    })

    it('labels skipped local checks separately from failed and passed checks', async () => {
        harness.controller.selectedProviderModel.value = {
            id: 'm', provider: 'local', displayName: 'Local',
            chatCompatibility: 'unknown', supportedParameters: [], inputModalities: [], outputModalities: [],
        }
        parityRunner.run.mockResolvedValue({
            verdict: 'incomplete', summary: { passed: 1, failed: 1, skipped: 1 },
            toolTransport: 'prompt-json-v1',
            checks: [
                { id: 'plain_text', status: 'pass', durationMs: 100 },
                { id: 'tool_call', status: 'fail', durationMs: 300 },
                { id: 'cancel', status: 'skipped', durationMs: 0 },
            ],
        })
        const wrapper = await openDoctor()
        try {
            await chooseSection(wrapper, 'advanced')
            await wrapper.get('[data-testid="talos-doctor-local-parity-run"]').trigger('click')
            await flushPromises()
            const rows = wrapper.findAll('[data-testid="talos-doctor-local-parity-result"] li')
            expect(rows[0].text()).toContain('Passed')
            expect(rows[1].text()).toContain('Failed')
            expect(rows[2].text()).toContain('Skipped')
            expect(rows[2].text()).not.toContain('0ms')
        } finally { wrapper.unmount() }
    })
})
