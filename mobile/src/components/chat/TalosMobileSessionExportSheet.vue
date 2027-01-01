<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import { useTalosI18n } from '@/i18n'
import {
    ArrowLeft, Braces, Check, ChevronRight, Copy, FileText, Info, Library,
    ListChecks, MessageSquare, Package, Scale, Share2,
} from '@lucide/vue'
import TalosMobileComposerSheet from '@/components/chat/TalosMobileComposerSheet.vue'
import {
    buildTalosMobileBenchmarkScenarioExport,
    buildTalosMobileContextManifestExport,
    buildTalosMobileEvidencePack,
    buildTalosMobileMarkdownExport,
    type TalosMobileSessionExportFormat,
    type TalosMobileSessionExportInput,
} from '@/lib/chat/sessionExport'
import { writeTalosClipboardText } from '@/services/clipboard'
import { deliverTalosSessionExport } from '@/services/sessionExportDelivery'
import { useChatController } from '@/stores/chatController'
import type { TalosFormatoEsportazione, TalosSorgenteEsportazione } from '@/lib/chat/sorgenteEsportazione'

/**
 * F4-#16 — "Export chat" sheet from the immersive 3-dot menu. Desktop parity:
 * the same four artifacts as TalosExportDialog (JSON evidence pack, Markdown
 * transcript, Context manifest, Benchmark scenario), generated locally and
 * delivered via the system share sheet (native) or download (web).
 *
 * K3-C Esporta e Condividi (owner 17/10, «Come la chat»): with a `sorgente` the same sheet exports something else (the Code
 * session on r4: Markdown and raw JSON); without it, it is the chat sheet, unchanged.
 */
const props = defineProps<{ sorgente?: TalosSorgenteEsportazione | null }>()
const emit = defineEmits<{ close: [] }>()

const controller = useChatController()
const { t } = useTalosI18n()

const formats = computed<readonly TalosFormatoEsportazione[]>(() => props.sorgente?.formati ?? [
    {
        format: 'json',
        label: t('export.jsonLabel'),
        action: t('export.jsonAction'),
        detail: t('export.jsonSummary'),
    },
    {
        format: 'markdown',
        label: t('export.markdownLabel'),
        action: t('export.markdownAction'),
        detail: t('export.markdownSummary'),
    },
    {
        format: 'context_manifest',
        label: t('export.contextLabel'),
        action: t('export.contextAction'),
        detail: t('export.contextSummary'),
    },
    {
        format: 'benchmark_scenario',
        label: t('export.benchmarkLabel'),
        action: t('export.benchmarkAction'),
        detail: t('export.benchmarkSummary'),
    },
])

const exporting = ref(false)
const error = ref<string | null>(null)
const generated = ref<{ format: string; reportType: string; content: string; benchmarkReady: boolean } | null>(null)
const copyingMarkdown = ref(false)
const markdownCopied = ref(false)
const copyStatus = ref('')

const sessionTitle = computed(() => props.sorgente?.titolo ?? controller.chat.activeSession.value?.title ?? t('export.noActiveSession'))
const hasSession = computed(() => (props.sorgente ? true : controller.chat.activeSession.value !== null))
const formatId = useId()
const formatList = ref<HTMLElement | null>(null)
const preview = ref<HTMLElement | null>(null)
const formatLabel = computed(() => formats.value.find(entry => entry.format === generated.value?.format)?.label)

function formatIcon(format: string) {
    switch (format) {
        case 'json': return Package
        case 'markdown': return FileText
        case 'context_manifest': return ListChecks
        case 'benchmark_scenario': return Scale
        default: return Braces
    }
}

async function showPreview(format: string) {
    await generate(format)
    await nextTick()
    preview.value?.focus()
}

async function changeFormat() {
    const index = formats.value.findIndex(entry => entry.format === generated.value?.format)
    generated.value = null
    error.value = null
    await nextTick()
    formatList.value?.querySelectorAll('button')[index]?.focus()
}

function artifactFor(format: TalosMobileSessionExportFormat, input: TalosMobileSessionExportInput) {
    switch (format) {
        case 'json': {
            const pack = buildTalosMobileEvidencePack(input)
            return { reportType: pack.report_type, content: JSON.stringify(pack, null, 2), contentType: 'application/json', extension: 'json', benchmarkReady: pack.benchmark_readiness.ready }
        }
        case 'markdown': {
            const markdown = buildTalosMobileMarkdownExport(input)
            return { reportType: markdown.report_type, content: markdown.content, contentType: 'text/markdown', extension: 'md', benchmarkReady: false }
        }
        case 'context_manifest': {
            const manifest = buildTalosMobileContextManifestExport(input)
            return { reportType: manifest.report_type, content: JSON.stringify(manifest, null, 2), contentType: 'application/json', extension: 'json', benchmarkReady: false }
        }
        case 'benchmark_scenario': {
            const scenario = buildTalosMobileBenchmarkScenarioExport(input)
            return { reportType: scenario.report_type, content: JSON.stringify(scenario, null, 2), contentType: 'application/json', extension: 'json', benchmarkReady: scenario.benchmark_readiness.ready }
        }
    }
}

let lastArtifact: { fileName: string; content: string; contentType: string } | null = null

async function generate(format: string): Promise<void> {
    if (exporting.value || copyingMarkdown.value) return
    exporting.value = true
    error.value = null
    savedToLibrary.value = false
    markdownCopied.value = false
    copyStatus.value = ''
    try {
        if (props.sorgente) {
            const artifact = await props.sorgente.genera(format)
            lastArtifact = { fileName: artifact.fileName, content: artifact.content, contentType: artifact.contentType }
            generated.value = { format, reportType: artifact.reportType, content: artifact.content, benchmarkReady: false }
            return
        }
        const snapshot = await controller.chat.exportSnapshot()
        const input: TalosMobileSessionExportInput = { ...snapshot, exported_at: new Date().toISOString() }
        const artifact = artifactFor(format as TalosMobileSessionExportFormat, input)
        const stamp = input.exported_at.replace(/[:.]/g, '-')
        lastArtifact = {
            fileName: `talos-${format}-${stamp}.${artifact.extension}`,
            content: artifact.content,
            contentType: artifact.contentType,
        }
        generated.value = {
            format,
            reportType: artifact.reportType,
            content: artifact.content,
            benchmarkReady: artifact.benchmarkReady,
        }
    } catch (cause) {
        error.value = cause instanceof Error && cause.message ? cause.message : String(cause)
    } finally {
        exporting.value = false
    }
}

async function copyMarkdownTranscript(): Promise<void> {
    const content = generated.value?.format === 'markdown'
        ? generated.value.content
        : ''
    if (!content || copyingMarkdown.value) return

    copyingMarkdown.value = true
    markdownCopied.value = false
    copyStatus.value = ''
    error.value = null
    try {
        // Copy the canonical snapshot already visible in the preview. Rebuilding
        // here would give the timestamp another value and make "Copy" differ
        // from what the owner inspected.
        await writeTalosClipboardText(content)
        markdownCopied.value = true
        copyStatus.value = t('export.markdownCopiedStatus')
    } catch {
        error.value = t('export.markdownCopyFailed')
    } finally {
        copyingMarkdown.value = false
    }
}

async function share(): Promise<void> {
    if (!lastArtifact || exporting.value) return
    error.value = null
    try {
        await deliverTalosSessionExport(lastArtifact)
    } catch (cause) {
        const message = cause instanceof Error && cause.message ? cause.message : String(cause)
        // Pad 17/10: closing the Android share sheet without choosing («Share canceled») is not an error
        if (!/cancel/iu.test(message)) error.value = message
    }
}

const savingToLibrary = ref(false)
const savedToLibrary = ref(false)
async function saveToLibrary(): Promise<void> {
    if (!lastArtifact || savingToLibrary.value) return
    error.value = null
    savingToLibrary.value = true
    try {
        await controller.attachments.saveGenerated({
            name: lastArtifact.fileName,
            mediaType: lastArtifact.contentType,
            text: lastArtifact.content,
        }, {
            // A transcript the USER asked for, not something a model made. No
            // model is named because none is responsible for it, and naming one
            // would be a false history in a file that is handed to people.
            model: null,
            provider: null,
        })
        savedToLibrary.value = true
    } catch (cause) {
        // Never surface a raw TALOS_* code (e.g. a very long export exceeding the
        // text cap) — the Library save has a friendly fallback like the rest of
        // the attachment surface.
        const raw = cause instanceof Error && cause.message ? cause.message : String(cause)
        error.value = /^TALOS_[A-Z0-9_]+$/.test(raw)
            ? t('export.tooLarge')
            : (raw || t('export.saveFailed'))
    } finally {
        savingToLibrary.value = false
    }
}
</script>

<template>
    <TalosMobileComposerSheet
        :title="generated ? $t('export.preview') : (sorgente?.intestazione ?? $t('chat.exportChat'))"
        testid="talos-export-sheet"
        @close="emit('close')"
    >
        <template v-if="!generated">
            <div class="flex items-start gap-3 pt-2 pb-1 wrap-anywhere">
                <MessageSquare class="size-10 shrink-0 rounded-[14px] bg-[var(--talos-text)] p-2.5 text-[var(--talos-bg,var(--background))]" aria-hidden="true" />
                <div class="min-w-0">
                    <p class="text-base font-semibold">{{ sessionTitle }}</p>
                    <p class="mt-1 text-sm leading-5 text-[var(--talos-muted)]">
                        {{ sorgente?.dettaglio ?? $t(hasSession ? 'export.chooseFormat' : 'export.openChat') }}
                    </p>
                </div>
            </div>
            <div
                ref="formatList"
                data-testid="talos-export-formats"
                :aria-busy="exporting"
                class="divide-y divide-[var(--talos-border)] overflow-hidden rounded-[20px] border border-[var(--talos-border)] bg-[var(--talos-bg,var(--background))]"
            >
                <button
                    v-for="(entry, index) in formats"
                    :key="entry.format"
                    type="button"
                    :aria-label="entry.action"
                    :aria-describedby="`${formatId}-${index}`"
                    :disabled="!hasSession || exporting || copyingMarkdown"
                    class="talos-pressable flex min-h-12 w-full items-center gap-2.5 px-3 py-3.5 text-start wrap-anywhere enabled:hover:bg-[var(--talos-active)] focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)] focus-visible:ring-inset disabled:opacity-60"
                    @click="showPreview(entry.format)"
                >
                    <component :is="formatIcon(entry.format)" class="size-10 shrink-0 rounded-[14px] bg-[var(--talos-accent-soft)] p-2.5 text-[var(--talos-accent)]" aria-hidden="true" />
                    <span class="min-w-0 flex-1">
                        <span class="block text-base font-semibold leading-snug">{{ entry.label }}</span>
                        <span :id="`${formatId}-${index}`" class="mt-1 block text-sm leading-5 text-[var(--talos-muted)]">{{ entry.detail }}</span>
                    </span>
                    <ChevronRight class="size-5 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
                </button>
            </div>
            <p v-if="hasSession && !sorgente" class="flex gap-2 pt-1 text-sm leading-5 text-[var(--talos-muted)]">
                <Info class="size-5 shrink-0" aria-hidden="true" />
                {{ $t('export.review') }}
            </p>
            <p v-if="error" role="alert" class="wrap-anywhere text-sm text-[var(--talos-danger)]">{{ error }}</p>
        </template>

        <section v-else ref="preview" tabindex="-1" :aria-label="$t('export.preview')" class="wrap-anywhere">
            <button
                type="button"
                data-testid="talos-export-change-format"
                :disabled="savingToLibrary || copyingMarkdown"
                class="talos-pressable mb-1 flex min-h-12 items-center gap-2 text-base font-medium text-[var(--talos-text)] disabled:opacity-60"
                @click="changeFormat"
            >
                <ArrowLeft class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                {{ $t('export.changeFormat') }}
            </button>
            <h3 class="flex items-center gap-2 text-lg font-semibold">
                <component :is="formatIcon(generated.format)" class="size-5 shrink-0" aria-hidden="true" />
                {{ formatLabel }}
            </h3>
            <p class="mt-1 text-sm text-[var(--talos-muted)]">{{ sessionTitle }} · {{ generated.reportType }}</p>
            <p v-if="generated.benchmarkReady" class="mt-2 flex w-fit items-center gap-1 rounded-2xl bg-[var(--talos-accent-soft)] px-2.5 py-1 text-sm">
                <Check class="size-4 shrink-0" aria-hidden="true" />
                {{ $t('export.benchmarkReady') }}
            </p>
            <p
                v-else-if="!sorgente && (generated.format === 'json' || generated.format === 'benchmark_scenario')"
                class="mt-2 text-sm text-[var(--talos-danger)]"
            >{{ $t('export.benchmarkBlocked') }}</p>
            <pre
                data-testid="talos-session-export-preview"
                tabindex="0"
                role="region"
                :aria-label="$t('export.preview')"
                class="my-3.5 max-h-[clamp(128px,31dvh,288px)] overflow-auto rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-bg,var(--background))] p-3.5 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere"
            >{{ generated.content }}</pre>
            <p v-if="error" role="alert" class="my-2 text-sm text-[var(--talos-danger)]">{{ error }}</p>
            <button
                v-if="generated.format === 'markdown'"
                type="button"
                :aria-label="$t('export.copyMarkdown')"
                :disabled="copyingMarkdown"
                class="talos-pressable mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-3 py-2 border border-[var(--talos-border)] text-sm text-[var(--talos-text)] disabled:opacity-60"
                @click="copyMarkdownTranscript"
            >
                <component :is="markdownCopied ? Check : Copy" class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                {{ copyingMarkdown
                    ? $t('export.copyingMarkdown')
                    : (markdownCopied ? $t('export.copiedMarkdown') : $t('export.copyMarkdown')) }}
            </button>
            <span
                data-testid="talos-export-copy-status"
                class="sr-only"
                role="status"
                aria-live="polite"
            >{{ copyStatus }}</span>
            <button
                type="button"
                data-testid="talos-export-share"
                :disabled="exporting"
                class="talos-pressable mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-3 py-2 bg-[var(--talos-accent,var(--primary))] text-sm text-[var(--talos-accent-contrast,var(--primary-foreground))] disabled:opacity-50"
                @click="share"
            >
                <Share2 class="size-5 shrink-0" aria-hidden="true" />
                {{ $t('export.shareSave') }}
            </button>
            <button
                type="button"
                data-testid="talos-export-save-library"
                :disabled="savingToLibrary || savedToLibrary"
                class="talos-pressable mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-3 py-2 border border-[var(--talos-border)] text-sm text-[var(--talos-text)] disabled:opacity-60"
                @click="saveToLibrary"
            >
                <component :is="savedToLibrary ? Check : Library" class="size-5 shrink-0 text-[var(--talos-accent)]" aria-hidden="true" />
                {{ savedToLibrary ? $t('export.savedToLibrary') : $t('chat.saveToLibrary') }}
            </button>
        </section>
    </TalosMobileComposerSheet>
</template>
