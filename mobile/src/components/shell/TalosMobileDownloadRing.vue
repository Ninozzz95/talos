<script setup lang="ts">
/**
 * Il pulsante dei download nell'intestazione — bozzetto «Modelli locali e Hugging Face» 0.1.52 approvato il
 * 02/12/2026, modo «Proposta» (`dlIcon()`).
 *
 * Prima era un centro download a tendina, con pausa, ripresa e annullo dentro: una seconda copia, più piccola, di ciò
 * che «I miei modelli» mostra già. Ora è un pulsante solo: un anello che si riempie (fermo, niente numero che pulsa),
 * rosso quando il download si è fermato, e il tocco porta a «In arrivo» in «I miei modelli», dove stanno i comandi.
 * Il nome del file resta lo stesso perché quattro superfici lo montano già, pigro.
 */
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import { talosModelTransfers, talosRetainModelTransferObserver } from '@/stores/modelTransfers'
import { talosSetBrowseTab } from '@/stores/localModels'
import { TalosLmpIcon } from '@/components/talos/models/lmpIcons'

const { t } = useTalosI18n()
const router = useRouter()
const CIRC = 2 * Math.PI * 17

const first = computed(() => talosModelTransfers.items[0] ?? null)
const percent = computed(() => {
    const item = first.value
    if (!item || !(item.totalBytes > 0)) return 0
    return Math.max(0, Math.min(100, Math.round(item.haveBytes / item.totalBytes * 100)))
})
const offset = computed(() => (CIRC * (1 - percent.value / 100)).toFixed(1))
// Riga 283 m: «Sto scaricando» solo mentre scarica; in pausa, fallito, in coda o in verifica la parola dello stato vero.
const label = computed(() => {
    const item = first.value
    if (!item) return ''
    const word = item.phase === 'running'
        ? t('localModelsPage.incoming')
        : t(`localModels.downloadCenter.phases.${item.phase}`)
    return `${word}: ${item.modelName ?? ''} ${percent.value}%`.replace(/ {2,}/g, ' ')
})

let releaseObserver: (() => void) | null = null
onMounted(() => { releaseObserver = talosRetainModelTransferObserver() })
onBeforeUnmount(() => { releaseObserver?.(); releaseObserver = null })

function goToMine(): void {
    talosSetBrowseTab('installed')
    void router?.push({ name: 'settings-models-local' })
}
</script>

<template>
    <button
        v-if="first"
        type="button"
        data-testid="talos-download-center-trigger"
        :aria-label="label"
        class="talos-pressable pointer-events-auto relative inline-flex min-h-touch min-w-touch shrink-0 items-center justify-center rounded-[var(--talos-radius-control)] text-[var(--talos-muted)] hover:bg-[var(--talos-active)] hover:text-[var(--talos-text)]"
        @click="goToMine"
    >
        <TalosLmpIcon name="dl" />
        <svg class="pointer-events-none absolute inset-[6px]" viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="17" fill="none" stroke="var(--talos-active)" stroke-width="2" />
            <circle
                data-testid="talos-download-ring-arc"
                cx="18"
                cy="18"
                r="17"
                fill="none"
                :stroke="first.phase === 'failed' ? 'var(--talos-danger-bar)' : 'var(--talos-accent)'"
                stroke-width="2"
                :stroke-dasharray="CIRC.toFixed(1)"
                :stroke-dashoffset="offset"
                transform="rotate(-90 18 18)"
            />
        </svg>
    </button>
</template>
