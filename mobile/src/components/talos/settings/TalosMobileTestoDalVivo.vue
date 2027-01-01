<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Captions, Download, Trash2 } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import { useTalosI18n } from '@/i18n'
import { TALOS_MODELLO_NEMOTRON } from '@/lib/voice/modelloNemotron'
import type { TalosDalVivoProgress } from '@/services/dettaturaDalVivo'

/**
 * 029 (owner 18/12/2026 10:40) — «Live text» in the voice settings, under the on-device recognition. OFF by default: the
 * default model (Parakeet) writes the text when you stop. Turning it on downloads a second model ONLY then, checked file by
 * file; any failure says why and the switch goes back off. Turning it off keeps the model; removing it asks first.
 * ⛔ Giudice 19/12/2026 11:20 (ROSSO): the download asked nothing. Now, with the model missing, the switch asks first with the
 * size (Android, «UX guidelines for on demand delivery»: consent before a large download, size shown), in the same grammar as
 * the removal card; without a yes nothing is downloaded and the switch stays off. With the model already here it asks nothing.
 *
 * ⛔ Says only true things: «on» only when the service confirms the verified model, the progress of the real transfer, and
 * the cost in plain words. Actions stacked, never side by side (same grammar as the on-device recognition above).
 *
 * The service comes as a prop only for tests; by default it is loaded on demand (nothing in the startup bundle).
 */
interface Servizio {
    acceso(): boolean
    pronto(): Promise<boolean>
    accendi(onProgress: (p: TalosDalVivoProgress) => void): Promise<{ ok: true } | { ok: false, motivo: string }>
    spegni(): void
    rimuovi(): Promise<number>
}
const props = withDefaults(defineProps<{ servizio?: Servizio }>(), { servizio: undefined })
const { t, locale } = useTalosI18n()

async function servizio(): Promise<Servizio> {
    if (props.servizio) return props.servizio
    const m = await import('@/services/dettaturaDalVivo')
    return {
        acceso: m.talosTestoDalVivoAcceso,
        pronto: () => m.talosModelloDalVivoPronto(),
        accendi: (onProgress) => m.talosAccendiTestoDalVivo(onProgress),
        spegni: m.talosSpegniTestoDalVivo,
        rimuovi: () => m.talosRimuoviModelloDalVivo(),
    }
}

const acceso = ref(false)
const pronto = ref(false)
const progresso = ref<TalosDalVivoProgress | null>(null)
const chiedeConferma = ref(false)
const chiedeScarico = ref(false)
const inCorso = computed(() => ['avvio', 'scarico', 'estrazione', 'verifica'].includes(progresso.value?.fase ?? ''))
const percento = computed(() => {
    const p = progresso.value
    return p?.fase === 'scarico' && p.totali > 0 ? Math.min(100, Math.floor(100 * p.fatti / p.totali)) : 0
})
const mb = (byte: number) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }).format(Math.round(byte / 1e6))
const scarico = computed(() => mb(TALOS_MODELLO_NEMOTRON.archivio.byte))
const spazio = computed(() => mb(TALOS_MODELLO_NEMOTRON.byteTotali))
const errore = computed(() => {
    const p = progresso.value
    if (p?.fase !== 'fallito') return null
    // the native side checks the free space BEFORE downloading (`SPAZIO_NECESSARIO` in TalosAsrDalVivo.kt: archive + files
    // + 200 MiB, the same sum here): the user reads the size, never the code
    if (p.motivo === 'TALOS_ASR_DAL_VIVO_SPAZIO') return t('liveText.noSpace', { disk: mb(TALOS_MODELLO_NEMOTRON.archivio.byte + TALOS_MODELLO_NEMOTRON.byteTotali + 200 * 1024 * 1024) })
    return p.motivo === 'TALOS_ASR_DAL_VIVO_IMPRONTA' || p.motivo === 'not-verified'
        ? t('liveText.failedCheck')
        : t('liveText.failed', { reason: p.motivo })
})

async function rileggi(): Promise<void> {
    const s = await servizio()
    try { pronto.value = await s.pronto() } catch { pronto.value = false }
    // The switch is on only with the model verified: a switch left on over a missing model reads as off.
    acceso.value = pronto.value && s.acceso()
}
onMounted(rileggi)

async function cambia(valore: boolean): Promise<void> {
    if (inCorso.value) return
    const s = await servizio()
    if (!valore) {
        s.spegni()
        acceso.value = false
        return
    }
    // the download is asked first, read fresh from the phone (a model removed or added elsewhere counts)
    let gia = false
    try { gia = await s.pronto() } catch { gia = false }
    if (!gia) {
        chiedeScarico.value = true
        return
    }
    await scarica(s)
}

async function scarica(s: Servizio): Promise<void> {
    progresso.value = { fase: 'avvio' }
    try {
        const esito = await s.accendi((p) => { progresso.value = p })
        progresso.value = esito.ok ? null : { fase: 'fallito', motivo: esito.motivo }
    } catch (guasto) {
        progresso.value = { fase: 'fallito', motivo: guasto instanceof Error ? guasto.message : 'unavailable' }
    }
    await rileggi()
}

async function scaricaSi(): Promise<void> {
    chiedeScarico.value = false
    if (inCorso.value) return
    await scarica(await servizio())
}

async function rimuovi(): Promise<void> {
    chiedeConferma.value = false
    try { await (await servizio()).rimuovi() } catch { /* the state read again tells the truth */ }
    progresso.value = null
    await rileggi()
}

const removeButton = ref<InstanceType<typeof Button> | null>(null)
const keepButton = ref<InstanceType<typeof Button> | null>(null)
watch(chiedeConferma, (open) => {
    const target = open ? keepButton.value : removeButton.value
    target?.$el.focus()
}, { flush: 'post' })

const heading = ref<HTMLElement | null>(null)
const declineButton = ref<InstanceType<typeof Button> | null>(null)
watch(chiedeScarico, (open) => {
    if (open) declineButton.value?.$el.focus()
    else heading.value?.querySelector<HTMLElement>('[role="switch"]')?.focus()
}, { flush: 'post' })
</script>

<template>
    <section data-testid="talos-live-text" class="voice-box">
        <header ref="heading">
            <Captions aria-hidden="true" /><h2>{{ t('liveText.title') }}</h2>
            <TalosThemedSwitch test-id="talos-live-text-switch"
                :aria-label="t('liveText.title')" :model-value="acceso" :disabled="inCorso" @update:model-value="cambia" />
        </header>
        <p>{{ t('voice.liveBody') }}</p>
        <p class="voice-size">{{ t('voice.liveCost', { size: scarico, disk: spazio }) }}</p>

        <p v-if="progresso?.fase === 'scarico'" data-testid="talos-live-text-progress" role="status">
            {{ t('liveText.progress', { percent: percento }) }}
        </p>
        <p v-else-if="progresso?.fase === 'estrazione'" data-testid="talos-live-text-progress" role="status">{{ t('liveText.extracting') }}</p>
        <p v-else-if="progresso?.fase === 'verifica'" data-testid="talos-live-text-progress" role="status">{{ t('liveText.verifying') }}</p>
        <p v-else-if="errore" data-testid="talos-live-text-error" role="alert">{{ errore }}</p>
        <p v-else-if="pronto && !inCorso" data-testid="talos-live-text-status" class="voice-status" role="status">
            {{ t(acceso ? 'voice.liveOn' : 'voice.installedOff') }}
        </p>
        <progress v-if="inCorso" max="100" :aria-label="t('liveText.title')"
            :value="progresso?.fase === 'scarico' && progresso.totali > 0 ? percento : undefined" />

        <div v-if="!pronto && chiedeScarico" data-testid="talos-live-text-download-confirm"
            class="voice-confirm" @keydown.esc.stop="chiedeScarico = false">
            <p>{{ t('liveText.downloadBody', { size: scarico, disk: spazio }) }}</p>
            <Button type="button" data-testid="talos-live-text-download-yes" @click="scaricaSi">
                <Download aria-hidden="true" />{{ t('liveText.downloadYes', { size: scarico }) }}
            </Button>
            <Button ref="declineButton" type="button" data-testid="talos-live-text-download-no" variant="outline" @click="chiedeScarico = false">
                {{ t('liveText.downloadNo') }}
            </Button>
        </div>
        <div v-if="pronto && chiedeConferma" data-testid="talos-live-text-confirm"
            class="voice-confirm" @keydown.esc.stop="chiedeConferma = false">
            <p>{{ t('liveText.removeBody', { size: spazio }) }}</p>
            <Button type="button" data-testid="talos-live-text-remove-yes" variant="destructive" @click="rimuovi">
                {{ t('liveText.removeYes') }}
            </Button>
            <Button ref="keepButton" type="button" data-testid="talos-live-text-remove-no" variant="outline" @click="chiedeConferma = false">
                {{ t('liveText.removeNo') }}
            </Button>
        </div>
        <Button v-else-if="pronto" ref="removeButton" type="button" data-testid="talos-live-text-remove" variant="ghost"
            class="talos-pressable voice-action voice-remove" @click="chiedeConferma = true">
            <Trash2 aria-hidden="true" />{{ t('liveText.remove') }}
        </Button>
    </section>
</template>
