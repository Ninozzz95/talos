<script setup lang="ts">
/**
 * «Segnala un problema» (riga 86, lotto L7): il foglio del telefono sopra lo STESSO nucleo del PC (`lib/report`).
 *
 * Forma dell owner del 17/12, come sul PC: tipo, titolo, descrizione, diagnostica; l avviso «sarà pubblica» sopra la
 * descrizione; l anteprima intera, che è il corpo dell indirizzo byte per byte; niente estratto della chat. TALOS non invia:
 * «Apri su GitHub» porta la persona nel suo browser, «Salva come file» passa il .md al foglio di condivisione di Android.
 * Pezzi già esistenti: il foglio `TalosMobileComposerSheet`, `TalosThemedSelect`, `TalosThemedCheckbox`, `Button`.
 */
import { computed, nextTick, onMounted, ref } from 'vue'
import { ExternalLink, FileDown, FileText, Globe } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import TalosThemedSelect from '@/components/talos/ui/TalosThemedSelect.vue'
import TalosThemedCheckbox from '@/components/talos/ui/TalosThemedCheckbox.vue'
import { Button } from '@/components/ui/button'
import {
    TALOS_TIPI_SEGNALAZIONE,
    talosApriSegnalazioneSuGitHub,
    talosDiagnosticaTelefono,
    talosPreparaSegnalazione,
    talosSalvaSegnalazioneComeFile,
    talosSegretiNotiDelTelefono,
    type TalosTipoSegnalazione,
} from '@/lib/report/segnalazioneTelefono'

const emit = defineEmits<{ close: [] }>()
const { t } = useTalosI18n()

const tipo = ref<TalosTipoSegnalazione>('bug')
const titolo = ref('')
const descrizione = ref('')
const conDiagnostica = ref(true)
const versioneApp = ref<string | null>(null)
const segretiNoti = ref<string[]>([])
/** Il confronto con le chiavi salvate: in lettura, pronto, o fallito (e allora niente esce). */
const controlloSegreti = ref<'in-lettura' | 'pronto' | 'fallito'>('in-lettura')
const lavorando = ref(false)
const nonAperta = ref(false)

const CHIAVE_DEL_TIPO: Record<TalosTipoSegnalazione, string> = { bug: 'bug', wrong_answer: 'wrongAnswer', idea: 'idea' }
const voci = computed(() => TALOS_TIPI_SEGNALAZIONE.map((v) => ({ value: v, label: t(`settingsCenter.report.kinds.${CHIAVE_DEL_TIPO[v]}`) })))

onMounted(async () => {
    // La versione installata la tiene già il servizio degli aggiornamenti; se è vuota, la si chiede ad Android.
    try {
        const { talosAggiornamenti } = await import('@/services/appUpdates')
        versioneApp.value = talosAggiornamenti.installata || null
    } catch { /* resta senza */ }
    if (!versioneApp.value) {
        try { versioneApp.value = (await (await import('@capacitor/app')).App.getInfo()).version } catch { /* sul web non c è */ }
    }
    // Le chiavi salvate servono SOLO al confronto: non si mostrano, non si registrano e non escono dal telefono.
    // Chiuso sul guasto: finché la lista non c è, e se la lettura fallisce, le due azioni restano ferme.
    try {
        const { getProviderKey, listProviderKeyIds } = await import('@/services/secureKeyStore')
        segretiNoti.value = await talosSegretiNotiDelTelefono((voce) => getProviderKey(voce), undefined, () => listProviderKeyIds())
        controlloSegreti.value = 'pronto'
    } catch { segretiNoti.value = []; controlloSegreti.value = 'fallito' }
})

const esito = computed(() => talosPreparaSegnalazione({
    tipo: tipo.value,
    titolo: titolo.value,
    descrizione: descrizione.value,
    diagnostica: conDiagnostica.value
        ? talosDiagnosticaTelefono({ versioneApp: versioneApp.value, userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent })
        : null,
    segretiNoti: segretiNoti.value,
}))
const bloccata = computed(() => esito.value.stato === 'bloccata')
/** Le due azioni si accendono solo a confronto fatto e non bloccato. */
const fermaPerSegreti = computed(() => bloccata.value || controlloSegreti.value !== 'pronto')
const campoBloccato = computed(() => esito.value.bloccoIn
    .map((c) => t(c === 'titolo' ? 'settingsCenter.report.fieldTitle' : 'settingsCenter.report.fieldDescription'))
    .join(', '))
const senzaTitolo = computed(() => titolo.value.trim() === '')
const puoAprire = computed(() => !senzaTitolo.value && !fermaPerSegreti.value && !lavorando.value
    && (esito.value.url !== null || esito.value.urlVuoto !== null))

async function salva(): Promise<void> {
    const file = esito.value.file
    if (!file || fermaPerSegreti.value) return
    lavorando.value = true
    try { await talosSalvaSegnalazioneComeFile(file) } catch { /* un annullamento del foglio non è un errore */ } finally { lavorando.value = false }
}

async function apri(): Promise<void> {
    if (!puoAprire.value) return
    nonAperta.value = false
    const { url, urlVuoto, stato } = esito.value
    // Troppo lunga: prima il file intero, poi la pagina col solo titolo. Niente si accorcia in silenzio.
    if (stato === 'troppo-lunga') await salva()
    const indirizzo = url ?? urlVuoto
    if (!indirizzo) return
    lavorando.value = true
    try { nonAperta.value = !(await talosApriSegnalazioneSuGitHub(indirizzo)) } finally { lavorando.value = false }
}

/** Chromium perde il focus quando il pulsante diventa disabilitato durante la consegna. */
async function mantieniFocus(event: Event, azione: () => Promise<void>): Promise<void> {
    const pulsante = event.currentTarget
    try {
        await azione()
    } finally {
        await nextTick()
        if (pulsante instanceof HTMLButtonElement && pulsante.isConnected && document.activeElement === document.body) {
            pulsante.focus({ preventScroll: true })
        }
    }
}
</script>

<template>
    <TalosMobileComposerSheet :title="t('settingsCenter.report.sheetTitle')" testid="talos-report-sheet" alto @close="emit('close')">
        <div class="report-form">
            <div class="report-field">
                <p>{{ t('settingsCenter.report.kind') }}</p>
                <TalosThemedSelect v-model="tipo" :items="voci" :aria-label="t('settingsCenter.report.kind')" data-testid="talos-report-kind" />
            </div>
            <div class="report-field">
                <div class="flex flex-wrap items-baseline justify-between gap-2">
                    <label for="talos-report-title">{{ t('settingsCenter.report.title') }}</label>
                    <span id="talos-report-counter" class="report-note tabular-nums">{{ titolo.length }} / 120</span>
                </div>
                <input
                    id="talos-report-title" v-model="titolo" data-testid="talos-report-title"
                    type="text" maxlength="120" autocomplete="off" spellcheck="false"
                    aria-describedby="talos-report-counter"
                />
            </div>
            <p id="talos-report-public" data-testid="talos-report-public-warning" class="report-notice flex items-start gap-3">
                <Globe class="mt-0.5 size-5 shrink-0 text-[var(--talos-link)]" aria-hidden="true" />
                <span>{{ t('settingsCenter.report.publicWarning') }}</span>
            </p>
            <div class="report-field">
                <label for="talos-report-description">{{ t('settingsCenter.report.description') }}</label>
                <textarea
                    id="talos-report-description" v-model="descrizione" data-testid="talos-report-description"
                    rows="3" autocomplete="off" spellcheck="false" aria-describedby="talos-report-public"
                />
            </div>
            <label class="flex min-h-touch cursor-pointer items-start gap-3">
                <TalosThemedCheckbox v-model="conDiagnostica" data-testid="talos-report-diagnostics" class="mt-0.5" />
                <span class="flex min-w-0 flex-col gap-1">
                    <span class="font-semibold">{{ t('settingsCenter.report.diagnostics') }}</span>
                    <span class="report-note">{{ t('settingsCenter.report.diagnosticsHint') }}</span>
                </span>
            </label>

            <div role="alert" aria-atomic="true" class="report-alert">
                <p v-if="bloccata" data-testid="talos-report-blocked">
                    {{ t('settingsCenter.report.blocked', { field: campoBloccato }) }}
                </p>
                <p v-if="controlloSegreti === 'fallito'" data-testid="talos-report-check-failed">
                    {{ t('settingsCenter.report.checkFailed') }}
                </p>
                <p v-if="nonAperta" data-testid="talos-report-open-failed">
                    {{ t('settingsCenter.report.openFailed') }}
                </p>
            </div>
            <div role="status" aria-atomic="true" class="report-status">
                <p v-if="esito.avvisi.includes('percorso')" data-testid="talos-report-path-warning" class="report-notice">
                    {{ t('settingsCenter.report.pathWarning') }}
                </p>
                <p v-if="controlloSegreti === 'in-lettura'" class="report-note">{{ t('settingsCenter.report.checking') }}</p>
                <div v-if="esito.stato === 'troppo-lunga'" id="talos-report-fallback" data-testid="talos-report-too-long" class="report-notice">
                    <h3 class="mb-2 flex items-center gap-2 font-semibold">
                        <FileText class="size-5 shrink-0 text-[var(--talos-link)]" aria-hidden="true" />
                        {{ t('settingsCenter.report.tooLongTitle') }}
                    </h3>
                    <p>{{ t('settingsCenter.report.tooLong') }}</p>
                </div>
                <template v-else-if="esito.stato === 'pronta'">
                    <p v-if="esito.avvisi.includes('tagliata')" data-testid="talos-report-shortened" class="report-notice">
                        {{ t('settingsCenter.report.shortened') }}
                    </p>
                    <p v-if="esito.avvisi.includes('diagnostica-fuori')" class="report-notice">
                        {{ t('settingsCenter.report.withoutDiagnostics') }}
                    </p>
                </template>
            </div>

            <!-- Do not duplicate unverified draft content before the key check has completed. -->
            <div v-if="!fermaPerSegreti && esito.anteprima !== null" class="report-field">
                <h3 id="talos-report-preview-label" class="text-base">
                    {{ t(esito.stato === 'troppo-lunga' ? 'settingsCenter.report.filePreview' : 'settingsCenter.report.preview') }}
                </h3>
                <pre data-testid="talos-report-preview" tabindex="0" role="region" aria-labelledby="talos-report-preview-label">{{ esito.anteprima }}</pre>
            </div>
            <p class="report-note">{{ t('settingsCenter.report.nothingSent') }}</p>
        </div>
        <template #piede>
            <div class="report-foot">
                <p v-if="senzaTitolo" class="report-note mb-2">{{ t('settingsCenter.report.needTitle') }}</p>
                <div class="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" data-testid="talos-report-save" :disabled="fermaPerSegreti || lavorando || !esito.file" @click="mantieniFocus($event, salva)">
                        <FileDown aria-hidden="true" />
                        {{ t('settingsCenter.report.saveAsFile') }}
                    </Button>
                    <Button
                        type="button" data-testid="talos-report-open" :disabled="!puoAprire"
                        :aria-describedby="esito.stato === 'troppo-lunga' ? 'talos-report-fallback' : undefined"
                        @click="mantieniFocus($event, apri)"
                    >
                        <ExternalLink aria-hidden="true" />
                        {{ t('settingsCenter.report.openOnGitHub') }}
                    </Button>
                </div>
            </div>
        </template>
    </TalosMobileComposerSheet>
</template>

<style scoped>
.report-form, .report-field {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 15px;
    flex: none;
    overflow-wrap: anywhere;
    font-size: var(--text-sm);
    line-height: 1.45;
}
.report-form { padding-top: 6px; }
.report-field { gap: 8px; font-weight: 600; }
.report-note, .report-alert {
    font-size: var(--text-xsm);
    font-weight: 400;
    line-height: 1.47;
    color: var(--talos-muted);
}
.report-alert { color: var(--talos-danger); }
.report-alert:empty, .report-status:empty { display: none; }
.report-alert p + p, .report-status > * + * { margin-top: 8px; }
.report-notice { padding: 12px; border-radius: 13px; background: var(--talos-accent-soft); }
.report-field :is(input, textarea, pre) {
    display: block;
    width: 100%;
    min-width: 0;
    min-height: 48px;
    margin: 0;
    border-radius: 13px;
    border: 1px solid var(--talos-border);
    background: var(--talos-panel);
    padding: 11px 12px;
    font-size: var(--text-md);
    line-height: 1.4;
    font-weight: 400;
}
.report-field :is(input, textarea, pre):focus-visible {
    outline: 2px solid var(--talos-ring);
    outline-offset: 1px;
}
.report-field :deep([role="combobox"] > .line-clamp-2) { display: block; overflow: visible; }
.report-field textarea { resize: vertical; max-height: 230px; }
.report-field pre {
    max-height: min(200px, 28dvh);
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: var(--text-xsm);
    line-height: 1.46;
}
.report-foot {
    border-top: 1px solid var(--talos-border);
    padding: 10px 16px 0;
    overflow-wrap: anywhere;
}
.report-foot button {
    flex: 1 1 152px;
    min-width: 0;
    min-height: 48px;
    height: auto;
    white-space: normal;
    border-radius: 13px;
    padding-block: 8px;
    line-height: 1.3;
}
</style>
