<script setup lang="ts">
/**
 * ⛔ Owner 2026-08-27 — Tool Forge Fase 6, foglio di dettaglio: storia
 * delle versioni + rollback + registro immutabile + eliminazione. Un solo
 * foglio, non tre, perché sono la stessa domanda ("cosa è successo a
 * questo tool, e posso tornare indietro?") vista da tre angoli.
 */
import { computed, nextTick, onMounted, ref } from 'vue'
import { RotateCcw, Trash2 } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { Button } from '@/components/ui/button'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import {
    listForgeAudit, removeForgeTool, rollbackForgeTool,
    type ForgeAuditEntry, type ForgeInstalledRecord,
} from '@/lib/tools/dynamic/forgeRegistryRepository'
import { validateTalosLocalTool } from '@/lib/tools/dynamic/validator'

const props = defineProps<{ record: ForgeInstalledRecord }>()
const emit = defineEmits<{ close: []; 'rolled-back': [version: number]; deleted: [] }>()

const { t, tTesto } = useTalosI18n()

const audit = ref<ForgeAuditEntry[]>([])
const auditError = ref<string | null>(null)
const auditLoading = ref(true)
const busy = ref(false)
const error = ref<string | null>(null)
const confirmation = ref<'rollback' | 'delete' | null>(null)
const cancelAction = ref<InstanceType<typeof Button> | null>(null)
let opener: HTMLElement | null = null

function ask(action: 'rollback' | 'delete', event: MouseEvent): void {
    // Programmatic clicks and touch do not always focus the opener.
    opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
    opener?.focus()
    confirmation.value = action
    void nextTick(() => cancelAction.value?.$el.focus())
}

function showActionError(message: string): void {
    // The trigger was disabled while the dialog closed. Restore it only
    // if focus was lost and the user hasn't since moved elsewhere.
    error.value = message
    busy.value = false
    void nextTick(() => {
        if (document.activeElement === document.body && opener?.isConnected) opener.focus()
    })
}

const risk = computed(() => validateTalosLocalTool(props.record.manifest).risk)
const previousVersion = computed(() => {
    const versions = props.record.previousVersions
    return versions.length ? versions[versions.length - 1] : null
})

function formatAt(value: string): string {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

onMounted(async () => {
    try {
        audit.value = await listForgeAudit(props.record.manifest.id)
    } catch {
        auditError.value = t('toolForge.historyError')
    } finally {
        auditLoading.value = false
    }
})

async function confirmRollback(): Promise<void> {
    confirmation.value = null
    if (!previousVersion.value) return
    busy.value = true
    error.value = null
    try {
        await rollbackForgeTool(props.record.manifest.id)
        emit('rolled-back', previousVersion.value.version)
    } catch {
        showActionError(t('toolForge.rollbackError'))
    }
}

async function confirmDelete(): Promise<void> {
    confirmation.value = null
    busy.value = true
    error.value = null
    try {
        await removeForgeTool(props.record.manifest.id)
        emit('deleted')
    } catch {
        showActionError(t('toolForge.deleteError'))
    }
}
</script>

<template>
    <TalosMobileComposerSheet :title="t('toolForge.history')" testid="talos-tool-forge-detail-sheet" @close="emit('close')">
        <div class="forge-view">
            <h3>{{ record.manifest.title }}</h3>
            <p>{{ record.manifest.description }}</p>
            <div class="forge-line">
                <code>{{ record.manifest.id }} · {{ t('toolForge.versionLabel', { version: record.manifest.version }) }}</code>
                <strong v-if="record.manifest.credentialRequirements.length">{{ t('toolForge.blockedCredential') }}</strong>
                <strong v-else>{{ t(record.enabled ? 'toolForge.audit.enable' : 'toolForge.audit.disable') }}</strong>
            </div>
            <p class="forge-risk" data-testid="talos-tool-forge-detail-risk">{{ t(`chat.plan.risk.${risk}`) }}</p>
            <p v-if="error" role="alert" class="forge-error">{{ error }}</p>

            <section>
                <h3>{{ t('toolForge.rollbackAction') }}</h3>
                <p v-if="!previousVersion" data-testid="talos-tool-forge-no-rollback">{{ t('toolForge.noHistory') }}</p>
                <div v-else class="forge-line">
                    <strong>{{ t('toolForge.versionLabel', { version: previousVersion.version }) }}</strong>
                    <Button
                        type="button"
                        variant="outline"
                        data-testid="talos-tool-forge-rollback-cta"
                        :disabled="busy"
                        @click="ask('rollback', $event)"
                    >
                        <RotateCcw aria-hidden="true" /> {{ t('toolForge.rollbackCta') }}
                    </Button>
                </div>
            </section>

            <section>
                <h3>{{ t('toolForge.auditHeading') }}</h3>
                <p v-if="auditLoading" role="status">{{ t('common.loading') }}</p>
                <p v-else-if="auditError" role="alert" class="forge-error">{{ auditError }}</p>
                <p v-else-if="!audit.length" data-testid="talos-tool-forge-no-audit">{{ t('toolForge.noAudit') }}</p>
                <ol v-else class="forge-history" data-testid="talos-tool-forge-audit-list">
                    <li v-for="(entry, index) in audit" :key="index" class="forge-line">
                        <span>{{ t(`toolForge.audit.${entry.kind}`) }}</span>
                        <time :datetime="entry.at">{{ formatAt(entry.at) }}</time>
                    </li>
                </ol>
            </section>

            <Button
                type="button"
                variant="destructive"
                data-testid="talos-tool-forge-detail-delete"
                :disabled="busy"
                @click="ask('delete', $event)"
            >
                <Trash2 aria-hidden="true" /> {{ t('common.delete') }}
            </Button>
        </div>

        <TalosMobileConfirmDialog
            v-if="confirmation"
            :title="tTesto(confirmation === 'rollback' ? 'toolForge.rollbackConfirmTitle' : 'toolForge.deleteTitle', { title: record.manifest.title })"
            :description="confirmation === 'rollback' && previousVersion
                ? t('toolForge.rollbackConfirmBody', { previous: previousVersion.version, current: record.manifest.version })
                : t('toolForge.deleteBody')"
            @close="confirmation = null"
        >
            <div class="forge-buttons">
                <Button ref="cancelAction" type="button" variant="ghost" @click="confirmation = null">{{ t('common.cancel') }}</Button>
                <Button
                    v-if="confirmation === 'rollback'"
                    type="button"
                    data-testid="talos-tool-forge-rollback-confirm"
                    @click="confirmRollback"
                >{{ t('toolForge.rollbackCta') }}</Button>
                <Button
                    v-else
                    type="button"
                    variant="destructive"
                    data-testid="talos-tool-forge-detail-delete-confirm"
                    @click="confirmDelete"
                >{{ t('common.delete') }}</Button>
            </div>
        </TalosMobileConfirmDialog>
    </TalosMobileComposerSheet>
</template>
