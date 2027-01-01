// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createTalosI18n, useTalosLocalization } from '@/i18n'
import VoiceSettings from '@/components/talos/settings/TalosMobileVoiceSettings.vue'
import SpeechRecognition from '@/components/talos/settings/TalosMobileRiconoscimentoVocale.vue'
import LiveText from '@/components/talos/settings/TalosMobileTestoDalVivo.vue'
import Enrollment from '@/components/talos/settings/voice/TalosMobilePersonalVoiceEnrollment.vue'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'

const mocks = vi.hoisted(() => ({
    update: vi.fn(), speak: vi.fn(), supported: vi.fn(), profiles: vi.fn(), status: vi.fn(),
    languages: vi.fn(), remove: vi.fn(), discard: vi.fn(), listen: vi.fn(), start: vi.fn(),
    voice: { dictation_language: 'auto', engine: 'system', personal_profile_id: '', voice_uri: null, rate: 1.2, pitch: 0.8 },
}))
vi.mock('@/services/nativeLocale', () => ({
    readRememberedTalosLocaleMode: () => 'en',
    hydrateTalosLocaleEnvironment: async () => ({ mode: 'en', systemLanguageTags: ['en-US'] }),
    persistTalosLocaleMode: vi.fn(),
}))
vi.mock('@/services/dictationCasa', () => ({ talosLingueDichiarate: mocks.languages }))
vi.mock('@/stores/settings', () => ({
    useSettingsStore: () => ({ state: { voice: mocks.voice }, setVoicePreferences: mocks.update }),
}))
vi.mock('@/stores/toasts', () => ({ useTalosMobileToasts: () => ({ push: vi.fn() }) }))
vi.mock('@/services/speech', () => ({
    useTalosSpeechService: () => ({
        supported: mocks.supported,
        speak: mocks.speak,
        voices: () => [
            { voiceURI: 'first', name: 'Robin', lang: 'en-US' },
            { voiceURI: 'other', name: 'Alba', lang: 'it-IT' },
        ],
    }),
}))
vi.mock('@/services/personalVoice', () => ({
    talosPersonalVoiceProfiles: mocks.profiles,
    talosPersonalVoiceStatus: mocks.status,
    talosPersonalVoiceSpeechAdapter: () => ({ speak: vi.fn() }),
    talosDeletePersonalVoiceProfile: mocks.remove,
    talosDiscardVoiceEnrollmentSession: mocks.discard,
    talosStartVoiceEnrollment: mocks.start,
    talosOnPersonalVoiceDone: vi.fn(),
    talosOnPersonalVoiceError: vi.fn(),
    talosOnVoiceEnrollmentLevel: vi.fn(),
    talosStartMicLevelPeek: mocks.listen,
    talosStopMicLevelPeek: vi.fn(),
}))

const by = (id: string) => '[data-testid="talos-' + id + '"]'
const profile = { id: 'one', name: 'Studio & Luce', language: 'it-IT', compatible: true }
enableAutoUnmount(afterEach)
beforeEach(async () => {
    vi.resetAllMocks()
    await createTalosI18n()
    await useTalosLocalization().setMode('en')
    mocks.supported.mockReturnValue(true)
    mocks.languages.mockResolvedValue({ languages: ['it-IT', 'en-US'] })
    mocks.status.mockResolvedValue({ supported: true, installed: true })
    mocks.profiles.mockResolvedValue([profile])
    mocks.start.mockResolvedValue({ resumedSlotIndexes: [] })
    Object.assign(mocks.voice, { engine: 'system', dictation_language: 'auto', personal_profile_id: '' })
})
beforeEach(() => { document.body.replaceChildren() })

async function openVoice() {
    const wrapper = mount(VoiceSettings, { attachTo: document.body })
    await vi.dynamicImportSettled()
    await flushPromises()
    return wrapper
}

describe('B17 · Dictation and reading', () => {
    it('keeps a missing saved language selected and explains the menu language is separate', async () => {
        mocks.voice.dictation_language = 'de-DE'
        const w = await openVoice()
        expect(w.get(by('dictation-language')).text()).toMatch(/menu language/i)
        expect(w.get(by('dictation-unlisted')).attributes('role')).toBe('status')
        const picker = w.getComponent(TalosThemedSelect)
        expect(picker.props('modelValue')).toBe('de-DE')
        expect(picker.props('items').filter(item => item.value === 'de-DE')).toHaveLength(1)
        expect(mocks.update).not.toHaveBeenCalled()
        picker.vm.$emit('update:modelValue', 'it-IT')
        expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ dictation_language: 'it-IT' })
    })

    it('shows the dictation picker but no fake controls on a device with no speech services', async () => {
        mocks.supported.mockReturnValue(false)
        mocks.status.mockResolvedValue({ supported: false, installed: false })
        mocks.profiles.mockResolvedValue([])
        const w = await openVoice()
        expect(w.find(by('dictation-language')).exists()).toBe(true)
        expect(w.find(by('dictation-unlisted')).exists()).toBe(false)
        expect(w.find(by('tts-controls')).exists()).toBe(false)
        expect(w.find(by('personal-voice-install')).exists()).toBe(false)
        expect(w.find(by('voice-recognition')).exists()).toBe(false)
        expect(w.get(by('voice-unavailable')).text()).toMatch(/not available/i)
    })

    it('does not present an incompatible saved profile as the voice being used', async () => {
        Object.assign(mocks.voice, { engine: 'personal', personal_profile_id: profile.id })
        mocks.profiles.mockResolvedValue([{ ...profile, compatible: false }])
        const w = await openVoice()
        expect(w.find(by('personal-voice-in-use')).exists()).toBe(false)
        expect(w.find(by('personal-voice-preview')).exists()).toBe(false)
        expect(w.get(by('voice-fallback')).text()).toMatch(/system voice/i)
        expect(w.get(by('tts-controls')).text()).toContain('Robin')
        expect(mocks.update).not.toHaveBeenCalled()
    })

    it('retains the compatible personal selection when expanding the list of system voices', async () => {
        Object.assign(mocks.voice, { engine: 'personal', personal_profile_id: profile.id })
        const w = await openVoice()
        const toggle = w.get(by('voice-all-languages')).get('[role="switch"]')
        const picker = w.findAllComponents(TalosThemedSelect)[1]!
        expect(picker.props('items').some(item => item.value === 'other')).toBe(false)
        await toggle.trigger('click')
        expect(toggle.attributes('aria-checked')).toBe('true')
        expect(picker.props('items').some(item => item.value === 'other')).toBe(true)
        expect(picker.props('modelValue')).toBe('personal:one')
        expect(w.find(by('voice-fallback')).exists()).toBe(false)
        expect(w.find(by('personal-voice-in-use')).exists()).toBe(true)
        expect(mocks.update).not.toHaveBeenCalled()
    })

    it.each([['en', '1.2×', '0.8'], ['it', '1,2×', '0,8']] as const)('announces localized values in %s', async (lang, rate, pitch) => {
        await useTalosLocalization().setMode(lang)
        const w = await openVoice()
        const ranges = w.findAll('input[type="range"]')
        expect(ranges.map(i => i.attributes('aria-valuetext'))).toEqual([rate, pitch])
        await ranges[0]!.setValue('1.5')
        await ranges[1]!.setValue('1.1')
        expect(mocks.update).toHaveBeenCalledWith({ rate: 1.5 })
        expect(mocks.update).toHaveBeenCalledWith({ pitch: 1.1 })
    })

    it('announces a failed preview without claiming playback or changing the voice', async () => {
        mocks.speak.mockImplementation(async (_text, options) => options.onerror?.('silenced'))
        const w = await openVoice()
        await w.get(by('voice-preview')).trigger('click')
        await flushPromises()
        expect(w.get(by('tts-controls')).get('[role="alert"]').text()).toMatch(/preview/i)
        expect(mocks.update).not.toHaveBeenCalled()
    })
})

describe('B17 · Voice downloads and enrollment', () => {
    it('reports the actual local download percentage before a failed verification', async () => {
        const servizio = { pronto: vi.fn().mockResolvedValue(false), installa: vi.fn(), rimuovi: vi.fn() }
        let finish!: (value: { ok: false, motivo: string }) => void
        servizio.installa.mockImplementation(progress => new Promise(resolve => {
            finish = resolve
            progress({ fase: 'scarico', fatti: 29, totali: 50 })
        }))
        const w = mount(SpeechRecognition, { props: { servizio } })
        await flushPromises()
        await w.get(by('voice-recognition-download')).trigger('click')
        await flushPromises()
        expect(w.get('progress').attributes('value')).toBe('58')
        expect(w.get('progress').attributes('aria-label')).toBeTruthy()
        finish({ ok: false, motivo: 'offline' })
        await flushPromises()
        expect(w.find('progress').exists()).toBe(false)
        expect(w.get(by('voice-recognition-error')).attributes('role')).toBe('alert')
    })

    it('restores focus on cancel and keeps the local model', async () => {
        const servizio = { pronto: vi.fn().mockResolvedValue(true), installa: vi.fn(), rimuovi: vi.fn() }
        const w = mount(SpeechRecognition, { props: { servizio }, attachTo: document.body })
        await flushPromises()
        await w.get(by('voice-recognition-remove')).trigger('click')
        expect(document.activeElement).toBe(w.get(by('voice-recognition-remove-no')).element)
        await w.get(by('voice-recognition-remove-no')).trigger('click')
        expect(document.activeElement).toBe(w.get(by('voice-recognition-remove')).element)
        expect(servizio.rimuovi).not.toHaveBeenCalled()
    })

    it('distinguishes live text off from a missing model without triggering a download', async () => {
        const servizio = { acceso: () => false, pronto: async () => true, accendi: vi.fn(), spegni: vi.fn(), rimuovi: vi.fn() }
        const w = mount(LiveText, { props: { servizio } })
        await flushPromises()
        expect(w.get(by('live-text-status')).text()).toMatch(/installed.*off/i)
        expect(w.get(by('live-text-switch')).attributes('aria-checked')).toBe('false')
        await w.get(by('live-text-remove')).trigger('click')
        await w.get(by('live-text-remove-no')).trigger('click')
        expect(servizio.rimuovi).not.toHaveBeenCalled()
        expect(servizio.accendi).not.toHaveBeenCalled()
    })

    it('keeps live text disabled until consent, restores focus on cancel and explains low storage', async () => {
        const servizio = { acceso: () => false, pronto: async () => false, accendi: vi.fn(), spegni: vi.fn(), rimuovi: vi.fn() }
        servizio.accendi.mockResolvedValue({ ok: false, motivo: 'TALOS_ASR_DAL_VIVO_SPAZIO' })
        const w = mount(LiveText, { props: { servizio }, attachTo: document.body })
        await flushPromises()
        await w.get(by('live-text-switch')).trigger('click')
        await flushPromises()
        expect(document.activeElement).toBe(w.get(by('live-text-download-no')).element)
        await w.get(by('live-text-download-no')).trigger('click')
        expect(document.activeElement).toBe(w.get(by('live-text-switch')).element)
        expect(servizio.accendi).not.toHaveBeenCalled()
        await w.get(by('live-text-switch')).trigger('click')
        await flushPromises()
        await w.get(by('live-text-download-yes')).trigger('click')
        await flushPromises()
        expect(w.get('[role="alert"]').text()).toContain('MB')
        expect(w.get(by('live-text-switch')).attributes('aria-checked')).toBe('false')
    })

    it('names the specific profile in the confirmation and cancels without deleting it', async () => {
        const w = await openVoice()
        await w.get(by('personal-voice-delete')).trigger('click')
        const confirm = w.get(by('personal-voice-confirm'))
        expect(confirm.text()).toContain(profile.name)
        await confirm.get('button').trigger('click')
        expect(w.find(by('personal-voice-delete-confirm')).exists()).toBe(false)
        expect(mocks.remove).not.toHaveBeenCalled()
    })

    it('labels the edit field and keeps the current profile when rename is cancelled', async () => {
        const w = await openVoice()
        await w.get(by('personal-voice-rename')).trigger('click')
        const name = w.get<HTMLInputElement>('input[type="text"]')
        expect(name.element.labels?.[0]?.textContent?.trim()).toBeTruthy()
        expect(name.element.value).toBe(profile.name)
        await w.get(by('personal-voice-rename-cancel')).trigger('click')
        expect(w.get(by('personal-voice-profile')).text()).toContain(profile.name)
    })

    it('names the enrollment dialog and requires all three consents before the mic check', async () => {
        const w = mount(Enrollment, { props: { existingProfileCount: 1 }, global: { stubs: { teleport: true } }, attachTo: document.body })
        await flushPromises()
        expect(w.get('[role="dialog"]').attributes('aria-label')).toBeTruthy()
        const forward = () => w.get<HTMLButtonElement>(by('personal-voice-consent-continue'))
        for (const id of ['identity', 'storage', 'mic']) {
            expect(forward().element.disabled).toBe(true)
            await w.get(by('personal-voice-consent-' + id)).trigger('click')
            await flushPromises()
            expect(w.get(by('personal-voice-consent-' + id)).attributes('aria-checked')).toBe('true')
        }
        expect(forward().element.disabled).toBe(false)
        expect(mocks.listen).not.toHaveBeenCalled()
        await forward().trigger('click')
        expect(mocks.listen).toHaveBeenCalledTimes(1)
    })
})
