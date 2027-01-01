<script setup lang="ts">
import './settingsLanguage.css'
import { computed } from 'vue'
import { Circle, CircleCheck, Languages } from '@lucide/vue'
import { talosT, useTalosLocalization } from '@/i18n'
import type { TalosLocaleMode, TalosSupportedLocale } from '@/i18n/contracts'

const { state, setMode } = useTalosLocalization()

function languageName(locale: TalosSupportedLocale): string {
    return talosT(locale === 'it' ? 'language.italian' : 'language.english')
}

const choices = computed(() => {
    // The global translator is not reactive outside the component render.
    void state.locale
    return [
        { mode: 'system', label: talosT('language.system'),
            detail: talosT('language.currentSystem', { language: languageName(state.systemLocale) }) },
        { mode: 'it', label: languageName('it'), detail: talosT('language.italianDetail') },
        { mode: 'en', label: languageName('en'), detail: talosT('language.englishDetail') },
    ] as const
})

function select(mode: TalosLocaleMode): void {
    // Selecting the active language again can retry an unsuccessful save.
    if (!state.switching && (mode !== state.mode || state.error)) void setMode(mode)
}

function move(event: KeyboardEvent, index: number): void {
    if (state.switching || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const count = choices.value.length
    let next: number
    switch (event.key) {
        case 'Home': next = 0; break
        case 'End': next = count - 1; break
        case 'ArrowUp':
        case 'ArrowLeft': next = (index + count - 1) % count; break
        case 'ArrowDown':
        case 'ArrowRight': next = (index + 1) % count; break
        default: return
    }
    event.preventDefault()
    const group = (event.currentTarget as HTMLButtonElement).parentElement
    const option = group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]
    option?.focus()
    option?.click()
}
</script>

<template>
    <div class="settings-language" data-testid="talos-settings-language">
        <div class="language-current" data-testid="talos-language-current">
            <span>{{ talosT('language.interfaceLanguage') }}</span>
            <strong>{{ languageName(state.locale) }}</strong>
            <Languages aria-hidden="true" />
        </div>
        <p>{{ talosT('language.description') }}</p>
        <div role="radiogroup" :aria-label="talosT('language.interfaceLanguage')" :aria-busy="state.switching">
            <button
                v-for="(choice, index) in choices"
                :key="choice.mode"
                type="button"
                role="radio"
                data-testid="talos-language-choice"
                :data-language-mode="choice.mode"
                :aria-checked="state.mode === choice.mode"
                :aria-disabled="state.switching"
                :tabindex="state.mode === choice.mode ? 0 : -1"
                class="talos-pressable"
                @keydown="move($event, index)"
                @click="select(choice.mode)"
            >
                <span>
                    <strong>{{ choice.label }}</strong>
                    <small>{{ choice.detail }}</small>
                </span>
                <component :is="state.mode === choice.mode ? CircleCheck : Circle" aria-hidden="true" />
            </button>
        </div>
        <p v-if="state.switching" role="status">{{ talosT('language.switching') }}</p>
        <p v-else-if="state.error" role="alert">{{ state.error }}</p>
    </div>
</template>
