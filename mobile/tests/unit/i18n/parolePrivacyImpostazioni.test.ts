import { describe, expect, it } from 'vitest'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

/**
 * What the Settings say about data leaving the device. A shorter text may drop anything except these: they are read
 * where the person decides, so none may disappear or promise more than before.
 */
const PHRASES = {
    en: [
        [TALOS_EN_MESSAGES.search.description, 'downloaded and read on this device — only the query leaves it'],
        [TALOS_EN_MESSAGES.search.searxngNote, 'no third party sees the query at all'],
        [TALOS_EN_MESSAGES.search.duckduckgoNote, 'Only the query leaves this device'],
        [TALOS_EN_MESSAGES.search.permissionTitle, 'let the query leave'],
        [TALOS_EN_MESSAGES.search.keyForgotten, 'removed from this device'],
        [TALOS_EN_MESSAGES.search.keyStillSaved, 'still saved on this device'],
        [TALOS_EN_MESSAGES.voice.localBody, 'Your voice does not leave the device for this step'],
        [TALOS_EN_MESSAGES.voice.liveBody, 'runs on this device'],
        [TALOS_EN_MESSAGES.voice.readHint, 'Uses a device voice'],
    ],
    it: [
        [TALOS_IT_MESSAGES.search.description, 'scaricate e lette su questo dispositivo: soltanto la query lo lascia'],
        [TALOS_IT_MESSAGES.search.searxngNote, 'nessuna terza parte vede la query'],
        [TALOS_IT_MESSAGES.search.duckduckgoNote, 'Solo la query lascia questo dispositivo'],
        [TALOS_IT_MESSAGES.search.permissionTitle, 'far uscire la query'],
        [TALOS_IT_MESSAGES.search.keyForgotten, 'rimossa da questo dispositivo'],
        [TALOS_IT_MESSAGES.search.keyStillSaved, 'ancora salvata su questo dispositivo'],
        [TALOS_IT_MESSAGES.voice.localBody, 'Per questo passaggio la tua voce non esce dal dispositivo'],
        [TALOS_IT_MESSAGES.voice.liveBody, 'gira su questo dispositivo'],
        [TALOS_IT_MESSAGES.voice.readHint, 'Usa una voce del dispositivo'],
    ],
} as const

describe('Settings · what is said about data leaving the device', () => {
    it.each(['en', 'it'] as const)('keeps every privacy sentence, %s', (locale) => {
        for (const [text, phrase] of PHRASES[locale]) expect(text).toContain(phrase)
    })
})
