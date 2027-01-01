<script setup lang="ts">
/**
 * ⛔⛔⛔ Owner 2026-08-27 — Tool Forge Fase 6, la stazione VERA. Sostituisce
 * la bozza di Fase 1 (29 righe, stringhe fisse, tre bottoni piatti per
 * riga). Grammatica presa da `TasksScreen.vue` — la stessa app non deve
 * rispondere in modo diverso allo stesso dito: `TalosRowActions` per il
 * menu di riga, `TalosMobileConfirmDialog` per le conferme,
 * `TalosMobileComposerSheet` (già generico, nonostante il nome — vedi i
 * suoi altri usi in `TalosBarraRoot.vue`/`TalosMobileSourcesChip.vue`) per
 * i due fogli, `writeTalosClipboardText` per l'esportazione (non
 * `navigator.clipboard` nudo, che fallisce in silenzio su nativo).
 *
 * Il rischio riusa `chat.plan.risk.*` — la stessa frase già mostrata
 * quando TALOS chiede conferma di un piano, non una sigla R0-R4 da
 * imparare una seconda volta. Confermato dal mockup approvato il 27/8.
 */
import { nextTick, onMounted, ref } from 'vue'
import TalosMobilePageHeader from '@/components/talos/ui/TalosMobilePageHeader.vue'
import { useTalosI18n } from '@/i18n'
import { CircleAlert, CircleCheck, Clock, Copy, FileUp, LockKeyhole, Trash2, Wrench } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import TalosToolForgeImportSheet from '@/components/talos/tools/TalosToolForgeImportSheet.vue'
import TalosToolForgeDetailSheet from '@/components/talos/tools/TalosToolForgeDetailSheet.vue'
import {
    listForgeTools, removeForgeTool, setForgeToolEnabled, type ForgeInstalledRecord,
} from '@/lib/tools/dynamic/forgeRegistryRepository'
import { validateTalosLocalTool } from '@/lib/tools/dynamic/validator'
import { writeTalosClipboardText } from '@/services/clipboard'
import './forgeViews.css'

const { t, tTesto } = useTalosI18n()

const loading = ref(true)
const list = ref<HTMLElement | null>(null)
const importAction = ref<InstanceType<typeof Button> | null>(null)
const cancelDelete = ref<InstanceType<typeof Button> | null>(null)

const tools = ref<ForgeInstalledRecord[]>([])
const error = ref<string | null>(null)
const notice = ref<string | null>(null)
const busyId = ref<string | null>(null)
const importOpen = ref(false)
const detailTool = ref<ForgeInstalledRecord | null>(null)
const deleteTarget = ref<ForgeInstalledRecord | null>(null)

async function refresh(): Promise<void> {
    try {
        tools.value = await listForgeTools()
    } catch {
        error.value = t('toolForge.listError')
    } finally {
        loading.value = false
    }
}
onMounted(refresh)

/**
 * ⛔ Nessuno store di credenziali è collegato al Forge ancora
 * (`talosIntegration.ts`, `UNRESOLVED_CREDENTIALS`) — ogni tool che
 * dichiara uno slot è onestamente irrisolvibile oggi. Se un giorno un
 * resolver vero risolve qualcosa, questo controllo va allineato a lui,
 * non lasciato indietro a mostrare bloccato un tool che funziona.
 */
function isBlocked(record: ForgeInstalledRecord): boolean {
    return record.manifest.credentialRequirements.length > 0
}

function riskOf(record: ForgeInstalledRecord): string {
    return validateTalosLocalTool(record.manifest).risk
}

async function toggle(record: ForgeInstalledRecord): Promise<void> {
    error.value = null
    notice.value = null
    busyId.value = record.manifest.id
    try {
        await setForgeToolEnabled(record.manifest.id, !record.enabled)
        await refresh()
    } catch {
        error.value = tTesto('toolForge.toggleError', { title: record.manifest.title })
    } finally {
        busyId.value = null
    }
}

function menuFor(record: ForgeInstalledRecord): TalosRowAction[] {
    const title = record.manifest.title
    return [
        { id: 'history', icon: Clock, label: t('toolForge.history'), ariaLabel: tTesto('toolForge.historyNamed', { title }), testId: 'talos-tool-forge-action-history' },
        { id: 'export', icon: Copy, label: t('toolForge.export'), ariaLabel: tTesto('toolForge.exportNamed', { title }), testId: 'talos-tool-forge-action-export' },
        { id: 'delete', icon: Trash2, label: t('common.delete'), ariaLabel: tTesto('toolForge.deleteNamed', { title }), danger: true, testId: 'talos-tool-forge-action-delete' },
    ]
}

function menuButton(index: number) {
    return list.value?.children[index]?.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')
}

function act(record: ForgeInstalledRecord, action: string, index: number): void {
    if (action === 'history') detailTool.value = record
    else if (action === 'export') void exportTool(record)
    else if (action === 'delete') {
        // The danger action closes its menu without restoring focus. Give
        // the confirmation a surviving opener in case the user cancels.
        menuButton(index)?.focus()
        deleteTarget.value = record
        void nextTick(() => cancelDelete.value?.$el.focus())
    }
}

async function exportTool(record: ForgeInstalledRecord): Promise<void> {
    error.value = notice.value = null
    try {
        const { exportTalosToolArtifact } = await import('@/lib/tools/dynamic/artifact')
        const artifact = exportTalosToolArtifact(record.manifest)
        await writeTalosClipboardText(JSON.stringify(artifact, null, 2))
        notice.value = t('common.copied')
    } catch {
        error.value = t('toolForge.copyError')
    }
}

async function afterRemoval(index: number): Promise<void> {
    await refresh()
    await nextTick()
    // Never steal focus if the user moved elsewhere while the list reloaded.
    if (document.activeElement !== document.body) return
    if (tools.value.length) menuButton(Math.min(index, tools.value.length - 1))?.focus()
    else importAction.value?.$el.focus()
}

async function confirmDelete(): Promise<void> {
    if (!deleteTarget.value) return
    const id = deleteTarget.value.manifest.id
    const index = tools.value.indexOf(deleteTarget.value)
    deleteTarget.value = null
    error.value = notice.value = null
    try {
        await removeForgeTool(id)
        await afterRemoval(index)
    } catch {
        error.value = t('toolForge.deleteError')
    }
}

async function onImported(title: string): Promise<void> {
    importOpen.value = false
    error.value = null
    notice.value = tTesto('toolForge.importSuccess', { title })
    await refresh()
}

async function onRolledBack(version: number): Promise<void> {
    const title = detailTool.value?.manifest.title ?? ''
    detailTool.value = null
    error.value = null
    notice.value = tTesto('toolForge.rollbackSuccess', { title, version })
    await refresh()
}

async function onDetailDeleted(): Promise<void> {
    if (!detailTool.value) return
    const index = tools.value.indexOf(detailTool.value)
    detailTool.value = null
    error.value = notice.value = null
    await afterRemoval(index)
}
</script>

<template>
    <div
        class="forge-view forge-station min-h-full px-[var(--talos-space-page)] pb-[max(var(--talos-space-page),env(safe-area-inset-bottom))] pt-[var(--talos-space-section)]"
        data-testid="talos-tool-forge-station"
    >
        <TalosMobilePageHeader :title="t('navigation.toolForge')" />

        <div v-if="tools.length" class="forge-line forge-toolbar">
            <div>
                <h2 data-testid="talos-tool-forge-summary">
                    {{ tools.length === 1 ? t('toolForge.installedSummaryOne') : t('toolForge.installedSummary', { n: tools.length }) }}
                </h2>
                <p>{{ t('toolForge.intro') }}</p>
            </div>
            <Button type="button" data-testid="talos-tool-forge-import-secondary" @click="importOpen = true">
                <FileUp aria-hidden="true" /> {{ t('toolForge.importShort') }}
            </Button>
        </div>

        <p v-if="error" role="alert" class="forge-error"><CircleAlert aria-hidden="true" /> {{ error }}</p>
        <p v-if="notice" role="status" class="forge-notice"><CircleCheck aria-hidden="true" /> {{ notice }}</p>

        <p v-if="loading" role="status">{{ t('common.loading') }}</p>
        <div v-else-if="!tools.length" :class="{ 'forge-empty': !error }">
            <template v-if="!error">
                <span class="forge-mark"><Wrench aria-hidden="true" /></span>
                <h2>{{ t('toolForge.emptyTitle') }}</h2>
                <p>{{ t('toolForge.emptyBody') }}</p>
            </template>
            <Button ref="importAction" type="button" data-testid="talos-tool-forge-import-cta" @click="importOpen = true">
                <FileUp aria-hidden="true" /> {{ t('toolForge.importCta') }}
            </Button>
        </div>

        <ul v-else ref="list" data-testid="talos-tool-forge-list" class="forge-list">
            <li
                v-for="(record, index) in tools"
                :key="record.manifest.id"
                data-testid="talos-tool-forge-row"
                :data-enabled="record.enabled"
                :data-blocked="isBlocked(record)"
                class="forge-row"
            >
                <div class="forge-head">
                    <span class="forge-mark"><Wrench aria-hidden="true" /></span>
                    <div class="min-w-0 flex-1">
                        <h3>{{ record.manifest.title }}</h3>
                        <code>{{ record.manifest.id }} · {{ t('toolForge.versionLabel', { version: record.manifest.version }) }}</code>
                    </div>
                    <TalosRowActions
                        :items="menuFor(record)"
                        :titolo="record.manifest.title"
                        :label="tTesto('tasks.actionsNamed', { title: record.manifest.title })"
                        test-id="talos-tool-forge-row-actions"
                        @select="act(record, $event, index)"
                    />
                </div>
                <p>{{ record.manifest.description }}</p>
                <div v-if="isBlocked(record)" class="forge-foot" data-testid="talos-tool-forge-blocked">
                    <div>
                        <strong>{{ t('toolForge.blockedCredential') }}</strong>
                        <p>{{ t('toolForge.blockedHint') }}</p>
                    </div>
                    <LockKeyhole class="size-5 shrink-0" aria-hidden="true" />
                </div>
                <div v-else class="forge-foot">
                    <div>
                        <strong role="status">
                            {{ busyId === record.manifest.id ? t('toolForge.saving') : t(record.enabled ? 'toolForge.audit.enable' : 'toolForge.audit.disable') }}
                        </strong>
                        <p data-testid="talos-tool-forge-risk">{{ t(`chat.plan.risk.${riskOf(record)}`) }}</p>
                    </div>
                    <button
                        type="button"
                        role="switch"
                        :aria-checked="record.enabled"
                        :aria-label="record.manifest.title"
                        data-testid="talos-tool-forge-toggle"
                        :disabled="busyId === record.manifest.id"
                        class="talos-pressable forge-switch min-h-touch min-w-touch shrink-0"
                        @click="toggle(record)"
                    >
                        <span aria-hidden="true" />
                    </button>
                </div>
            </li>
        </ul>

        <TalosToolForgeImportSheet
            v-if="importOpen"
            @close="importOpen = false"
            @imported="onImported"
        />

        <TalosToolForgeDetailSheet
            v-if="detailTool"
            :record="detailTool"
            @close="detailTool = null"
            @rolled-back="onRolledBack"
            @deleted="onDetailDeleted"
        />

        <TalosMobileConfirmDialog
            v-if="deleteTarget"
            :title="tTesto('toolForge.deleteTitle', { title: deleteTarget.manifest.title })"
            :description="t('toolForge.deleteBody')"
            @close="deleteTarget = null"
        >
            <div class="forge-buttons">
                <Button ref="cancelDelete" type="button" variant="ghost" @click="deleteTarget = null">{{ t('common.cancel') }}</Button>
                <Button
                    type="button"
                    variant="destructive"
                    data-testid="talos-tool-forge-delete-confirm"
                    @click="confirmDelete"
                >{{ t('common.delete') }}</Button>
            </div>
        </TalosMobileConfirmDialog>
    </div>
</template>
