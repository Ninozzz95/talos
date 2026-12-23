<script setup lang="ts">
/**
 * «Segnala un problema» (riga 86, lotto L7): il foglio del telefono sopra lo STESSO nucleo del PC (`lib/report`).
 *
 * Forma dell owner del 17/12, come sul PC: tipo, titolo, descrizione, diagnostica; l avviso «sarà pubblica» sopra la
 * descrizione; l anteprima intera, che è il corpo dell indirizzo byte per byte; niente estratto della chat. TALOS non invia:
 * «Apri su GitHub» porta la persona nel suo browser, «Salva come file» passa il .md al foglio di condivisione di Android.
 * Pezzi già esistenti: il foglio `TalosMobileComposerSheet`, `TalosThemedSelect`, `TalosThemedCheckbox`, `Button`.
 */
import { computed, onMounted, ref } from 'vue'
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

const campo = 'mt-1 w-full rounded-xl border border-[var(--talos-border)] bg-[var(--talos-panel)] p-3 text-sm leading-5 text-[var(--talos-text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]'
const etichetta = 'text-xs font-semibold uppercase tracking-wide text-[var(--talos-muted)]'
</script>

<template>
    <TalosMobileComposerSheet :title="t('settingsCenter.report.sheetTitle')" testid="talos-report-sheet" alto @close="emit('close')">
        <div class="flex flex-col gap-3">
            <div>
                <p :class="etichetta">{{ t('settingsCenter.report.kind') }}</p>
                <TalosThemedSelect v-model="tipo" :items="voci" :aria-label="t('settingsCenter.report.kind')" data-testid="talos-report-kind" class="mt-1" />
            </div>
            <div>
                <label :class="etichetta" for="talos-report-title">{{ t('settingsCenter.report.title') }}</label>
                <input id="talos-report-title" v-model="titolo" data-testid="talos-report-title" type="text" maxlength="120" :class="campo" />
            </div>
            <p data-testid="talos-report-public-warning" class="rounded-md border border-[var(--talos-warning-border)] bg-[var(--talos-warning-soft)] p-3 text-xs leading-5 text-[var(--talos-text)]">
                {{ t('settingsCenter.report.publicWarning') }}
            </p>
            <div>
                <label :class="etichetta" for="talos-report-description">{{ t('settingsCenter.report.description') }}</label>
                <textarea id="talos-report-description" v-model="descrizione" data-testid="talos-report-description" rows="5" :class="campo" />
            </div>
            <label class="flex items-start gap-3">
                <TalosThemedCheckbox v-model="conDiagnostica" data-testid="talos-report-diagnostics" class="mt-0.5" />
                <span class="flex min-w-0 flex-col">
                    <span class="text-sm text-[var(--talos-text)]">{{ t('settingsCenter.report.diagnostics') }}</span>
                    <span class="text-2xs leading-4 text-[var(--talos-muted)]">{{ t('settingsCenter.report.diagnosticsHint') }}</span>
                </span>
            </label>

            <div role="alert" aria-atomic="true">
                <p v-if="bloccata" data-testid="talos-report-blocked" class="text-xs leading-5 text-[var(--talos-danger,#dc5b5b)]">
                    {{ t('settingsCenter.report.blocked', { field: campoBloccato }) }}
                </p>
                <p v-else-if="esito.stato === 'troppo-lunga'" data-testid="talos-report-too-long" class="text-xs leading-5 text-[var(--talos-muted)]">
                    {{ t('settingsCenter.report.tooLong') }}
                </p>
                <p v-if="controlloSegreti === 'fallito'" data-testid="talos-report-check-failed" class="text-xs leading-5 text-[var(--talos-danger,#dc5b5b)]">
                    {{ t('settingsCenter.report.checkFailed') }}
                </p>
                <p v-if="nonAperta" data-testid="talos-report-open-failed" class="text-xs leading-5 text-[var(--talos-danger,#dc5b5b)]">
                    {{ t('settingsCenter.report.openFailed') }}
                </p>
            </div>

            <div v-if="!bloccata && esito.anteprima !== null">
                <p :class="etichetta">{{ t('settingsCenter.report.preview') }}</p>
                <pre data-testid="talos-report-preview" class="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[var(--talos-border)] bg-[var(--talos-panel)] p-3 font-mono text-xs leading-5 text-[var(--talos-text)]">{{ esito.anteprima }}</pre>
            </div>
            <p class="text-2xs leading-4 text-[var(--talos-muted)]">{{ t('settingsCenter.report.nothingSent') }}</p>
        </div>
        <template #piede><div class="border-t border-[var(--talos-border)] px-4 pb-3 pt-2">
            <p v-if="senzaTitolo" class="mb-2 text-2xs text-[var(--talos-muted)]">{{ t('settingsCenter.report.needTitle') }}</p>
            <div class="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" data-testid="talos-report-save" :disabled="fermaPerSegreti || lavorando || !esito.file" @click="salva">
                    {{ t('settingsCenter.report.saveAsFile') }}
                </Button>
                <Button type="button" size="sm" data-testid="talos-report-open" :disabled="!puoAprire" @click="apri">
                    {{ t('settingsCenter.report.openOnGitHub') }}
                </Button>
            </div>
        </div></template>
    </TalosMobileComposerSheet>
</template>
