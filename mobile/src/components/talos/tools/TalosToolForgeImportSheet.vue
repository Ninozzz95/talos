<script setup lang="ts">
/**
 * ⛔ Owner 2026-08-27 — Tool Forge Fase 6, foglio d'importazione.
 * Struttura prima, semantica dopo — stessa regola di `validator.ts`: si
 * incolla un artefatto o un manifest nudo, si legge SEMPRE con
 * `validateTalosLocalTool` (l'unica fonte di verità, non una copia
 * duplicata della logica), e ogni diagnostico d'errore si mostra con
 * codice+messaggio prima di offrire "Installa" — mai un errore generico
 * (ricerca 27/8: la UX allo stato dell'arte per un import di manifest
 * mostra la diagnostica strutturale PRIMA di lasciar procedere, non un
 * "non valido" nudo).
 *
 * Accessibilità (ricerca 27/8, W3C ARIA19 + Reform): il contenitore degli
 * errori sta nel DOM fin dal montaggio (non compare/scompare), collegato
 * alla textarea con `aria-describedby`, e `aria-invalid` segue lo stato —
 * uno screen reader deve sapere COSA non va e DOVE, non solo che qualcosa
 * è cambiato.
 */
import { computed, ref } from 'vue'
import { CircleCheck, FileUp } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import { Button } from '@/components/ui/button'
import { validateTalosLocalTool } from '@/lib/tools/dynamic/validator'
import { installForgeTool } from '@/lib/tools/dynamic/forgeRegistryRepository'
import type { ForgeDiagnostic, TalosLocalToolManifestV1 } from '@/lib/tools/dynamic/contracts'

const { t, tTesto } = useTalosI18n()
const emit = defineEmits<{ close: []; imported: [title: string] }>()

const raw = ref('')
const parseError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const diagnostics = ref<ForgeDiagnostic[] | null>(null)
const candidate = ref<TalosLocalToolManifestV1 | null>(null)
const busy = ref(false)
const pickingFile = ref(false)

const errorDiagnostics = computed(() => (diagnostics.value ?? []).filter((entry) => entry.level === 'error'))
const invalid = computed(() => Boolean(parseError.value) || errorDiagnostics.value.length > 0)
// What the tool can do, said before «Add». The validator computes it from the
// flow, never from what the file says about itself.
const powers = computed(() => {
    if (!candidate.value) return null
    const { actions } = validateTalosLocalTool(candidate.value)
    return {
        actions: actions.map((action) => t(`agentTools.actions.${action}`)).join(' · '),
        domains: candidate.value.network.domains.join(', '),
    }
})

function reset(): void {
    actionError.value = null
    parseError.value = null
    diagnostics.value = null
    candidate.value = null
}

/**
 * Accetta sia l'artefatto intero (quello che `exportTalosToolArtifact`
 * produce, `{artifact, manifest, ...}`) sia il manifest nudo — chi incolla
 * il proprio export non deve prima spacchettarlo a mano.
 */
function validate(): void {
    reset()
    let parsed: unknown
    try {
        parsed = JSON.parse(raw.value)
    } catch {
        parseError.value = t('toolForge.importInvalidJson')
        return
    }
    if (!parsed || typeof parsed !== 'object') {
        parseError.value = t('toolForge.importInvalidJson')
        return
    }
    const envelope = parsed as { manifest?: unknown }
    const manifest = envelope.manifest && typeof envelope.manifest === 'object' ? envelope.manifest : parsed
    const result = validateTalosLocalTool(manifest)
    diagnostics.value = result.diagnostics
    if (result.ok) candidate.value = manifest as TalosLocalToolManifestV1
}

/**
 * ⛔ Owner 2026-08-27: la textarea da sola non basta — chi ha ricevuto un
 * `.talostool` come file (Libreria, allegato, download) non deve prima
 * aprirlo altrove e copiarne il testo. Stesso selettore nativo già usato
 * per riaprire un backup (`backupFile.ts:talosPickBackupFile`), stessa
 * doppia via `web-blob`/`native-uri` — non un pattern nuovo.
 */
async function importFromFile(): Promise<void> {
    reset()
    pickingFile.value = true
    try {
        const { createNativeFilePicker } = await import('@/services/nativeFilePicker')
        const picked = await createNativeFilePicker().pickFiles()
        const file = picked[0]
        if (!file) return // annullato dalla persona — non è un errore
        let text: string
        if (file.source.kind === 'web-blob') {
            text = await file.source.blob.text()
        } else {
            const { Filesystem } = await import('@capacitor/filesystem')
            const read = await Filesystem.readFile({ path: file.source.uri, encoding: 'utf8' as never })
            if (typeof read.data !== 'string') throw new Error('TALOS_FORGE_IMPORT_FILE_UNREADABLE')
            text = read.data
        }
        raw.value = text
        validate()
    } catch {
        actionError.value = t('toolForge.readError')
    } finally {
        pickingFile.value = false
    }
}

async function install(): Promise<void> {
    const manifest = candidate.value
    if (!manifest || busy.value) return
    busy.value = true
    actionError.value = null
    try {
        await installForgeTool(manifest)
        emit('imported', manifest.title)
    } catch (cause) {
        const code = cause instanceof Error ? cause.message : ''
        if (code === 'TALOS_FORGE_VERSION_NOT_NEWER') actionError.value = t('toolForge.versionError')
        else if (code === 'TALOS_FORGE_REGISTRY_FULL') actionError.value = t('toolForge.fullError')
        else actionError.value = t('toolForge.saveError')
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <TalosMobileComposerSheet :title="t('toolForge.importCta')" testid="talos-tool-forge-import-sheet" @close="emit('close')">
        <div class="forge-view forge-import">
            <Button
                type="button"
                variant="outline"
                data-testid="talos-tool-forge-import-from-file"
                :disabled="pickingFile || busy"
                @click="importFromFile"
            >
                <FileUp aria-hidden="true" /> {{ t('toolForge.importFromFile') }}
            </Button>
            <label class="font-semibold" for="talos-tool-forge-import-text">{{ t('toolForge.importHeading') }}</label>
            <textarea
                id="talos-tool-forge-import-text"
                v-model="raw"
                data-testid="talos-tool-forge-import-text"
                rows="3"
                spellcheck="false"
                autocomplete="off"
                :disabled="busy || pickingFile"
                :aria-invalid="invalid"
                aria-describedby="talos-tool-forge-hint talos-tool-forge-import-feedback"
                @input="reset"
            />
            <p id="talos-tool-forge-hint">{{ t('toolForge.importPlaceholder') }}</p>

            <!-- Keep the alert mounted. A successful validation belongs outside it. -->
            <div id="talos-tool-forge-import-feedback" role="alert" aria-atomic="true">
                <p v-if="parseError || actionError" class="forge-error" data-testid="talos-tool-forge-import-error">
                    {{ parseError || actionError }}
                </p>
                <div v-else-if="errorDiagnostics.length" class="forge-error" data-testid="talos-tool-forge-import-diagnostics">
                    <strong>
                        {{ errorDiagnostics.length === 1 ? t('toolForge.importIssuesHeadingOne') : t('toolForge.importIssuesHeading', { n: errorDiagnostics.length }) }}
                    </strong>
                    <ul>
                        <li v-for="(entry, index) in errorDiagnostics" :key="index">
                            <code>{{ entry.code }}</code> · {{ entry.message }}
                        </li>
                    </ul>
                </div>
            </div>

            <div v-if="candidate && !actionError" role="status" class="forge-notice" data-testid="talos-tool-forge-import-valid">
                <CircleCheck aria-hidden="true" />
                <div>
                    <strong>{{ busy ? t('toolForge.saving') : t('toolForge.validated') }}</strong>
                    <p>{{ candidate.title }} · {{ t('toolForge.versionLabel', { version: candidate.version }) }}</p>
                    <div v-if="powers" data-testid="talos-tool-forge-import-powers">
                        <p>{{ powers.actions ? t('toolForge.permissionsUsed', { actions: powers.actions }) : t('chat.plan.risk.R0') }}</p>
                        <p v-if="powers.domains">{{ tTesto('toolForge.sitesContacted', { domains: powers.domains }) }}</p>
                        <p>{{ t('toolForge.staysOff') }}</p>
                    </div>
                </div>
            </div>

            <div class="forge-buttons">
                <Button type="button" variant="outline" data-testid="talos-tool-forge-import-validate" :disabled="!raw.trim() || busy || pickingFile" @click="validate">
                    {{ t('toolForge.importAction') }}
                </Button>
                <Button
                    type="button"
                    data-testid="talos-tool-forge-import-install"
                    :disabled="!candidate || busy || pickingFile"
                    @click="install"
                >
                    {{ busy ? t('toolForge.saving') : t('common.add') }}
                </Button>
            </div>
        </div>
    </TalosMobileComposerSheet>
</template>
