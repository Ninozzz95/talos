<script setup lang="ts">
/**
 * Impostazioni › Aggiornamenti (owner 22/10/2026, tavola 6 del mockup adattata a «semplice a primo sguardo»): a primo sguardo
 * solo la versione, «Controlla ora» e UN interruttore; «Solo con Wi-Fi», «Avvisami quando è pronta», il permesso e le note di
 * rilascio stanno sotto «Avanzate», che si apre a richiesta.
 * Owner 02/12/2026 (v3053): l'interruttore diventa tre scelte, Scarica e avvisa / Solo avvisa / Spento; una versione saltata si vede
 * qui, con «Annulla».
 */
import { computed, onMounted, ref } from 'vue'
import { ArrowUpRight, Bell, BellOff, ChevronDown, CircleAlert, CircleCheck, Clock, Download, LogOut, RefreshCw } from '@lucide/vue'
import { talosCurrentLocale, useTalosI18n } from '@/i18n'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import { useTalosHeightDisclosure } from '@/composables/useTalosHeightDisclosure'
import { talosRelativeTime } from '@/lib/relativeTime'
import { talosFormatBytes } from '@/lib/models/presentation'
import {
    talosAggiornamenti,
    talosAvviaAggiornamenti,
    talosAnnullaSalto,
    talosControllaOra,
    talosImpostaAggiornamenti,
    talosImpostaModoAggiornamenti,
    talosModoAggiornamenti,
    type TalosEsitoControlloOra,
    type TalosModoAggiornamenti,
} from '@/services/appUpdates'
import { talosApriCassettoAggiornamento } from '@/lib/updates/segnaleAggiornamento'

const { t } = useTalosI18n()
const vHeightDisclosure = useTalosHeightDisclosure()

const avanzate = ref(false)
const controllo = ref(false)
// undefined all'apertura, null se il ponte non restituisce un esito.
const esito = ref<TalosEsitoControlloOra | null>()

/** Senza dimensione nota, quella dell'ultima release pubblicata (0.1.43: 193 MB). */
const PESO_TIPICO = 193 * 1000 * 1000

onMounted(() => { void talosAvviaAggiornamenti() })

const labels = computed(() => ({
    justNow: t('chat.justNow'),
    minutesAgo: (count: number) => t('chat.minutesAgo', { count }),
    hoursAgo: (count: number) => t('chat.hoursAgo', { count }),
    daysAgo: (count: number) => t('chat.daysAgo', { count }),
}))

const pronta = computed(() => talosAggiornamenti.fase === 'PRONTA' && talosAggiornamenti.versione !== null)

/** Il controllo ha trovato una versione che non è (ancora) pronta: si sta scaricando, o lo scaricamento è fallito. */
const trovataNonPronta = computed(() =>
    talosAggiornamenti.versione !== null && (talosAggiornamenti.fase === 'IN_SCARICAMENTO' || talosAggiornamenti.fase === 'FALLITA'))

const ultimoControllo = computed(() => {
    const quando = talosAggiornamenti.ultimoControllo
    return quando === null ? '' : talosRelativeTime(new Date(quando).toISOString(), new Date(), labels.value)
})

// Una fase successiva comunicata da Android prevale sull'esito del controllo manuale.
const controlloFallito = computed(() => (talosAggiornamenti.fase === 'NESSUNA' || talosAggiornamenti.fase === 'FALLITA')
    && (esito.value === 'irraggiungibile' || esito.value === 'rifiutata'))
const errore = computed(() => !controllo.value && (controlloFallito.value || talosAggiornamenti.fase === 'FALLITA'))

// La data dell'ultima verifica non prova che la versione corrente sia aggiornata.
const riga = computed(() => {
    const { fase, versione, appenaAggiornata } = talosAggiornamenti
    if (controllo.value) return t('updates.checking')
    if (controlloFallito.value) return t(esito.value === 'irraggiungibile' ? 'b20Versioni.offline' : 'b20Versioni.rejected')
    if (fase === 'IN_INSTALLAZIONE') return t('updates.installingTitle')
    if (appenaAggiornata || fase === 'AGGIORNATA') return t('updates.updatedTitle')
    const when = ultimoControllo.value
    if (pronta.value) return t('b20Versioni.ready', { version: versione ?? '' })
    if (trovataNonPronta.value) return t(when ? 'updates.lastCheckFound' : 'b20Versioni.found', { when, version: versione ?? '' })
    if (fase === 'FALLITA') return t('b20Versioni.failed')
    if (fase === 'IN_SCARICAMENTO') return t('updates.foundTitle')
    // Solo il controllo appena chiesto e rimasto senza risposta è «non disponibile».
    if (esito.value === null) return t('b20Versioni.noResult')
    return when ? t('b20Versioni.checked', { when }) : t('updates.neverChecked')
})
// La data non si ripete sotto, quando è già la riga in vista.
const dataNellaRiga = computed(() => !(esito.value === 'aggiornata' && esitoTesto.value)
    && riga.value === t('b20Versioni.checked', { when: ultimoControllo.value }))

const promemoria = computed(() => {
    const fino = talosAggiornamenti.rimandataFino
    if (!fino || fino <= Date.now()) return ''
    const date = new Date(fino).toLocaleString(talosCurrentLocale(), { dateStyle: 'short', timeStyle: 'short' })
    return t('b20Versioni.defer', { date })
})

/** «Scarico la X: A di B», dal primo byte arrivato alla fine (D-UPD-1: prima non si vedeva niente). */
const avanzamento = computed(() => {
    const { fase, versione, scaricati, dimensione } = talosAggiornamenti
    if (fase !== 'IN_SCARICAMENTO' || versione === null || scaricati === null || dimensione === null) return ''
    return t('updates.downloading', { version: versione, have: talosFormatBytes(scaricati), total: talosFormatBytes(dimensione) })
})

const esitoTesto = computed(() => {
    switch (esito.value) {
        // solo mentre scarica e finché l'avanzamento non c'è: finito, lo dice già la riga «la X è pronta» (visto sul Pad il
        // 22/10, UPD-SET-05); col primo byte lo dice l'avanzamento (UPD-SET-08)
        case 'trovata': return talosAggiornamenti.fase === 'IN_SCARICAMENTO' && !avanzamento.value
            ? t('updates.checkFound', { version: talosAggiornamenti.versione ?? '' }) : ''
        case 'aggiornata': return talosAggiornamenti.fase === 'NESSUNA' ? t('updates.checkUpToDate') : ''
        case 'irraggiungibile': return controlloFallito.value ? t('updates.checkUnreachable') : ''
        case 'rifiutata': return controlloFallito.value ? t('updates.checkRejected') : ''
        default: return ''
    }
})

const peso = computed(() => talosFormatBytes(talosAggiornamenti.dimensione ?? PESO_TIPICO))

async function controllaOra(): Promise<void> {
    if (controllo.value) return
    controllo.value = true
    esito.value = null
    try {
        esito.value = await talosControllaOra()
    } finally {
        controllo.value = false
    }
}

const modo = computed(() => talosModoAggiornamenti(talosAggiornamenti))
const MODI: readonly { modo: TalosModoAggiornamenti; etichetta: string; spiega: string; icona: typeof Download }[] = [
    { modo: 'scarica', etichetta: 'updates.modeDownload', spiega: 'b20Versioni.auto', icona: Download },
    { modo: 'avvisa', etichetta: 'updates.modeNotify', spiega: 'b20Versioni.notify', icona: Bell },
    { modo: 'spento', etichetta: 'updates.modeOff', spiega: 'b20Versioni.manual', icona: BellOff },
]

/** Le frecce spostano la scelta come in un gruppo di radio nativo (un solo punto di tabulazione: quello scelto). */
function suTasto(evento: KeyboardEvent, indice: number): void {
    const passo = evento.key === 'ArrowDown' || evento.key === 'ArrowRight' ? 1 : evento.key === 'ArrowUp' || evento.key === 'ArrowLeft' ? -1 : 0
    if (passo === 0) return
    evento.preventDefault()
    const prossimo = MODI[(indice + passo + MODI.length) % MODI.length]
    void talosImpostaModoAggiornamenti(prossimo.modo)
    const gruppo = (evento.currentTarget as HTMLElement).parentElement
    gruppo?.querySelector<HTMLElement>(`[data-mode="${prossimo.modo}"]`)?.focus()
}

const rigaInterruttore = 'flex min-h-14 cursor-pointer items-start justify-between gap-3 border-t border-[var(--talos-border)] py-3'
</script>

<template>
    <section data-testid="talos-settings-updates" class="updates">
        <div class="columns">
            <section class="summary" aria-labelledby="talos-installed-label">
                <div class="flex items-center gap-3">
                    <span aria-hidden="true" class="talos-short-logo rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-background)]">
                        <span class="talos-short-logo-mark"></span>
                    </span>
                    <div class="min-w-0">
                        <p id="talos-installed-label" class="text-sm text-[var(--talos-muted)]">{{ t('updates.installedVersion') }}</p>
                        <p class="text-xl font-semibold tracking-tight tabular-nums">
                            TALOS <span data-testid="talos-updates-installed">{{ talosAggiornamenti.installata || '—' }}</span>
                        </p>
                    </div>
                </div>
                <div role="status" aria-atomic="true" class="text-sm">
                    <div class="flex items-start gap-2 font-medium" :class="{ 'text-[var(--talos-danger)]': errore }">
                        <CircleAlert v-if="errore" class="size-5 shrink-0" aria-hidden="true" />
                        <CircleCheck v-else-if="pronta || talosAggiornamenti.fase === 'AGGIORNATA' || (esito === 'aggiornata' && esitoTesto)" class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                        <Clock v-else class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                        <div>
                            <p v-if="esito === 'aggiornata' && esitoTesto" data-testid="talos-updates-check-result">{{ esitoTesto }}</p>
                            <template v-else>
                                <p v-if="!controllo && !controlloFallito && talosAggiornamenti.fase === 'FALLITA' && trovataNonPronta">{{ t('b20Versioni.failed') }}</p>
                                <p data-testid="talos-updates-last-check">{{ riga }}</p>
                            </template>
                        </div>
                    </div>
                    <p v-if="ultimoControllo && !controllo && !dataNellaRiga && (controlloFallito || !trovataNonPronta)" class="mt-1 text-xs text-[var(--talos-muted)]">
                        {{ t('b20Versioni.checked', { when: ultimoControllo }) }}
                    </p>
                    <p v-if="esitoTesto && esito !== 'aggiornata'" data-testid="talos-updates-check-result" class="mt-1 text-[var(--talos-muted)]">{{ esitoTesto }}</p>
                </div>
                <!-- Il contatore non è una regione live. Il cambio di fase viene annunciato sopra. -->
                <div v-if="avanzamento" class="text-sm tabular-nums">
                    <div class="flex items-start justify-between gap-2">
                        <p data-testid="talos-updates-progress">{{ avanzamento }}</p>
                        <strong v-if="talosAggiornamenti.dimensione && talosAggiornamenti.dimensione > 0" aria-hidden="true">
                            {{ Math.min(100, Math.round(100 * (talosAggiornamenti.scaricati ?? 0) / talosAggiornamenti.dimensione)) }}%
                        </strong>
                    </div>
                    <progress
                        v-if="talosAggiornamenti.dimensione && talosAggiornamenti.dimensione > 0"
                        class="mt-2 block h-2 w-full accent-[var(--talos-accent)]"
                        :aria-label="t('b20Versioni.download', { version: talosAggiornamenti.versione ?? '' })"
                        :max="talosAggiornamenti.dimensione"
                        :value="talosAggiornamenti.scaricati ?? 0"
                    />
                </div>
                <button
                    v-if="pronta"
                    type="button"
                    data-testid="talos-updates-install"
                    class="talos-pressable primary"
                    aria-haspopup="dialog"
                    @click="talosApriCassettoAggiornamento()"
                >
                    <ArrowUpRight class="size-5 shrink-0" aria-hidden="true" />
                    {{ t('b20Versioni.view') }}
                </button>
                <button
                    v-else
                    type="button"
                    data-testid="talos-updates-check"
                    class="talos-pressable primary disabled:opacity-60"
                    :disabled="controllo"
                    :aria-busy="controllo || undefined"
                    @click="controllaOra"
                >
                    <RefreshCw class="size-4 shrink-0" :class="controllo ? 'animate-spin' : ''" aria-hidden="true" />
                    {{ controllo ? t('updates.checking') : t('updates.checkNow') }}
                </button>
                <p v-if="pronta && talosAggiornamenti.allUscita" class="note">
                    <LogOut class="size-5 shrink-0" aria-hidden="true" />{{ t('b20Versioni.exitHint') }}
                </p>
                <p v-if="promemoria && (pronta || talosAggiornamenti.fase === 'IN_SCARICAMENTO')" class="note">
                    <Clock class="size-5 shrink-0" aria-hidden="true" />{{ promemoria }}
                </p>
            </section>

            <div class="min-w-0 space-y-4">
                <h3 id="talos-updates-mode-title" class="text-base font-semibold">{{ t('b20Versioni.mode') }}</h3>
                <div
                    role="radiogroup"
                    data-testid="talos-updates-mode"
                    aria-labelledby="talos-updates-mode-title"
                    class="mt-2 overflow-hidden rounded-xl border border-[var(--talos-border)] bg-[var(--talos-panel)]/70"
                >
                    <button
                        v-for="(voce, indice) in MODI"
                        :key="voce.modo"
                        type="button"
                        role="radio"
                        :data-mode="voce.modo"
                        :aria-checked="modo === voce.modo"
                        :aria-label="t(voce.etichetta)"
                        :aria-describedby="'talos-mode-' + voce.modo"
                        :tabindex="modo === voce.modo ? 0 : -1"
                        class="talos-pressable choice flex min-h-touch w-full items-center gap-3 p-3 text-left"
                        :class="indice > 0 ? 'border-t border-[var(--talos-border)]' : ''"
                        @click="talosImpostaModoAggiornamenti(voce.modo)"
                        @keydown="suTasto($event, indice)"
                    >
                        <component :is="voce.icona" class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                        <span class="min-w-0 flex-1">
                            <span data-label class="block text-sm font-semibold text-[var(--talos-text)]">{{ t(voce.etichetta) }}</span>
                            <span :id="'talos-mode-' + voce.modo" class="mt-0.5 block text-xs text-[var(--talos-muted)]">{{ t(voce.spiega) }}</span>
                        </span>
                        <span
                            class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2"
                            :class="modo === voce.modo ? 'border-[var(--talos-accent)]' : 'border-[var(--talos-border-strong)]'"
                            aria-hidden="true"
                        >
                            <span v-if="modo === voce.modo" class="size-2.5 rounded-full bg-[var(--talos-accent)]" />
                        </span>
                    </button>
                </div>

                <div
                    v-if="talosAggiornamenti.saltata"
                    data-testid="talos-updates-skipped"
                    class="flex min-h-touch flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--talos-border)] px-3"
                >
                    <span class="min-w-0 text-sm text-[var(--talos-text)]">{{ t('updates.skipped', { version: talosAggiornamenti.saltata }) }}</span>
                    <button
                        type="button"
                        data-testid="talos-updates-unskip"
                        class="talos-pressable inline-flex min-h-touch shrink-0 items-center px-2 text-sm font-semibold text-[var(--talos-accent)]"
                        @click="talosAnnullaSalto()"
                    >{{ t('updates.unskip') }}</button>
                </div>

                <button
                    type="button"
                    data-testid="talos-updates-advanced"
                    class="talos-pressable flex min-h-touch w-full items-center gap-2 rounded-xl border border-[var(--talos-border)] bg-[var(--talos-panel)]/70 px-3 text-left text-sm font-semibold text-[var(--talos-text)]"
                    :class="avanzate ? 'rounded-b-none border-b-0' : ''"
                    :aria-expanded="avanzate"
                    aria-controls="talos-updates-advanced-body"
                    @click="avanzate = !avanzate"
                >
                    {{ t('updates.advanced') }}
                    <ChevronDown
                        class="ml-auto size-4 shrink-0 text-[var(--talos-muted)] transition-transform motion-reduce:transition-none"
                        :class="avanzate ? 'rotate-180' : ''"
                        aria-hidden="true"
                    />
                </button>
                <div
                    id="talos-updates-advanced-body"
                    v-height-disclosure="avanzate"
                    data-testid="talos-updates-advanced-body"
                    :aria-hidden="!avanzate || undefined"
                    class="!mt-0 overflow-hidden rounded-xl rounded-t-none border border-t-0 border-[var(--talos-border)] bg-[var(--talos-panel)]/70 px-3"
                >
                    <div :class="rigaInterruttore" class="border-t-0">
                        <span>
                            <span class="block text-sm font-semibold text-[var(--talos-text)]">{{ t('updates.wifiOnly') }}</span>
                            <span id="talos-updates-wifi-hint" class="mt-1 block text-xs text-[var(--talos-muted)]">{{ modo === 'scarica' ? t('updates.wifiOnlyHint', { size: peso }) : t('b20Versioni.wifi') }}</span>
                        </span>
                        <TalosThemedSwitch
                            class="mt-1"
                            test-id="talos-updates-wifi"
                            aria-describedby="talos-updates-wifi-hint"
                            :aria-label="t('updates.wifiOnly')"
                            :model-value="talosAggiornamenti.soloWifi"
                            :disabled="modo !== 'scarica'"
                            @update:model-value="talosImpostaAggiornamenti({ soloWifi: $event })"
                        />
                    </div>
                    <div :class="rigaInterruttore">
                        <span>
                            <span class="block text-sm font-semibold text-[var(--talos-text)]">{{ t('updates.notify') }}</span>
                            <span id="talos-updates-notify-hint" class="mt-1 block text-xs text-[var(--talos-muted)]">{{ t('updates.notifyHint') }}</span>
                        </span>
                        <TalosThemedSwitch
                            class="mt-1"
                            test-id="talos-updates-notify"
                            aria-describedby="talos-updates-notify-hint"
                            :aria-label="t('updates.notify')"
                            :model-value="talosAggiornamenti.avvisami"
                            @update:model-value="talosImpostaAggiornamenti({ avvisami: $event })"
                        />
                    </div>
                    <div class="border-t border-[var(--talos-border)] py-3">
                        <span class="block text-sm font-semibold text-[var(--talos-text)]">{{ t('updates.permission') }}</span>
                        <span data-testid="talos-updates-permission" class="mt-1 block text-xs text-[var(--talos-muted)]">
                            {{ talosAggiornamenti.permessoConcesso ? t('updates.permissionGranted') : t('updates.permissionMissing') }}
                        </span>
                    </div>
                    <a
                        v-if="talosAggiornamenti.pagina"
                        data-testid="talos-updates-release-notes"
                        :href="talosAggiornamenti.pagina"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="talos-pressable flex min-h-touch items-center border-t border-[var(--talos-border)] text-sm font-semibold text-[var(--talos-accent)]"
                    >{{ t('updates.releaseNotes') }}</a>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.updates { container: versions / inline-size; color: var(--talos-text); overflow-wrap: anywhere; }
.columns, .summary { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; align-items: start; }
.summary {
    gap: .75rem;
    padding: 1rem;
    border-radius: 1.125rem;
    border: 1px solid var(--talos-border);
    background: linear-gradient(150deg, var(--talos-accent-soft), transparent 70%), var(--talos-panel);
}
.primary, .note { display: flex; gap: .625rem; padding: .75rem; font-size: var(--text-sm); font-weight: 600; }
.primary {
    min-height: var(--spacing-touch, 3rem);
    justify-content: center;
    align-items: center;
    border-radius: 999px;
    background: var(--talos-accent);
    color: var(--talos-accent-contrast);
}
.note { border-radius: .875rem; font-weight: 500; }
.note svg { color: var(--talos-accent); }
.choice[aria-checked=true], .note { background: var(--talos-accent-soft); }
.choice:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: -3px; }
@container versions (min-width: 630px) {
    .columns { grid-template-columns: minmax(0, .94fr) minmax(0, 1.18fr); gap: 1.375rem; }
    .summary { padding: 1.25rem; gap: 1rem; }
}
@container versions (max-width: 330px) {
    .summary { padding: .8rem; }
    .choice { gap: .625rem; }
}
</style>
