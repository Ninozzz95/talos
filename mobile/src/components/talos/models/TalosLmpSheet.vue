<script setup lang="ts">
/**
 * Il foglio dal basso del bozzetto 0.1.52 (`sheet()`): al posto dei menu a tendina, sopra uno sfondo scuro, con la
 * maniglia in alto. Sul tablet resta al centro (lo dice il foglio di stile). Si chiude toccando fuori, con Esc o con
 * Indietro di Android, e il fuoco entra nel primo comando, così chi usa la tastiera o il lettore di schermo ci si trova
 * dentro.
 */
import { nextTick, onMounted, onUnmounted, ref } from 'vue'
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

function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') emit('close')
}
onMounted(async () => {
    document.addEventListener('keydown', onKey)
    await nextTick()
    box.value?.querySelector<HTMLElement>('button, input')?.focus()
})
onUnmounted(() => document.removeEventListener('keydown', onKey))
</script>

<template>
    <Teleport to="body">
        <div class="lmp-sheetwrap" @click.self="emit('close')">
            <div ref="box" class="lmp-sheet lmp" role="dialog" aria-modal="true" :aria-label="label" data-testid="talos-lmp-sheet">
                <div class="lmp-grab" aria-hidden="true" />
                <slot />
            </div>
        </div>
    </Teleport>
</template>
