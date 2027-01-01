<script setup lang="ts">
/**
 * Una riga del Hub, come nel bozzetto approvato il 02/12/2026 (0.1.52, modo «Proposta»).
 *
 * Nome leggibile (lo stesso della pillola della chat), chi l'ha pubblicato e quanti l'hanno scaricato, poi la barra
 * con versione, taglia e verdetto. Chi non entra sta in fondo, grigio, e dice perché.
 */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useTalosI18n } from '@/i18n'
import type { TalosHuggingFaceModel } from '@/lib/models/huggingFace'
import { talosFormatBytes, talosFormatCompactCount } from '@/lib/models/presentation'
import { talosBrowseRowJudgement, talosMemoryFit, talosReadableModelName, type TalosLocalDevice } from '@/lib/models/localModelsPage'
import TalosModelFitBar from '@/components/talos/models/TalosModelFitBar.vue'
import { TalosLmpIcon } from '@/components/talos/models/lmpIcons'

const props = defineProps<{
    model: TalosHuggingFaceModel
    device: TalosLocalDevice | null
    /** In fondo, fra ciò che non entra. */
    out?: boolean
    /** Già sul telefono. */
    installed?: boolean
    /** Percentuale del download in corso, o «failed». */
    progress?: number | 'failed' | null
}>()

const { t, locale } = useTalosI18n()

const target = computed(() => {
    const [owner, repo, ...rest] = props.model.id.split('/')
    if (!owner || !repo || rest.length) return null
    return { name: 'settings-models-local-repo', params: { owner, repo }, query: { revision: props.model.revision ?? 'main' } }
})
const name = computed(() => talosReadableModelName(props.model.id).name)
const publisher = computed(() => props.model.id.split('/')[0] ?? '')
const downloads = computed(() => t('localModelsPage.dlsN', { s: talosFormatCompactCount(props.model.downloads, locale.value) }))
// La versione che la pagina sceglierà (anche una Q8, se è l'unica); senza scelta, la Q4 della ricerca.
const judged = computed(() => talosBrowseRowJudgement(props.model, props.device))
const variant = computed(() => {
    const v = judged.value.version
    return v ? { quantisation: v.label, fileBytes: v.totalBytes, estimated: v.estimated } : props.model.browseVariant
})
// 0.1.54: una taglia stimata dai parametri si legge «~604 MB»; i byte veri del Hub (quelli della pagina) senza «~».
const bytes = (n: number) => `${variant.value?.estimated ? '~' : ''}${talosFormatBytes(n, locale.value)}`
const fit = computed(() => talosMemoryFit(variant.value?.fileBytes ?? null, props.device))
const fitWord = computed(() => fit.value.tone === 'ok' ? t('localModelsPage.fitOk')
    : fit.value.tone === 'tight' ? t('localModelsPage.fitTight')
        : fit.value.tone === 'over' ? t('localModelsPage.fitOver') : '')
const label = computed(() => {
    const v = variant.value
    if (!v) return ''
    return [v.quantisation, bytes(v.fileBytes), fitWord.value].filter(Boolean).join(' · ')
})
// Senza una versione misurata non c'è «la più piccola» da citare: si dice quello, non «0 B».
const why = computed(() => !variant.value ? t('localModelsPage.notFitNoVersion') : t('localModelsPage.notFitWhy', {
    q: variant.value?.quantisation ?? '',
    need: bytes(fit.value.needBytes ?? 0),
    free: talosFormatBytes(fit.value.freeBytes ?? 0, locale.value),
}))
</script>

<template>
    <component
        :is="target ? RouterLink : 'div'"
        :to="target ?? undefined"
        class="lmp-row"
        :class="{ 'lmp-out': out }"
        data-testid="talos-models-result"
        :data-model-repo="model.id"
    >
        <div class="lmp-rb">
            <div class="lmp-rt">
                <span class="lmp-rn">{{ name }}</span>
                <span v-if="installed" class="lmp-chip lmp-ok"><TalosLmpIcon name="check" />{{ t('localModelsPage.mine') }}</span>
                <span v-else-if="!out && progress !== null && progress !== undefined" class="lmp-chip lmp-busy lmp-num">{{ progress === 'failed' ? t('models.local18Failed') : `${progress}%` }}</span>
            </div>
            <div class="lmp-rs">{{ publisher }} · {{ downloads }}</div>
            <TalosModelFitBar
                v-if="variant"
                :tone="out ? 'over' : fit.tone"
                :ratio="fit.ratio"
                :label="out ? t('localModelsPage.fitOver') : label"
                :muted="out"
            />
            <div v-if="out || judged.verdict === 'unsized'" class="lmp-why" data-testid="talos-lmp-why">{{ out ? why : t('localModelsPage.unsizedWhy') }}</div>
        </div>
    </component>
</template>
