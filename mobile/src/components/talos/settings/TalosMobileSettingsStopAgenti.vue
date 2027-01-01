<script setup lang="ts">
import { computed, useId } from 'vue'
import { Check, SquareCode } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { scelteImpostazioneStopR4, testoFermaTuttoR4, type PreferenzaStopR4 } from '@/lib/harness/r4/fermaTuttoR4'

const props = defineProps<{ modelValue: PreferenzaStopR4; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [valore: PreferenzaStopR4] }>()
const { locale } = useTalosI18n()
const scelte = computed(() => scelteImpostazioneStopR4(locale.value))
const labelId = useId()
const hintId = useId()

function frecce(event: KeyboardEvent, index: number): void {
    if (props.disabled || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const count = scelte.value.length
    let next: number
    switch (event.key) {
        case 'ArrowDown':
        case 'ArrowRight': next = (index + 1) % count; break
        case 'ArrowUp':
        case 'ArrowLeft': next = (index + count - 1) % count; break
        case 'Home': next = 0; break
        case 'End': next = count - 1; break
        default: return
    }
    event.preventDefault()
    if (index === next) return
    // currentTarget is only available while the keyboard event is being dispatched.
    const group = (event.currentTarget as HTMLElement).parentElement
    const value = scelte.value[next]!.valore
    group?.querySelector<HTMLButtonElement>(`[data-stop-agenti="${value}"]`)?.focus()
    emit('update:modelValue', value)
}
</script>

<template>
    <section class="intel-card" data-testid="talos-settings-stop-agenti">
        <h3 :id="labelId" class="intel-title">
            <SquareCode aria-hidden="true" />
            <span>{{ testoFermaTuttoR4('impostazioni.titolo', locale) }}</span>
        </h3>
        <p :id="hintId" class="intel-hint">{{ testoFermaTuttoR4('impostazioni.aiuto', locale) }}</p>
        <div role="radiogroup" :aria-labelledby="labelId" :aria-describedby="hintId">
            <button
                v-for="(s, index) in scelte"
                :key="s.valore"
                type="button"
                role="radio"
                :data-stop-agenti="s.valore"
                :aria-checked="modelValue === s.valore"
                :tabindex="modelValue === s.valore ? 0 : -1"
                :disabled="disabled"
                class="talos-pressable intel-choice"
                @keydown="frecce($event, index)"
                @click="emit('update:modelValue', s.valore)"
            >
                <span>{{ s.etichetta }}</span>
                <span class="intel-mark" aria-hidden="true"><Check v-if="modelValue === s.valore" /></span>
            </button>
        </div>
    </section>
</template>
