<script setup lang="ts">
/**
 * Backup e ripristino — la superficie.
 *
 * ## Le due regole che governano ogni riga di questa schermata
 *
 * 1. **Prima si dice, poi si scrive.** L'import non parte: apre il file, mostra
 *    cosa contiene e quante righe **sovrascriverà**, e aspetta. È il piano (D15)
 *    applicato al backup.
 *
 *    ⛔ Correzione a me stesso: avevo scritto «nessun export in circolazione lo
 *    fa», ed è falso. Agora ha `previewImport(uri)` — verificato nel loro
 *    sorgente il 2026-08-07. Quello che resta nostro è più stretto, e va detto
 *    così: il piano **riga per riga con il conteggio delle sovrascritture**, e
 *    la verifica delle impronte e del troncamento.
 * 2. **Si dice cosa c'è dentro prima di chiedere la passphrase.** Il manifesto
 *    viaggia in chiaro apposta: chiedere la password e poi rispondere «guarda,
 *    è di un'altra versione» è un giro sprecato.
 */
import TalosThemedCheckbox from '@/components/talos/ui/TalosThemedCheckbox.vue'
import { computed, ref, useId } from 'vue'
import { useTalosI18n } from '@/i18n'
import { talosTranslatableErrorMessage } from '@/i18n/uiErrors'
import { Button } from '@/components/ui/button'
import { AlertTriangle, Check, ChevronRight, ClipboardList, Download, FileCheck2, FolderOpen, Upload } from '@lucide/vue'
import type { TalosBackupRestorePlan, TalosBackupSection, TalosBackupStrategy } from '@/lib/backup/bundle'

const { t, tTesto } = useTalosI18n()
const hintId = useId()
// Keep feedback next to the command that started it, including on a two-column tablet.
const action = ref<'export' | 'pick' | 'plan' | 'restore'>('export')
const pickCancelled = ref(false)

function restoreMessage(cause: unknown): string {
    if (cause && typeof cause === 'object' && 'code' in cause) {
        switch (cause.code) {
            case 'TALOS_BACKUP_FILE_INVALID': return t('b20Dati.invalid')
            case 'TALOS_BACKUP_FILE_UNREADABLE': return t('b20Dati.unreadable')
            case 'TALOS_BACKUP_OPEN_FAILED': return t('b20Dati.wrongPass')
            case 'TALOS_BACKUP_FILE_CORRUPT':
            case 'TALOS_BACKUP_MANIFEST_INVALID':
            case 'TALOS_BACKUP_SECTION_MISSING':
            case 'TALOS_BACKUP_SECTION_CORRUPT':
            case 'TALOS_BACKUP_SECTION_TRUNCATED': return t('b20Dati.corrupt')
            case 'TALOS_BACKUP_ALGORITHM_UNKNOWN': return t('b20Dati.newerFormat')
            case 'TALOS_BACKUP_KDF_PARAMS_REFUSED': return t('b20Dati.costRefused')
            case 'TALOS_BACKUP_KDF_UNAVAILABLE': return t('b20Dati.kdfMissing')
            case 'TALOS_BACKUP_RESTORE_RUNNING': return t('b20Dati.restoreRunning')
            case 'TALOS_BACKUP_WRITE_FAILED': {
                const section = 'section' in cause ? cause.section : null
                return typeof section === 'string'
                    ? t('b20Dati.interruptedAt', { section: t(`backup.sections.${section as TalosBackupSection}`) })
                    : t('b20Dati.interrupted')
            }
        }
    }
    // Il testo tecnico non arriva mai allo schermo: la lettura del file fallisce con errori di Android.
    return t(action.value === 'pick' ? 'b20Dati.unreadable' : 'b20Dati.notDone')
}

const busy = ref(false)
const error = ref<string | null>(null)
const done = ref<string | null>(null)

/* ── esportare ───────────────────────────────────────────────────────────── */
const passphrase = ref('')
const includeKeys = ref(false)

async function esporta(): Promise<void> {
    if (busy.value) return
    action.value = 'export'
    busy.value = true
    error.value = null
    done.value = null
    try {
        const [{ talosCreateBackupBundle, talosVerifyBackupBundle }, { talosBackupSourcesFrom },
            { talosBackupFileName, talosBackupFileText, talosSaveBackupFile },
            { talosBackupDeps }] = await Promise.all([
            import('@/services/backupExport'),
            import('@/services/backupWiring'),
            import('@/services/backupFile'),
            import('@/services/backupDeps'),
        ])

        const bundle = await talosCreateBackupBundle(
            talosBackupSourcesFrom(await talosBackupDeps()),
            { includeProviderKeys: includeKeys.value },
        )
        /*
         * ⭐ Si rilegge PRIMA di consegnarlo. «L'ho scritto» e «l'ho riletto e
         * torna» sono due frasi diverse, e solo la seconda è una verifica.
         */
        const verifica = await talosVerifyBackupBundle(bundle)
        if (!verifica.ok) {
            throw new Error(t('backup.errorUnverified', { sections: verifica.mismatched.join(', ') }))
        }

        const nome = talosBackupFileName(bundle.manifest.createdAt)
        const testo = await talosBackupFileText(bundle, passphrase.value)
        // ⛔ SAF: il file va DOVE LO METTE L'UTENTE, fuori dal mondo dell'app —
        // quindi sopravvive alla disinstallazione, che è il caso per cui esiste.
        const scritto = await talosSaveBackupFile(nome, testo)
        // Chiudere il selettore non è un guasto: è una decisione.
        if (!scritto.saved) { busy.value = false; return }

        const righe = Object.values(bundle.manifest.sections)
            .reduce((totale, sezione) => totale + (sezione?.count ?? 0), 0)
        done.value = t('backup.exported', {
            name: nome,
            rows: righe,
            size: Math.max(1, Math.round(scritto.bytes / 1024)),
        })
        passphrase.value = ''
    } catch (cause) {
        // la frase del catalogo quando l'errore ne porta una (una sezione che non si legge), mai il testo tecnico
        error.value = talosTranslatableErrorMessage(cause, t) ?? (cause instanceof Error ? cause.message : String(cause))
    } finally {
        busy.value = false
    }
}

/* ── ripristinare ────────────────────────────────────────────────────────── */
/** Il file scelto col selettore di sistema: nome e testo, tenuti insieme. */
const scelto = ref<{ name: string, text: string } | null>(null)
const passphraseImport = ref('')
const strategy = ref<TalosBackupStrategy>('merge')
const piano = ref<TalosBackupRestorePlan | null>(null)
/** Il file aperto, tenuto fra il piano e la conferma: non si riapre due volte. */
let apertoPerConferma: unknown = null

/** Ciò che la copia contiene e il ripristino non riporta: si dice prima di scrivere. */
const nonRiportate = computed(() => (piano.value?.steps ?? []).flatMap((passo) => [
    { key: passo.section as string, count: passo.notRestored },
    { key: `${passo.section}Path`, count: passo.pathRefused ?? 0 },
]).filter((voce) => voce.count > 0))
const totali = computed(() => {
    if (!piano.value) return { willWrite: 0, willOverwrite: 0 }
    return piano.value.steps.reduce(
        (totale, passo) => ({
            willWrite: totale.willWrite + passo.willWrite,
            willOverwrite: totale.willOverwrite + passo.willOverwrite,
        }),
        { willWrite: 0, willOverwrite: 0 },
    )
})

/** Apre il selettore di sistema e legge la parte IN CHIARO, senza passphrase. */
async function scegliFile(): Promise<void> {
    if (busy.value) return
    action.value = 'pick'
    pickCancelled.value = false
    busy.value = true
    error.value = null
    done.value = null
    piano.value = null
    try {
        const { talosPickBackupFile, talosReadBackupHeader } = await import('@/services/backupFile')
        const file = await talosPickBackupFile()
        if (!file) {
            pickCancelled.value = true
            return
        }
        // Si legge la testa PRIMA di chiedere la passphrase: se il file non è
        // nostro, o è di un'altra versione, dirlo adesso risparmia un giro.
        talosReadBackupHeader(file.text)
        scelto.value = file
    } catch (cause) {
        error.value = restoreMessage(cause)
    } finally {
        busy.value = false
    }
}

/** Apre il file e calcola il piano. NON scrive niente. */
async function preparaRipristino(): Promise<void> {
    if (busy.value || scelto.value === null) return
    action.value = 'plan'
    busy.value = true
    error.value = null
    done.value = null
    piano.value = null
    try {
        const [{ talosOpenBackupFile }, { talosOpenBackup, talosPlanBackupRestore },
            { talosBackupSinksFrom }, { talosBackupDeps }] = await Promise.all([
            import('@/services/backupFile'),
            import('@/services/backupImport'),
            import('@/services/backupWiring'),
            import('@/services/backupDeps'),
        ])
        const file = await talosOpenBackupFile(scelto.value.text, passphraseImport.value)
        const aperto = await talosOpenBackup(file)
        apertoPerConferma = aperto
        piano.value = await talosPlanBackupRestore(
            aperto,
            talosBackupSinksFrom(await talosBackupDeps()),
            strategy.value,
        )
    } catch (cause) {
        error.value = restoreMessage(cause)
    } finally {
        busy.value = false
    }
}

/**
 * La chat aperta e l'elenco si rileggono dal database, anche dopo un'interruzione:
 * quelli a schermo sono di prima. Se la rilettura non riesce, il ripristino resta
 * com'è andato: l'esito che si mostra è il suo.
 */
async function rileggiLeChat(): Promise<void> {
    try {
        const { useChatController } = await import('@/stores/chatController')
        await useChatController().chat.reloadFromDisk()
    } catch { /* al prossimo avvio si rilegge comunque */ }
}

/** Scrive. Solo dopo che il piano è stato mostrato e approvato. */
async function confermaRipristino(): Promise<void> {
    if (busy.value || piano.value === null || apertoPerConferma === null) return
    action.value = 'restore'
    busy.value = true
    error.value = null
    try {
        const [{ talosApplyBackupRestore }, { talosBackupSinksFrom }, { talosBackupDeps }] =
            await Promise.all([
                import('@/services/backupImport'),
                import('@/services/backupWiring'),
                import('@/services/backupDeps'),
            ])
        const scritte = await talosApplyBackupRestore(
            apertoPerConferma as never,
            talosBackupSinksFrom(await talosBackupDeps()),
            strategy.value,
        ).finally(rileggiLeChat)
        const totale = Object.values(scritte).reduce((somma, n) => somma + (n ?? 0), 0)
        done.value = t('backup.restored', { rows: totale })
        piano.value = null
        apertoPerConferma = null
        passphraseImport.value = ''
    } catch (cause) {
        error.value = restoreMessage(cause)
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <div class="backup" data-testid="talos-settings-backup-panel">
        <div class="backup-grid">
            <section :aria-label="t('backup.exportTitle')">
                <header>
                    <Download aria-hidden="true" />
                    <div>
                        <h3>{{ t('backup.exportTitle') }}</h3>
                        <p>{{ t('b20Dati.exportHint') }}</p>
                    </div>
                </header>
                <label class="phrase">
                    <span>{{ t('b20Dati.passphrase') }}</span>
                    <input
                        v-model="passphrase"
                        type="password"
                        autocomplete="new-password"
                        data-testid="talos-backup-passphrase"
                        :aria-describedby="hintId"
                        :placeholder="t('backup.passphrasePlaceholder')"
                    >
                </label>
                <p :id="hintId" class="-mt-2">{{ t('b20Dati.passHint') }}</p>
                <label class="talos-pressable flex min-h-12 items-start gap-3 py-1 text-left">
                    <TalosThemedCheckbox v-model="includeKeys" data-testid="talos-backup-include-keys" class="mt-0.5" />
                    <span>
                        {{ t('backup.includeKeys') }}
                        <small aria-live="polite">{{ includeKeys ? t('b20Dati.keysOn') : t('b20Dati.keysOff') }}</small>
                    </span>
                </label>
                <Button
                    type="button"
                    class="h-auto min-h-12 whitespace-normal rounded-xl py-2"
                    data-testid="talos-backup-export"
                    :disabled="busy || passphrase.length === 0"
                    @click="esporta"
                >{{ action === 'export' && busy ? t('backup.working') : t('backup.exportAction') }}</Button>
                <template v-if="action === 'export'">
                    <p v-if="error" role="alert" data-testid="talos-backup-error">{{ error }}</p>
                    <p v-else-if="done" role="status" data-testid="talos-backup-done">
                        <Check aria-hidden="true" />{{ done }}
                    </p>
                </template>
            </section>

            <section :aria-label="t('backup.restoreTitle')">
                <header>
                    <Upload aria-hidden="true" />
                    <div>
                        <h3>{{ t('backup.restoreTitle') }}</h3>
                        <p>{{ t('b20Dati.restoreHint') }}</p>
                    </div>
                </header>
                <button
                    type="button"
                    class="talos-pressable file"
                    data-testid="talos-backup-pick"
                    :disabled="busy"
                    @click="scegliFile"
                >
                    <FileCheck2 v-if="scelto" aria-hidden="true" />
                    <FolderOpen v-else aria-hidden="true" />
                    <span class="min-w-0 flex-1">
                        {{ scelto ? scelto.name : t('backup.chooseFile') }}
                        <small v-if="scelto">{{ t('b20Dati.changeFile') }}</small>
                    </span>
                    <ChevronRight aria-hidden="true" />
                </button>
                <template v-if="action === 'pick'">
                    <p v-if="error" role="alert" data-testid="talos-backup-error">
                        {{ error }} {{ scelto ? t('b20Dati.previousFile') : '' }}
                    </p>
                    <p v-else-if="pickCancelled" role="status">
                        {{ scelto ? t('b20Dati.previousFile') : t('b20Dati.cancelled') }}
                    </p>
                </template>

                <template v-if="scelto">
                    <label class="phrase">
                        <span>{{ t('b20Dati.passphrase') }}</span>
                        <input
                            v-model="passphraseImport"
                            type="password"
                            autocomplete="current-password"
                            data-testid="talos-backup-import-passphrase"
                        >
                    </label>
                    <fieldset>
                        <legend>{{ t('b20Dati.existing') }}</legend>
                        <div class="flex flex-wrap gap-2">
                            <button
                                v-for="modo in (['merge', 'replace', 'skip'] as TalosBackupStrategy[])"
                                :key="modo"
                                type="button"
                                :data-testid="`talos-backup-strategy-${modo}`"
                                :aria-pressed="strategy === modo"
                                :disabled="busy && (action === 'plan' || action === 'restore')"
                                class="talos-pressable"
                                @click="strategy = modo; piano = null"
                            >{{ t(`backup.strategy.${modo}`) }}</button>
                        </div>
                        <p class="mt-2" aria-live="polite">{{ t(`b20Dati.${strategy}`) }}</p>
                    </fieldset>
                    <Button
                        type="button"
                        variant="secondary"
                        class="h-auto min-h-12 whitespace-normal rounded-xl py-2"
                        data-testid="talos-backup-plan"
                        :disabled="busy || passphraseImport.length === 0"
                        @click="preparaRipristino"
                    >{{ action === 'plan' && busy ? t('backup.working') : t('b20Dati.preview') }}</Button>
                </template>

                <div v-if="piano" class="preview" data-testid="talos-backup-plan-result">
                    <table>
                        <caption>
                            <span class="flex items-center gap-2 text-[var(--talos-accent)]">
                                <ClipboardList aria-hidden="true" />
                                {{ t('b20Dati.caption', { mode: t(`backup.strategy.${piano.strategy}`) }) }}
                            </span>
                            <span class="mt-2 block">
                                {{ tTesto('backup.planFrom', { device: piano.manifest.deviceModel ?? '—', date: piano.manifest.createdAt.slice(0, 10) }) }}
                            </span>
                        </caption>
                        <thead>
                            <tr>
                                <th scope="col">{{ t('b20Dati.section') }}</th>
                                <th scope="col">{{ t('b20Dati.write') }}</th>
                                <th scope="col">{{ t('b20Dati.over') }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="passo in piano.steps" :key="passo.section">
                                <th scope="row">{{ t(`backup.sections.${passo.section}`) }}</th>
                                <td>{{ passo.willWrite }}</td>
                                <td :class="{ overwrite: passo.willOverwrite > 0 }">{{ passo.willOverwrite }}</td>
                            </tr>
                        </tbody>
                        <tfoot>
                            <tr>
                                <th scope="row">{{ t('b20Dati.total') }}</th>
                                <td>{{ totali.willWrite }}</td>
                                <td>{{ totali.willOverwrite }}</td>
                            </tr>
                        </tfoot>
                    </table>
                    <p role="status" :class="{ overwrite: totali.willOverwrite > 0 }">
                        <AlertTriangle v-if="totali.willOverwrite" aria-hidden="true" />
                        <Check v-else aria-hidden="true" />
                        {{ totali.willOverwrite ? t('b20Dati.overwrite', { count: totali.willOverwrite }) : t('b20Dati.keep') }}
                    </p>
                    <ul v-if="nonRiportate.length" class="grid gap-1" data-testid="talos-backup-not-restored">
                        <li v-for="voce in nonRiportate" :key="voce.key">{{ t(`b20Dati.notRestored.${voce.key}`, { count: voce.count }) }}</li>
                    </ul>
                    <Button
                        type="button"
                        class="h-auto min-h-12 whitespace-normal rounded-xl py-2"
                        data-testid="talos-backup-confirm"
                        :disabled="busy"
                        :variant="totali.willOverwrite > 0 ? 'destructive' : 'default'"
                        @click="confermaRipristino"
                    >{{ action === 'restore' && busy ? t('backup.working') : t('backup.confirmAction', { count: totali.willWrite }) }}</Button>
                </div>
                <template v-if="action === 'plan' || action === 'restore'">
                    <p v-if="error" role="alert" data-testid="talos-backup-error">{{ error }}</p>
                    <p v-else-if="!busy && done && action === 'restore'" role="status" data-testid="talos-backup-done">
                        <Check aria-hidden="true" />{{ done }}
                    </p>
                </template>
            </section>
        </div>
    </div>
</template>

<style scoped>
.backup {
    container-type: inline-size;
    color: var(--talos-text);
    font-size: var(--text-sm);
    line-height: 1.4;
    overflow-wrap: anywhere;
}
.backup-grid { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 16px; }
section, .preview, .phrase { display: flex; min-width: 0; flex-direction: column; gap: 14px; }
section { padding: 16px; border: 1px solid var(--talos-border); border-radius: 18px; background: var(--talos-panel); }
header, .file, [role="status"] { display: flex; align-items: center; gap: 10px; }
svg { flex: none; width: 18px; height: 18px; }
header svg { width: 40px; height: 40px; padding: 10px; border-radius: 14px; color: var(--talos-accent); background: var(--talos-accent-soft); }
h3 { font-size: var(--text-lg); font-weight: 600; letter-spacing: -.025em; line-height: 1.22; }
small, p { display: block; color: var(--talos-muted); font-size: var(--text-xs); line-height: 1.45; }
small, header p { margin-top: 3px; }
.phrase { gap: 7px; }
.phrase span, legend { font-weight: 600; }
.file, input, fieldset button {
    border: 1px solid var(--talos-border); border-radius: 13px; padding: 10px 12px; min-height: 48px;
}
.file, input { width: 100%; min-width: 0; background: var(--talos-background); text-align: left; }
.file svg, .file small { color: var(--talos-accent); }
.file small { font-weight: 600; }
.file:disabled, fieldset button:disabled { opacity: .5; }
fieldset { min-width: 0; }
legend { margin-bottom: 7px; }
fieldset button[aria-pressed="true"] {
    border-color: var(--talos-accent); background: var(--talos-accent-soft); color: var(--talos-accent); font-weight: 600;
}
.preview { gap: 10px; border-radius: 15px; padding: 13px; background: var(--talos-background); }
table { width: 100%; table-layout: fixed; font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
caption { text-align: left; font-weight: 600; font-size: var(--text-sm); }
th, td { padding: 8px 0 8px 3px; text-align: right; }
th:first-child { width: 38%; text-align: left; padding-left: 0; }
thead { font-size: var(--text-2xs); vertical-align: bottom; color: var(--talos-muted); }
tbody th { color: var(--talos-muted); font-weight: 500; }
tbody tr, tfoot tr { border-top: 1px solid var(--talos-border); }
tfoot { font-weight: 600; }
[role="status"], [role="alert"] { border-radius: 13px; padding: 12px; color: var(--talos-text); background: var(--talos-accent-soft); }
[role="status"] { align-items: start; gap: 8px; }
[role="alert"] { background: var(--talos-danger-soft); }
[role="alert"], .overwrite { color: var(--talos-danger); font-weight: 600; }
.preview [role="status"] { background: transparent; padding: 0; }
:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: 2px; }
@container (min-width: 620px) {
    .backup-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    section { padding: 20px; }
}
@container (max-width: 330px) {
    section { padding: 13px; }
    .preview { margin: 0 -4px; padding: 11px; }
    th:first-child { width: 34%; }
}
</style>
