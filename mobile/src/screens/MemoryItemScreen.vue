<script setup lang="ts">
import { useTalosSheetTitle } from '@/lib/sheetTitle'
import '@/components/talos/memory/memoryViews.css'
import { computed, nextTick, onMounted, ref, useId } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Download, FileText, Folder, Globe, Info, MessageCircle, ShieldCheck, SquarePen, Trash2, UserRound } from '@lucide/vue'
import { useTalosI18n } from '@/i18n'
import { useChatController } from '@/stores/chatController'
import { Button } from '@/components/ui/button'
import { TALOS_DANGER_ACTION_CLASS } from '@/lib/dangerAction'
import { talosNotify } from '@/stores/notificationCentre'
import TalosThemedSwitch from '@/components/talos/ui/TalosThemedSwitch.vue'
import TalosMobileMemoryState from '@/components/talos/memory/TalosMobileMemoryState.vue'
import {
    talosMemoryDate,
    talosMemoryKindIcon,
    talosMemoryKindLabelKey,
    talosMemoryScope,
    talosMemoryDisplayState,
} from '@/components/talos/memory/memoryShape'
import { exportTalosMemoryText } from '@/components/talos/memory/memoryExport'
import { useTalosTouchWave } from '@/composables/useTalosTouchWave'
import type { TalosLocalMemory } from '@/repositories/chatRepository'

const route = useRoute()
const router = useRouter()
const { t, tTesto, locale } = useTalosI18n()
const controller = useChatController()

const item = ref<TalosLocalMemory | null>(null)
const loading = ref(true)
const confirming = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)
const usageId = useId()
const confirmId = useId()
const cancelButton = ref<HTMLButtonElement | null>(null)
const deleteButton = ref<HTMLButtonElement | null>(null)

const id = computed(() => String(route.params.id ?? ''))

const kindIcon = computed(() => talosMemoryKindIcon(item.value?.kind))
const kindLabel = computed(() => t(talosMemoryKindLabelKey(item.value?.kind)))
const reviewKind = computed(() => item.value?.kind === 'rejected')
const stato = computed(() => talosMemoryDisplayState(item.value ?? {}))
const attiva = computed(() => stato.value === 'active')
const scopeLabel = computed(() => {
    const ambito = talosMemoryScope(item.value ?? {})
    return tTesto(ambito.key, ambito.params)
})
const modified = computed(() => talosMemoryDate(item.value?.updated_at, locale.value, true))

/**
 * Da dove viene il testo, detto per come sta scritto nella riga.
 *
 * `user-direct` è l'unica provenienza che si può chiamare «fornito
 * dall'utente». `derived` ed `external` vogliono dire che il testo viene da
 * fuori — una pagina, un documento, un'altra app — anche quando è stato il
 * modello a riscriverlo, ed è esattamente il caso in cui dirlo serve.
 */
const originLabel = computed(() => t(
    item.value?.content_origin === 'user-direct' ? 'memory.originUser' : 'memory.originExternal',
))

/** La frase sotto l'interruttore: descrive, non nomina. Può cambiare. */
const toggleBody = computed(() => {
    if (stato.value === 'review' && !reviewKind.value) return t('memory.toggleReview')
    if (!attiva.value) return t('memory.toggleOff')
    return t(item.value?.scope_type === 'session' ? 'memory.sessionUseHint' : 'memory.chatUseHint')
})

async function showConfirmation(show: boolean): Promise<void> {
    confirming.value = show
    error.value = null
    await nextTick()
    const target = show ? cancelButton : deleteButton
    target.value?.focus()
}

function describeError(cause: unknown): string {
    return cause instanceof Error && cause.message ? cause.message : String(cause)
}

async function load(): Promise<void> {
    try {
        const all = await controller.memories.list()
        item.value = all.find((entry) => entry.id === id.value) ?? null
    } catch (cause) {
        error.value = describeError(cause)
    } finally {
        loading.value = false
    }
}

onMounted(load)

/**
 * Accendere e spegnere.
 *
 * Si riscrive con la riga TORNATA dal deposito, non con una copia modificata a
 * mano: è l'unica che sa davvero cos'è successo. Se la scrittura fallisce,
 * l'interruttore resta dov'era e l'errore lo dice — un controllo che si
 * capovolge comunque avrebbe dichiarato una cosa che non è avvenuta.
 */
async function toggle(): Promise<void> {
    const current = item.value
    if (!current || busy.value) return
    busy.value = true
    error.value = null
    try {
        item.value = await controller.memories.setStatus(current.id, attiva.value ? 'disabled' : 'active')
    } catch (cause) {
        error.value = describeError(cause)
    } finally {
        busy.value = false
    }
}

function edit(): void {
    void router.push({ name: 'memory-edit', params: { id: id.value } })
}

async function exportText(): Promise<void> {
    const current = item.value
    if (!current) return
    try {
        const outcome = await exportTalosMemoryText(current, t('memory.exportText'))
        // Il foglio di Android l'ha già visto: ridirglielo sarebbe rumore. Il
        // ripiego invece va detto, perché è successo qualcosa di diverso da
        // quello che il pulsante prometteva.
        if (outcome !== 'copied') return
        talosNotify({
            key: `memory:exported:${current.id}`,
            channel: 'jobs',
            weight: 'notable',
            // N0, D-N0-8: il gesto è della persona ⇒ toast sì, campanella e tendina no
            origin: 'person',
            title: t('memory.exportCopied'),
            body: current.title,
            at: Date.now(),
        })
    } catch {
        error.value = t('memory.exportFailed')
    }
}

/**
 * Dopo aver cancellato si torna all'elenco, non si resta su una pagina vuota.
 *
 * `replace` e non `push`: la memoria non c'è più, e lasciarla nella cronologia
 * vuol dire che Indietro riporta a una pagina che non può esistere.
 */
async function remove(): Promise<void> {
    const current = item.value
    if (!current) return
    try {
        await controller.memories.remove(current.id)
        await router.replace({ name: 'memory' })
    } catch (cause) {
        error.value = describeError(cause)
    }
}

/** U-14 — l'onda che parte dal dito, sulle azioni di questa pagina. */
const onda = useTalosTouchWave()
// Owner 2026-09-14: scorrendo, il titolo si ripiega nella barra del foglio.
useTalosSheetTitle(() => item.value?.title)
</script>

<template>
    <div data-testid="talos-memory-item" class="memory-detail">
        <p v-if="loading" role="status" class="memory-loading">{{ t('common.loading') }}</p>
        <template v-else>
            <header class="memory-top">
                <button
                    type="button"
                    data-testid="talos-memory-item-back"
                    class="memory-link talos-pressable talos-wave-host"
                    @click="router.push({ name: 'memory' })"
                    @pointerdown="onda.onPointerDown"
                >
                    <ArrowLeft aria-hidden="true" />
                    {{ t('navigation.memory') }}
                </button>
                <button
                    v-if="item"
                    type="button"
                    data-testid="talos-memory-item-edit"
                    :aria-label="t('memory.editTitle')"
                    class="memory-link talos-pressable talos-wave-host"
                    @click="edit"
                    @pointerdown="onda.onPointerDown"
                >
                    <SquarePen aria-hidden="true" />
                </button>
            </header>
            <p v-if="!item && !error" data-testid="talos-memory-item-missing" role="status" class="memory-loading">
                {{ t('memory.itemMissing') }}
            </p>
            <article v-if="item" :data-memory-state="stato" :data-memory-kind="item.kind" class="memory-paper">
                <header class="memory-summary">
                    <span class="memory-emblem" data-testid="talos-memory-item-emblem">
                        <component :is="kindIcon" aria-hidden="true" />
                    </span>
                    <div>
                        {{ kindLabel }}
                        <small>{{ modified }}</small>
                    </div>
                    <TalosMobileMemoryState :state="stato" :review-kind="reviewKind" test-id="talos-memory-item-state" />
                </header>
                <h1 data-talos-sheet-title>{{ item.title }}</h1>
                <p data-testid="talos-memory-item-quote" class="memory-prose">{{ item.content }}</p>
                <p v-if="reviewKind" class="memory-warning">
                    <Info aria-hidden="true" />
                    <span>{{ t('memory.reviewHint') }}</span>
                </p>
                <dl class="memory-facts">
                    <div>
                        <dt>{{ t('memory.scopeLabel') }}</dt>
                        <dd>
                            <component
                                :is="item.scope_type === 'project' ? Folder : item.scope_type === 'session' ? MessageCircle : Globe"
                                aria-hidden="true"
                            />
                            <span>{{ scopeLabel }}</span>
                        </dd>
                    </div>
                    <div>
                        <dt>{{ t('memory.originLabel') }}</dt>
                        <dd data-testid="talos-memory-item-origin" :title="t('memory.explanation')">
                            <component :is="item.content_origin === 'user-direct' ? UserRound : FileText" aria-hidden="true" />
                            <span>{{ originLabel }}</span>
                        </dd>
                    </div>
                </dl>
                <div class="memory-use">
                    <div>
                        <strong>{{ t(reviewKind ? 'memory.chatUse' : 'memory.toggleTitle') }}</strong>
                        <p :id="usageId">{{ toggleBody }}</p>
                    </div>
                    <TalosThemedSwitch
                        :model-value="attiva"
                        :disabled="busy"
                        :aria-label="tTesto(reviewKind ? 'memory.chatUseNamed' : 'memory.toggleNamed', { title: item.title })"
                        :aria-describedby="usageId"
                        test-id="talos-memory-item-toggle"
                        @update:model-value="toggle"
                    />
                </div>
            </article>
            <p v-if="error" role="alert" data-testid="talos-memory-item-error" class="memory-error">{{ error }}</p>
            <template v-if="item">
                <div v-if="!confirming" class="memory-bottom">
                    <button
                        type="button"
                        data-testid="talos-memory-item-export"
                        class="memory-link talos-pressable talos-wave-host"
                        @click="exportText"
                        @pointerdown="onda.onPointerDown"
                    >
                        <Download aria-hidden="true" />{{ t('memory.exportText') }}
                    </button>
                    <button
                        ref="deleteButton"
                        type="button"
                        data-testid="talos-memory-item-delete"
                        :aria-label="tTesto('memory.deleteNamed', { title: item.title })"
                        class="memory-link memory-delete talos-pressable talos-wave-host"
                        @click="showConfirmation(true)"
                        @pointerdown="onda.onPointerDown"
                    >
                        <Trash2 aria-hidden="true" />{{ t('common.delete') }}
                    </button>
                </div>
                <section v-else :aria-labelledby="confirmId" class="memory-confirm" @keydown.esc.stop="showConfirmation(false)">
                    <h2 :id="confirmId">{{ t('memory.deleteTitle') }}</h2>
                    <p>{{ tTesto('memory.deleteDescription', { title: item.title }) }}</p>
                    <div class="memory-buttons">
                        <button
                            ref="cancelButton"
                            type="button"
                            data-testid="talos-memory-item-delete-cancel"
                            class="talos-pressable rounded-xl border border-[var(--talos-border)]"
                            @click="showConfirmation(false)"
                        >
                            {{ t('common.cancel') }}
                        </button>
                        <Button
                            type="button"
                            variant="destructive"
                            data-testid="talos-memory-item-delete-confirm"
                            :class="TALOS_DANGER_ACTION_CLASS"
                            :aria-label="tTesto('memory.deleteNamed', { title: item.title })"
                            @click="remove"
                        >
                            <Trash2 aria-hidden="true" />{{ t('common.delete') }}
                        </Button>
                    </div>
                </section>
                <p class="memory-privacy">
                    <ShieldCheck aria-hidden="true" />
                    <span>{{ t('memory.privacyNote') }}</span>
                </p>
            </template>
        </template>
    </div>
</template>
