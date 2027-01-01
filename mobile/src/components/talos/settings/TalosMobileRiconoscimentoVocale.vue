<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Cpu, Download, Trash2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { useTalosI18n } from '@/i18n'
import { TALOS_MODELLO_PARAKEET } from '@/lib/voice/modelloParakeet'
import type { TalosAsrInstallProgress } from '@/services/asrModelInstall'

/**
 * N12 — «Riconoscimento vocale sul dispositivo» nelle Impostazioni della voce: scaricare o togliere il modello che dà alla
 * dettatura il testo finale (Parakeet). Decisioni dell'owner del 12/10/2026: modello scaricato al primo uso (~670 MB),
 * il riconoscitore di oggi resta come riserva.
 *
 * ⛔ Dice solo cose vere: «pronto» quando il motore lo conferma (file e impronte), il progresso quello del trasferimento, e
 * il costo in chiaro — spazio e memoria. ⛔ Azioni una sotto l'altra, mai affiancate.
 *
 * Il servizio arriva come proprietà solo per le prove; di serie si carica a richiesta (niente nel pacchetto d'avvio).
 */
interface Servizio {
    pronto(): Promise<boolean>
    installa(onProgress: (p: TalosAsrInstallProgress) => void): Promise<{ ok: true } | { ok: false, motivo: string }>
    rimuovi(): Promise<number>
}
const props = withDefaults(defineProps<{ servizio?: Servizio }>(), { servizio: undefined })
const { t, locale } = useTalosI18n()

async function servizio(): Promise<Servizio> {
    if (props.servizio) return props.servizio
    const m = await import('@/services/asrModelInstall')
    return { pronto: m.talosModelloVocalePronto, installa: m.talosInstallaModelloVocale, rimuovi: m.talosRimuoviModelloVocale }
}

const pronto = ref<boolean | null>(null)
const progresso = ref<TalosAsrInstallProgress | null>(null)
const chiedeConferma = ref(false)
const inCorso = computed(() => ['avvio', 'scarico', 'verifica'].includes(progresso.value?.fase ?? ''))
const percento = computed(() => {
    const p = progresso.value
    return p?.fase === 'scarico' && p.totali > 0 ? Math.min(100, Math.floor(100 * p.fatti / p.totali)) : 0
})
const megabyte = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(Math.round(TALOS_MODELLO_PARAKEET.byteTotali / 1e6)))

async function rileggi(): Promise<void> {
    try { pronto.value = await (await servizio()).pronto() } catch { pronto.value = false }
}
onMounted(rileggi)

async function scarica(): Promise<void> {
    if (inCorso.value) return
    progresso.value = { fase: 'avvio' }
    try {
        const esito = await (await servizio()).installa((p) => { progresso.value = p })
        progresso.value = esito.ok ? null : { fase: 'fallito', motivo: esito.motivo }
    } catch (guasto) {
        progresso.value = { fase: 'fallito', motivo: guasto instanceof Error ? guasto.message : 'unavailable' }
    }
    await rileggi()
}

async function rimuovi(): Promise<void> {
    chiedeConferma.value = false
    try { await (await servizio()).rimuovi() } catch { /* lo stato riletto dice la verità */ }
    progresso.value = null
    await rileggi()
}

const removeButton = ref<InstanceType<typeof Button> | null>(null)
const keepButton = ref<InstanceType<typeof Button> | null>(null)
watch(chiedeConferma, (open) => {
    const target = open ? keepButton.value : removeButton.value
    target?.$el.focus()
}, { flush: 'post' })
</script>

<template>
    <section data-testid="talos-voice-recognition" class="voice-box">
        <header><Cpu aria-hidden="true" /><h2>{{ t('voice.localTitle') }}</h2></header>
        <p>{{ t('voice.localBody') }}</p>
        <p class="voice-size">{{ t('voice.localCost', { size: megabyte }) }}</p>
        <p v-if="!inCorso" data-testid="talos-voice-recognition-status" role="status" class="voice-status">
            {{ pronto ? t('voiceRecognition.ready') : pronto === null ? t('voiceRecognition.verifying') : t('voiceRecognition.notInstalled') }}
        </p>

        <div v-if="pronto && chiedeConferma" data-testid="talos-voice-recognition-confirm"
            class="voice-confirm" @keydown.esc.stop="chiedeConferma = false">
            <p>{{ t('voiceRecognition.removeBody', { size: megabyte }) }}</p>
            <Button type="button" data-testid="talos-voice-recognition-remove-yes" variant="destructive" @click="rimuovi">
                {{ t('voiceRecognition.removeYes') }}
            </Button>
            <Button ref="keepButton" type="button" data-testid="talos-voice-recognition-remove-no" variant="outline" @click="chiedeConferma = false">
                {{ t('voiceRecognition.removeNo') }}
            </Button>
        </div>
        <Button v-else-if="pronto" ref="removeButton" type="button" data-testid="talos-voice-recognition-remove"
            variant="ghost" class="talos-pressable voice-action voice-remove" @click="chiedeConferma = true">
            <Trash2 aria-hidden="true" />{{ t('voiceRecognition.remove') }}
        </Button>
        <template v-else-if="pronto === false">
            <Button type="button" data-testid="talos-voice-recognition-download" class="talos-pressable voice-action"
                :disabled="inCorso" @click="scarica">
                <Download aria-hidden="true" />
                {{ inCorso ? t('voiceRecognition.downloading') : t('voiceRecognition.download', { size: megabyte }) }}
            </Button>
            <p v-if="progresso?.fase === 'scarico'" data-testid="talos-voice-recognition-progress" role="status">
                {{ t('voiceRecognition.progress', { percent: percento }) }}
            </p>
            <p v-else-if="progresso?.fase === 'verifica'" role="status">{{ t('voiceRecognition.verifying') }}</p>
            <p v-else-if="progresso?.fase === 'fallito'" data-testid="talos-voice-recognition-error" role="alert">
                {{ t('voiceRecognition.failed', { reason: progresso.motivo }) }}
            </p>
            <progress v-if="inCorso" max="100" :aria-label="t('voice.localTitle')"
                :value="progresso?.fase === 'scarico' && progresso.totali > 0 ? percento : undefined" />
        </template>
    </section>
</template>
