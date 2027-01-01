<script setup lang="ts">
/**
 * Il cassetto dell'aggiornamento (owner 22/10/2026: «drawer che si alza dal basso con le novità e scegliere se riavviare»; mockup
 * https://claude.ai/artifact/4dFkSo8Dr61j1YaFikKs58, tavole 1-5 e 7). Sopra il foglio comune `TalosMobileComposerSheet`.
 *
 * Un pulsante primario per stato, e le azioni una SOTTO l'altra (regola dell'owner: mai affiancate):
 * - pronta: novità in en/it, «Riavvia ora» / «Al prossimo avvio»;
 * - con lavoro in corso, prima di riavviare: «N attività stanno lavorando» / «Riavvia lo stesso» (come il desktop);
 * - permesso una volta (tavola 3): Android vuole «Installa app sconosciute» per TALOS; tornati con il permesso, si riparte da qui;
 * - installazione: firma verificata, TALOS si chiude;
 * - aggiornata (tavola 5) e scartata (tavola 7).
 *
 * Owner 02/12/2026 (v3053, variante B del bozzetto `avviso-versione-0152`): dice anche la versione uscita e non ancora scaricata
 * («Scarica e installa»); per rimandare c'è solo «Domani»; «Salta la X» manca per le versioni di sicurezza, e lo si dice.
 */
import { computed, ref, watch } from 'vue'
import { Check, CircleAlert, ExternalLink, LogOut, RotateCcw, ShieldCheck, Smartphone, TriangleAlert } from '@lucide/vue'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import { talosCurrentLocale, useTalosI18n } from '@/i18n'
import {
    talosAggiornamenti,
    talosAggiornamentoVisto,
    talosAlProssimoAvvio,
    talosApriPermessoAggiornamenti,
    talosControllaOra,
    talosRiavviaOra,
    talosRimandaADomani,
    talosSaltaVersione,
    talosVersioneDiSicurezza,
} from '@/services/appUpdates'
import { talosLavoriInCorso } from '@/lib/updates/avvioAggiornamenti'
import { talosFormatBytes } from '@/lib/models/presentation'
import { useTalosMobileToasts } from '@/stores/toasts'

const props = defineProps<{
    /** La chat sta scrivendo una risposta (lo sa `App.vue`); Codice, voce e scaricamenti li conta `talosLavoriInCorso`. */
    chatAlLavoro: boolean
    /** Una carta aspetta la persona (permesso di uno strumento, piano…): anche questa «Riavvia ora» la interromperebbe. */
    cartaAperta?: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const { t } = useTalosI18n()
const toasts = useTalosMobileToasts()

/** Quante attività «Riavvia ora» interromperebbe: turno, carta aperta, voce, Codice al lavoro, trasferimento di un modello. */
const lavori = computed(() => talosLavoriInCorso({ chatAlLavoro: () => props.chatAlLavoro, cartaAperta: () => props.cartaAperta === true }))

type Vista = 'pronta' | 'conferma' | 'permesso'
const vista = ref<Vista>('pronta')
const inCorso = ref(false)
/** La persona ha chiesto di riavviare ma mancava il permesso: tornata con il permesso, si riparte da qui (tavola 3, passo 3). */
const riavvioAtteso = ref(false)

const stato = computed<'aggiornata' | 'fallita' | 'installo' | 'trovata' | 'pronta'>(() => {
    if (talosAggiornamenti.appenaAggiornata) return 'aggiornata'
    if (talosAggiornamenti.fase === 'FALLITA') return 'fallita'
    if (talosAggiornamenti.fase === 'IN_INSTALLAZIONE') return 'installo'
    if (talosAggiornamenti.fase === 'IN_SCARICAMENTO' && talosAggiornamenti.versione !== null) return 'trovata'
    return 'pronta'
})

/** Le note firmate dicono «sicurezza»: niente «Salta» (owner 02/12/2026). */
const sicurezza = computed(() => talosVersioneDiSicurezza(talosAggiornamenti))

/** Nel cassetto della versione nuova bastano tre novità; le altre stanno nella pagina della release (bozzetto, variante B). */
const NOVITA_IN_VISTA = 3

const versione = computed(() => talosAggiornamenti.appenaAggiornata ?? talosAggiornamenti.versione ?? '')

const novita = computed<readonly string[]>(() => {
    const note = talosAggiornamenti.note
    if (!note) return []
    return talosCurrentLocale().startsWith('it') ? note.it : note.en
})

/*
 * D-0147-UPD-a (Pad, 26/10/2026): non ogni `apk-*` è una firma sbagliata. Un'altra app (`TalosControlliApk` PACCHETTO_DIVERSO) o una
 * versione non più nuova (NON_PIU_NUOVA) hanno la loro frase, come in Obtainium (`appIdMismatch`, `cantInstallOlderVersion`).
 */
const apkDiverso = computed(() => talosAggiornamenti.motivo === 'apk-pacchetto_diverso')
const nonPiuNuova = computed(() => talosAggiornamenti.motivo === 'apk-non_piu_nuova')

const firmaSbagliata = computed(() => {
    const motivo = talosAggiornamenti.motivo ?? ''
    if (apkDiverso.value || nonPiuNuova.value) return false
    return motivo === 'firma' || motivo === 'impronta' || motivo.startsWith('manifesto') || motivo.startsWith('apk-')
        || motivo === 'versione-del-tag'
})

const titoloScarto = computed(() => {
    if (apkDiverso.value) return t('updates.failedNotTalos')
    if (nonPiuNuova.value) return t('updates.failedNotNewer')
    if (firmaSbagliata.value) return t('updates.failedSignature')
    return t(scaricamentoFallito.value ? 'updates.failedDownload' : 'updates.failedOther')
})

const corpoScarto = computed(() => {
    const valori = { version: versione.value, installed: talosAggiornamenti.installata }
    if (apkDiverso.value) return t('updates.failedNotTalosBody', valori)
    if (nonPiuNuova.value) return t('updates.failedNotNewerBody', valori)
    if (firmaSbagliata.value) return t('updates.failedSignatureBody', valori)
    return t('updates.failedOtherBody', { reason: ragione.value, installed: talosAggiornamenti.installata })
})

/** D-UPD-1: lo scaricamento abbandonato per sempre (`scaricamento:<motivo del runner o del rinvio>`): il file non è mai arrivato. */
const scaricamentoFallito = computed(() => (talosAggiornamenti.motivo ?? '').startsWith('scaricamento:'))

const ragione = computed(() => {
    // «riprova al prossimo controllo» solo se il controllo giornaliero c'è: lo programma `programmaControllo` con gli automatici
    if (scaricamentoFallito.value) return t(talosAggiornamenti.automatici ? 'updates.reasons.download' : 'updates.reasons.downloadManual')
    switch (talosAggiornamenti.motivo) {
        case 'spazio': return t('updates.reasons.space')
        case 'conferma': return t('updates.reasons.confirm')
        case 'bloccata': return t('updates.reasons.blocked')
        default: return t('updates.reasons.other')
    }
})

const titolo = computed(() => {
    switch (stato.value) {
        case 'aggiornata': return t('updates.updatedTitle')
        // owner 26/10 (b): «scartato» solo per un file arrivato e rifiutato; uno mai arrivato è «non arrivato»
        case 'fallita': return t(scaricamentoFallito.value ? 'updates.failedDownloadTitle' : 'updates.failedTitle')
        case 'installo': return t('updates.installingTitle')
        case 'trovata': return t('updates.foundTitle')
        default: return vista.value === 'permesso' ? t('updates.permissionTitle') : t('updates.readyTitle')
    }
})

const novitaInVista = computed(() => novita.value.slice(0, NOVITA_IN_VISTA))
const altreNovita = computed(() => Math.max(0, novita.value.length - NOVITA_IN_VISTA))

const peso = computed(() => (talosAggiornamenti.dimensione === null ? '' : talosFormatBytes(talosAggiornamenti.dimensione)))

/** Già in arrivo: il pulsante non richiede un secondo scaricamento, la riga dice quanto è arrivato. */
const avanzamento = computed(() => {
    const { scaricati, dimensione } = talosAggiornamenti
    if (stato.value !== 'trovata' || scaricati === null || dimensione === null) return ''
    return t('updates.downloading', { version: versione.value, have: talosFormatBytes(scaricati), total: talosFormatBytes(dimensione) })
})

const avvisoLavori = computed(() => lavori.value === 1 ? t('updates.busyOne') : t('updates.busyMany', { n: lavori.value }))

async function installa(): Promise<void> {
    if (inCorso.value) return
    if (!talosAggiornamenti.permessoConcesso) {
        riavvioAtteso.value = true
        vista.value = 'permesso'
        return
    }
    inCorso.value = true
    try {
        await talosRiavviaOra()
    } finally {
        inCorso.value = false
    }
}

function riavviaOra(): void {
    if (lavori.value > 0 && vista.value !== 'conferma') {
        vista.value = 'conferma'
        return
    }
    void installa()
}

/** «Scarica e installa»: lo chiede la persona, quindi su qualunque rete (`controllaEApplica(dallaPersona)` nel nativo). */
async function scarica(): Promise<void> {
    if (inCorso.value) return
    inCorso.value = true
    try {
        await talosControllaOra()
    } finally {
        inCorso.value = false
    }
}

async function domani(): Promise<void> {
    await talosRimandaADomani()
    toasts.push({ message: t('updates.toastLater'), durationMs: 5000 })
    emit('close')
}

async function salta(): Promise<void> {
    const saltataOra = versione.value
    if (!(await talosSaltaVersione())) return
    toasts.push({ message: t('updates.toastSkip', { version: saltataOra }), durationMs: 6000 })
    emit('close')
}

async function alProssimoAvvio(): Promise<void> {
    await talosAlProssimoAvvio()
    emit('close')
}

async function riprova(): Promise<void> {
    if (inCorso.value) return
    inCorso.value = true
    try {
        await talosControllaOra()
    } finally {
        inCorso.value = false
    }
}

function chiudi(): void {
    if (stato.value === 'aggiornata') void talosAggiornamentoVisto()
    emit('close')
}

// tornata dalle impostazioni di Android con il permesso: l'aggiornamento riparte da qui, senza un altro tocco
watch(() => talosAggiornamenti.permessoConcesso, (concesso) => {
    if (concesso && riavvioAtteso.value && vista.value === 'permesso') {
        riavvioAtteso.value = false
        vista.value = 'pronta'
        void installa()
    }
})

// Il pulsante di riavvio può essere molto più in basso del nuovo avviso.
const avviso = ref<HTMLElement | null>(null)
watch(vista, () => avviso.value?.focus(), { flush: 'post' })

const primario = 'talos-pressable inline-flex min-h-touch w-full items-center justify-center rounded-full bg-[var(--talos-accent)] px-4 text-sm font-semibold text-[var(--talos-accent-contrast)] disabled:opacity-60'
const secondario = 'talos-pressable inline-flex min-h-touch w-full items-center justify-center rounded-full border border-[var(--talos-border)] px-4 text-sm font-semibold text-[var(--talos-text)]'
/** «Salta»: un'azione che si può fare, non quella che si suggerisce. */
const terziario = 'talos-pressable inline-flex min-h-touch w-full items-center justify-center rounded-full px-4 text-sm font-semibold text-[var(--talos-muted)]'
const sottoTesto = '-mt-1 text-center text-xs text-[var(--talos-muted)]'
</script>

<template>
    <TalosMobileComposerSheet :title="titolo" testid="talos-update-sheet" @close="chiudi">
        <div class="offer flex min-w-0 flex-col gap-3.5 pb-1" :data-update-state="stato" :data-update-view="vista">
            <!-- aggiornata (tavola 5) -->
            <template v-if="stato === 'aggiornata'">
                <p role="status" class="flex items-center gap-2 text-base font-semibold text-[var(--talos-text)]">
                    <Check class="size-5 text-[var(--talos-accent)]" aria-hidden="true" />
                    {{ t('updates.updatedTo', { version: versione }) }}
                </p>
                <section v-if="novita.length" :aria-label="t('updates.whatsNew')">
                    <h3 class="text-sm font-semibold text-[var(--talos-text)]">{{ t('updates.whatsNew') }}</h3>
                    <ul class="mt-2 space-y-1.5 text-sm text-[var(--talos-muted)]">
                        <li v-for="voce in novita" :key="voce" data-testid="talos-update-note">{{ voce }}</li>
                    </ul>
                </section>
                <button type="button" data-testid="talos-update-close" :class="primario" @click="chiudi">{{ t('updates.close') }}</button>
            </template>

            <!-- scartata (tavola 7) -->
            <template v-else-if="stato === 'fallita'">
                <p role="status" class="flex items-start gap-2 text-base font-semibold text-[var(--talos-danger)]">
                    <CircleAlert class="mt-0.5 size-5 shrink-0 text-[var(--talos-danger)]" aria-hidden="true" />
                    {{ titoloScarto }}
                </p>
                <p data-testid="talos-update-failed-body" class="text-sm text-[var(--talos-muted)]">{{ corpoScarto }}</p>
                <p v-if="talosAggiornamenti.installata" class="note">
                    <Smartphone class="size-5 shrink-0" aria-hidden="true" />
                    {{ t('updates.installedVersion') }} · {{ talosAggiornamenti.installata }}
                </p>
                <div class="flex flex-col gap-2">
                    <!-- niente di più nuovo: riprovare non serve, resta solo «Chiudi», che allora è l'azione principale -->
                    <button v-if="!nonPiuNuova" type="button" data-testid="talos-update-retry" :class="primario" :disabled="inCorso" @click="riprova">{{ t('updates.retry') }}</button>
                    <button type="button" data-testid="talos-update-close" :class="nonPiuNuova ? primario : secondario" @click="chiudi">{{ t('updates.close') }}</button>
                </div>
            </template>

            <!-- installazione (tavola 4) -->
            <template v-else-if="stato === 'installo'">
                <p class="text-base font-semibold text-[var(--talos-text)]" role="status">{{ t('updates.installing', { version: versione }) }}</p>
                <p class="flex items-center gap-2 text-sm text-[var(--talos-text)]">
                    <ShieldCheck class="size-4 text-[var(--talos-accent)]" aria-hidden="true" />
                    {{ t('updates.signatureVerified') }}
                </p>
                <p class="text-sm text-[var(--talos-muted)]">{{ t('b20Versioni.wait') }}</p>
            </template>

            <!-- permesso una volta (tavola 3) -->
            <template v-else-if="vista === 'permesso'">
                <p class="text-base font-semibold text-[var(--talos-text)]">{{ t('updates.permissionReady', { version: versione }) }}</p>
                <p class="text-sm text-[var(--talos-muted)]">{{ t('b20Versioni.permission') }}</p>
                <p id="talos-update-resume" ref="avviso" tabindex="-1" class="note">
                    <RotateCcw class="size-5 shrink-0" aria-hidden="true" />
                    {{ t('b20Versioni.resume') }}
                </p>
                <ol class="space-y-2 text-sm text-[var(--talos-text)]">
                    <li v-for="(passo, indice) in [t('updates.permissionStep1'), t('b20Versioni.allow'), t('b20Versioni.back')]" :key="indice" class="flex gap-3">
                        <span class="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--talos-accent-soft)] text-xs font-semibold tabular-nums text-[var(--talos-accent)]" aria-hidden="true">{{ indice + 1 }}</span>
                        <span>{{ passo }}</span>
                    </li>
                </ol>
                <p class="text-xs text-[var(--talos-muted)]">{{ t('updates.permissionSafety') }}</p>
                <div class="flex flex-col gap-2">
                    <button type="button" data-testid="talos-update-open-permission" aria-describedby="talos-update-resume" :class="primario" @click="talosApriPermessoAggiornamenti()">
                        <ExternalLink class="mr-2 size-4 shrink-0" aria-hidden="true" />
                        {{ t('updates.openAndroidSettings') }}
                    </button>
                    <button type="button" data-testid="talos-update-not-now" :class="secondario" @click="chiudi">{{ t('updates.notNow') }}</button>
                </div>
            </template>

            <!-- pronta (tavola 1) e trovata (variante B, 02/12/2026), con la conferma se qualcosa lavora -->
            <template v-else>
                <p v-if="vista === 'conferma'" id="talos-update-interruption" ref="avviso" tabindex="-1" data-testid="talos-update-busy" class="caution" role="status">
                    <TriangleAlert class="size-5 shrink-0" aria-hidden="true" />
                    {{ avvisoLavori }}
                </p>
                <div class="flex items-center gap-3">
                    <span aria-hidden="true" class="talos-short-logo rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-background)]">
                        <span class="talos-short-logo-mark"></span>
                    </span>
                    <div class="min-w-0">
                        <p data-testid="talos-update-version" class="text-lg font-semibold tracking-tight text-[var(--talos-text)]">{{ t('updates.readyVersion', { version: versione }) }}</p>
                        <p
                            v-if="talosAggiornamenti.installata"
                            data-testid="talos-update-from-to"
                            class="mt-0.5 font-mono text-xs tabular-nums text-[var(--talos-muted)]"
                        >{{ t('updates.fromTo', { from: talosAggiornamenti.installata, version: versione }) }}</p>
                    </div>
                </div>
                <p class="flex items-center gap-2 text-sm text-[var(--talos-text)]">
                    <ShieldCheck class="size-4 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                    <span data-testid="talos-update-verified">{{ t('updates.signatureOk') }}</span>
                </p>
                <section v-if="novitaInVista.length" :aria-label="t('updates.whatsNew')">
                    <h3 class="text-sm font-semibold text-[var(--talos-text)]">{{ t('updates.whatsNew') }}</h3>
                    <ul class="mt-2 list-disc space-y-1.5 pl-5 text-sm text-[var(--talos-muted)]">
                        <li v-for="voce in novitaInVista" :key="voce" data-testid="talos-update-note">{{ voce }}</li>
                    </ul>
                    <p v-if="altreNovita" data-testid="talos-update-more-notes" class="mt-1.5 text-xs text-[var(--talos-muted)]">{{ t('updates.moreNotes', { n: altreNovita }) }}</p>
                </section>
                <a
                    v-if="talosAggiornamenti.pagina"
                    data-testid="talos-update-all-notes"
                    :href="talosAggiornamenti.pagina"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="talos-pressable inline-flex min-h-touch items-center self-start text-sm font-semibold text-[var(--talos-accent)]"
                >{{ t('updates.allNotes') }}</a>
                <p v-if="vista !== 'conferma' && stato === 'pronta' && talosAggiornamenti.allUscita" data-testid="talos-update-next-launch-set" class="note">
                    <LogOut class="size-5 shrink-0" aria-hidden="true" />
                    {{ t('b20Versioni.exitHint') }}
                </p>
                <p v-if="sicurezza" data-testid="talos-update-security" class="caution">
                    <ShieldCheck class="size-5 shrink-0" aria-hidden="true" />
                    {{ t('updates.securityNote') }}
                </p>
                <div v-if="avanzamento" class="text-sm tabular-nums">
                    <div class="flex items-start justify-between gap-2">
                        <p data-testid="talos-update-progress">{{ avanzamento }}</p>
                        <strong v-if="talosAggiornamenti.dimensione && talosAggiornamenti.dimensione > 0" aria-hidden="true">
                            {{ Math.min(100, Math.round(100 * (talosAggiornamenti.scaricati ?? 0) / talosAggiornamenti.dimensione)) }}%
                        </strong>
                    </div>
                    <progress
                        v-if="talosAggiornamenti.dimensione && talosAggiornamenti.dimensione > 0"
                        class="mt-2 block h-2 w-full accent-[var(--talos-accent)]"
                        :aria-label="t('b20Versioni.download', { version: versione })"
                        :max="talosAggiornamenti.dimensione"
                        :value="talosAggiornamenti.scaricati ?? 0"
                    />
                </div>
                <div class="flex flex-col gap-2">
                    <button
                        v-if="stato === 'trovata'"
                        type="button"
                        data-testid="talos-update-download"
                        :class="primario"
                        :disabled="inCorso || avanzamento !== ''"
                        :aria-busy="inCorso || undefined"
                        @click="scarica"
                    >{{ peso ? t('updates.downloadInstall', { size: peso }) : t('updates.downloadInstallPlain') }}</button>
                    <template v-else>
                        <button type="button" data-testid="talos-update-restart" :aria-describedby="vista === 'conferma' ? 'talos-update-interruption' : undefined" :class="primario" :disabled="inCorso" :aria-busy="inCorso || undefined" @click="riavviaOra">
                            {{ vista === 'conferma' ? t('updates.restartAnyway') : t('updates.restartNow') }}
                        </button>
                        <template v-if="!talosAggiornamenti.allUscita">
                            <button type="button" data-testid="talos-update-next-launch" aria-describedby="talos-update-exit-hint" :class="secondario" @click="alProssimoAvvio">{{ t('b20Versioni.exit') }}</button>
                            <span id="talos-update-exit-hint" :class="sottoTesto">{{ t('b20Versioni.exitHint') }}</span>
                        </template>
                    </template>
                    <button type="button" data-testid="talos-update-later" :class="secondario" aria-describedby="talos-update-later-hint" @click="domani">{{ t('updates.later') }}</button>
                    <span id="talos-update-later-hint" :class="sottoTesto">{{ t('updates.laterHint') }}</span>
                    <template v-if="!sicurezza">
                        <button type="button" data-testid="talos-update-skip" :class="terziario" aria-describedby="talos-update-skip-hint" @click="salta">{{ t('updates.skip', { version: versione }) }}</button>
                        <span id="talos-update-skip-hint" :class="sottoTesto">{{ t('updates.skipHint') }}</span>
                    </template>
                </div>
                <p class="text-xs text-[var(--talos-muted)]">{{ t('updates.restartHint') }}</p>
            </template>
        </div>
    </TalosMobileComposerSheet>
</template>

<style scoped>
.offer {
    overflow-wrap: anywhere;
    color: var(--talos-text);
}
.offer button { padding-block: .625rem; line-height: 1.3; }
.offer li::marker, .note svg { color: var(--talos-accent); }
.note, .caution {
    display: flex;
    gap: .625rem;
    padding: .75rem;
    border-radius: .875rem;
    font-size: var(--text-sm);
    line-height: 1.4;
    font-weight: 500;
    background: var(--talos-accent-soft);
}
.caution {
    color: var(--talos-warning);
    background: var(--talos-warning-soft);
    border: 1px solid var(--talos-warning-border);
}
</style>
