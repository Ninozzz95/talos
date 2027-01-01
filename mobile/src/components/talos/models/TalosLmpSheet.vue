<script setup lang="ts">
/**
 * Il foglio dal basso del bozzetto 0.1.52 (`sheet()`): al posto dei menu a tendina, sopra uno sfondo scuro, con la
 * maniglia in alto. Sul tablet resta al centro (lo dice il foglio di stile). Si chiude toccando fuori, con Esc o con
 * Indietro di Android. Se il primo comando è sotto la parte visibile, si parte dal foglio per leggere il riepilogo.
 */
import { onMounted, onUnmounted, onUpdated, ref } from 'vue'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'

defineProps<{ label: string }>()
const emit = defineEmits<{ close: [] }>()
const box = ref<HTMLElement | null>(null)

/*
 * Pad 09/12/2026: Indietro di Android chiude il foglio e basta. Senza questa iscrizione App.vue non lo vedeva, risaliva
 * la cronologia e da «I miei modelli» si finiva in Model Lab: il foglio spariva solo perché spariva la pagina.
 * Il foglio esiste solo da aperto (`v-if` di chi lo usa), quindi l'iscrizione vive quanto lui.
 */
useTalosOverlayBack(() => emit('close'))

const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
const controls = () => box.value?.querySelectorAll<HTMLElement>('button:enabled, input:enabled, a[href]')

function focusPanel(): void {
    // The same sheet changes from file actions to rename or confirmation.
    if (!box.value || box.value.contains(document.activeElement)) return
    box.value.scrollTop = 0
    const first = controls()?.[0]
    const belowFold = !first || first.getBoundingClientRect().bottom > box.value.getBoundingClientRect().bottom
    const target = belowFold ? box.value : first
    target.focus({ preventScroll: true })
}
function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
        event.preventDefault()
        emit('close')
        return
    }
    if (event.key !== 'Tab') return
    const list = controls()
    if (!list?.length) return
    const first = list[0]!
    const last = list[list.length - 1]!
    const active = document.activeElement
    if (active === box.value || !box.value?.contains(active) || active === (event.shiftKey ? first : last)) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next.focus()
    }
}
onMounted(() => {
    document.addEventListener('keydown', onKey)
    focusPanel()
})
onUpdated(focusPanel)
onUnmounted(() => {
    document.removeEventListener('keydown', onKey)
    if (trigger?.isConnected && document.activeElement === document.body) trigger.focus({ preventScroll: true })
})
</script>

<template>
    <Teleport to="body">
        <div class="lmp-sheetwrap" @click.self="emit('close')">
            <div ref="box" class="lmp-sheet lmp" tabindex="-1" role="dialog" aria-modal="true" :aria-label="label" data-testid="talos-lmp-sheet">
                <div class="lmp-grab" aria-hidden="true" />
                <slot />
            </div>
        </div>
    </Teleport>
</template>
