<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useTalosI18n } from '@/i18n'

/*
 * Il logo d'avvio sta in `index.html` e lo anima `src/avvio/intro.ts`, prima dell'app. Qui si aspetta che l'intro sia finita e lo si
 * toglie: prima non si può, sotto non ci sarebbe ancora l'app. Se quel file non è partito non si aspetta niente: il logo non deve mai
 * restare davanti a un'app viva.
 */
const FADE_MS = 120
const segno = document.getElementById('talos-avvio')
const avvio = window.__talosAvvio
const { t } = useTalosI18n()
const emit = defineEmits<{ done: [] }>()
let timer: ReturnType<typeof setTimeout> | undefined
let chiusa = false

function togli(): void {
    clearTimeout(timer)
    chiusa = true
    avvio?.togli()
    segno?.remove()
}

onMounted(async () => {
    segno?.setAttribute('aria-label', t('accessibility.loadingTalos'))
    await avvio?.fine
    if (chiusa) return
    if (segno) segno.dataset.leaving = 'true'
    timer = setTimeout(() => {
        togli()
        emit('done')
    }, FADE_MS)
})
onBeforeUnmount(togli)
</script>

<template><i hidden /></template>
