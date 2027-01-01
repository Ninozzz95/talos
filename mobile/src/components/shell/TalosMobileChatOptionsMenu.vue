<script setup lang="ts">
import { inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { routeLocationKey } from 'vue-router'
import { useTalosTemporaryExit } from '@/composables/useTalosTemporaryExit'
import { Check, Download, EllipsisVertical, FoldVertical, Ghost, Images, MessageSquarePlus, Pencil, Trash2, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import TalosMobileConfirmDialog from '@/components/shell/TalosMobileConfirmDialog.vue'
import TalosMobileDeleteChatDialog from '@/components/shell/TalosMobileDeleteChatDialog.vue'
import type { TalosSessionCleanupPlan } from '@/lib/chat/sessionCleanup'
import { useTalosOverlayBack } from '@/composables/useTalosOverlayBack'
import { talosDaIntitolare } from '@/stores/chat'

/**
 * The 3-dot chat-options menu (New / Rename / Export / Delete on the ACTIVE
 * chat) + its device-proven confirm dialogs. Extracted so the immersive chrome
 * AND the classic header (owner 2026-07-24: "i 3 puntini anche nell'header
 * versione non immersive") share ONE implementation.
 */
const props = withDefaults(defineProps<{
    activeTitle: string
    busy: boolean
    /** Pill styling on the immersive chrome; plain ghost in the solid header. */
    pill?: boolean
    /** The chat being shown is incognito, so the switch reads the other way. */
    incognito?: boolean
    /**
     * This chat has nothing in it yet, so incognito may be offered.
     *
     * Owner 2026-07-31: «la possibilità di aprire una nuova chat in incognito
     * quando sei in una normale, dai puntini in alto a destra, deve sparire. La
     * lasciamo esclusivamente quando si inizia una nuova chat». The entry always
     * opened a NEW chat, so it was never destructive — but it read as an offer
     * to make THIS conversation anonymous, and sat one tap away in every chat.
     *
     * Required, with no default, so the compiler makes every shell answer the
     * question. A default would let a shell forget and silently keep offering
     * it, which is the exact defect being removed.
     */
    canGoIncognito: boolean
    /**
     * False before a chat exists — sessions are created lazily, so this is the
     * state of a fresh install and of "deleted the last chat". The entry used to
     * render anyway and do nothing at all when tapped.
     */
    canOpenMedia?: boolean
    /** What this chat would take from the Library (owner 2026-07-26). */
    cleanupPlan?: TalosSessionCleanupPlan
    /** ⭐⭐ P4-ter passo 2 — la chat ha una conversazione da riassumere: solo allora «Compatta ora». */
    canCompact?: boolean
}>(), {
    canCompact: false,
    incognito: false,
    pill: false,
    canOpenMedia: true,
    // Empty means "nothing to offer": the checkbox stays hidden, which is the
    // right behaviour for a surface that has not wired the plan yet.
    cleanupPlan: () => ({ documents: [], sources: [] }),
})

const emit = defineEmits<{
    newChat: []
    temporaryChat: []
    normalMode: []
    rename: [title: string]
    delete: [{ deleteMedia: boolean }]
    export: []
    /** Owner 2026-07-26: this chat's media gallery. */
    media: []
    /** ⭐⭐ P4-ter passo 2 — «Compatta ora». ⛔ Decisione 153 dell'owner (04/11/2026): parte al primo tocco, nessuna finestra di conferma. */
    compact: []
}>()

const optionsOpen = ref(false)
const requestExit = useTalosTemporaryExit(true)
const renameOpen = ref(false)
const deleteOpen = ref(false)
/**
 * WHICH exit is waiting on the question — because more than one destroys the
 * conversation. Found by an adversarial review 2026-07-31: the guard covered
 * «Modalità normale» while «Nuova chat», one row above in the same menu, threw
 * the incognito conversation away just as permanently and said nothing.
 */
const pendingExit = ref<'normalMode' | 'newChat' | null>(null)

function leave(exit: 'normalMode' | 'newChat'): void {
    if (props.busy) return
    optionsOpen.value = false
    if (exit === 'newChat') emit('newChat')
    else emit('normalMode')
}

function requestLeave(exit: 'normalMode' | 'newChat'): void {
    // The shell can also see an unsent draft. Keep the menu in place until the decision.
    if (props.incognito && requestExit) {
        requestExit({ kind: exit === 'newChat' ? 'new' : 'normal' }, () => leave(exit))
        return
    }
    // Standalone headers keep their existing message-based confirmation.
    if (props.incognito && !props.canGoIncognito) {
        optionsOpen.value = false
        pendingExit.value = exit
    } else leave(exit)
}

function pressSwitch(): void {
    if (props.incognito) return requestLeave('normalMode')
    optionsOpen.value = false
    emit('temporaryChat')
}

function pressNewChat(): void {
    requestLeave('newChat')
}

function confirmExit(): void {
    const exit = pendingExit.value
    pendingExit.value = null
    if (exit) leave(exit)
}
/*
 * Collaudo 0.1.53, giro 285 (foto 07, 10, 12, 14, 16): il menu restava aperto toccando fuori, passando alle
 * Impostazioni e tornando, e sotto il foglio «What do you want to do?». Lo sfondo `fixed inset-0` non poteva
 * riceverlo: la capsula della testata ha `backdrop-blur`, e un `backdrop-filter` fa da riquadro ai figli `fixed`,
 * quindi lo sfondo copriva la capsula e non lo schermo. Ora il menu si chiude da sé: a un tocco fuori (che apre
 * anche gli altri fogli), al cambio di pagina e con Indietro di Android. menuDellaChatSiChiude.test.ts
 */
const radice = ref<HTMLElement | null>(null)
const chiudi = (): void => { optionsOpen.value = false }
function chiudiSeFuori(evento: Event): void {
    if (evento.target instanceof Node && radice.value?.contains(evento.target)) return
    if (evento.target instanceof Element && evento.target.closest('[data-testid="talos-temporary-exit"]')) return
    chiudi()
}
watch(optionsOpen, (aperto) => {
    if (aperto) document.addEventListener('pointerdown', chiudiSeFuori, true)
    else document.removeEventListener('pointerdown', chiudiSeFuori, true)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', chiudiSeFuori, true))
const rotta = inject(routeLocationKey, null)
if (rotta) watch(() => rotta.fullPath, chiudi)
useTalosOverlayBack(chiudi, () => optionsOpen.value)

const renameValue = ref('')
const renameInput = ref<HTMLInputElement | null>(null)
const optionsMenu = ref<HTMLElement | null>(null)

function focusAction(key: string): void {
    const items = Array.from(optionsMenu.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])
    if (!items.length) return
    const index = items.findIndex((item) => item === document.activeElement)
    const next = key === 'Home' ? 0
        : key === 'End' ? items.length - 1
        : key === 'ArrowUp' && index < 0 ? items.length - 1
        : (index + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
    items[next]?.focus()
}

function menuKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
        event.preventDefault()
        chiudi()
        radice.value?.querySelector<HTMLElement>('[aria-haspopup="menu"]')?.focus()
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        focusAction(event.key)
    }
}

async function toggleOptions(): Promise<void> {
    optionsOpen.value = !optionsOpen.value
    if (optionsOpen.value) {
        await nextTick()
        // New chat may be disabled while a session action is pending.
        focusAction('Home')
    }
}

async function openRename(): Promise<void> {
    optionsOpen.value = false
    renameValue.value = props.activeTitle
    renameOpen.value = true
    await nextTick()
    renameInput.value?.select()
}

function submitRename(): void {
    const title = renameValue.value.trim()
    if (!title || props.busy) return
    emit('rename', title)
    renameOpen.value = false
}

function confirmDelete(choice: { deleteMedia: boolean }): void {
    // The dialog stays up and spins; it emits `close` once `busy` falls back,
    // so the user sees the deletion happen instead of a list that has not
    // changed yet.
    emit('delete', choice)
}
</script>

<template>
    <div ref="radice" class="relative pointer-events-auto" @keydown.escape="optionsOpen = false">
        <Button
            type="button"
            size="icon-lg"
            variant="ghost"
            :aria-label="$t('chat.chatOptions')"
            aria-haspopup="menu"
            :aria-expanded="optionsOpen"
            class="talos-pressable min-h-touch min-w-touch"
            :class="pill ? 'rounded-full border border-[var(--talos-border)]/60 bg-[var(--talos-card)]/85 backdrop-blur' : ''"
            @click="toggleOptions"
        >
            <EllipsisVertical aria-hidden="true" />
        </Button>
        <Transition
            enter-active-class="transition duration-[var(--talos-motion-duration-control,150ms)] ease-out motion-reduce:transition-none"
            enter-from-class="opacity-0 scale-95"
            enter-to-class="opacity-100 scale-100"
            leave-active-class="transition duration-[var(--talos-motion-duration-control,100ms)] ease-in motion-reduce:transition-none"
            leave-from-class="opacity-100 scale-100"
            leave-to-class="opacity-0 scale-95"
        >
            <div
                v-if="optionsOpen"
                ref="optionsMenu"
                data-testid="talos-chat-options-menu"
                role="menu"
                :aria-label="$t('chat.chatOptions')"
                class="chat-actions absolute right-0 top-full z-30 mt-1 origin-top-right overflow-y-auto overscroll-contain rounded-[var(--talos-radius-card)] border border-[var(--talos-border)] bg-[var(--talos-card)] p-1.5 shadow-lg"
                @keydown="menuKey"
            >
                <div data-testid="talos-chat-options-title" class="wrap-anywhere border-b border-[var(--talos-border)] px-3 py-2 text-xs font-medium text-[var(--talos-muted)]">
                    {{ talosDaIntitolare(activeTitle) ? $t('chat.newChat') : activeTitle.trim() }}
                </div>
                <!--
                    Owner 2026-07-31: a press that lands while another session
                    action is still running is DROPPED, silently, by the shell
                    guard — no toast, no spinner, nothing. That reads exactly
                    like "premo e non succede niente". It says so now instead.
                -->
                <button type="button" role="menuitem" data-testid="talos-chat-options-new" :disabled="props.busy" class="talos-pressable" @click="pressNewChat">
                    <MessageSquarePlus class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" /> {{ $t('chat.newChat') }}
                </button>
                <!--
                    F-14. Beside New chat, because it is the same act with one
                    thing taken away — not a mode hidden in settings that you
                    have to remember to turn off again.
                -->
                <!--
                    Owner 2026-07-31: one switch that reflects the state, not
                    two buttons that ignore each other. In an ordinary chat it
                    opens incognito; inside incognito it reads "Modalità
                    normale" and takes you out. Pressing it always changes what
                    it says, which is the whole of what a switch owes you.
                -->
                <button v-if="incognito || props.canGoIncognito" type="button" role="menuitem" data-testid="talos-chat-options-temporary" :disabled="props.busy" class="talos-pressable" @click="pressSwitch">
                    <Ghost class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
                    {{ incognito ? $t('chat.normalMode') : $t('chat.temporaryChat') }}
                </button>
                <!-- Collaudo 0.1.53, giro 285 (foto 07): nella chat vuota Rinomina, Esporta ed Elimina parlavano di una
                     chat che non c'è ancora. `canGoIncognito` è vero proprio finché la chat non ha niente. -->
                <button v-if="!props.canGoIncognito" type="button" role="menuitem" data-testid="talos-chat-options-rename" class="talos-pressable" @click="openRename">
                    <Pencil class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" /> {{ $t('chat.renameChat') }}
                </button>
                <button v-if="props.canCompact" type="button" role="menuitem" data-testid="talos-chat-options-compact" :disabled="props.busy" class="talos-pressable" @click="optionsOpen = false; emit('compact')">
                    <FoldVertical class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" /> {{ $t('chat.compaction.menuItem') }}
                </button>
                <!-- Owner 2026-07-26: reachable from the menu in BOTH header
                     modes. Tapping the title only works in the solid header —
                     the immersive chrome renders no title at all, and it is the
                     default, so the menu is the entry that always exists. -->
                <button v-if="props.canOpenMedia" type="button" role="menuitem" data-testid="talos-chat-options-media" class="talos-pressable" @click="optionsOpen = false; emit('media')">
                    <Images class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" /> {{ $t('library.thisChat') }}
                </button>
                <button v-if="!props.canGoIncognito" type="button" role="menuitem" data-testid="talos-chat-options-export" class="talos-pressable" @click="optionsOpen = false; emit('export')">
                    <Download class="size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" /> {{ $t('chat.exportChat') }}
                </button>
                <div v-if="!props.canGoIncognito" role="separator" class="my-1 h-px bg-[var(--talos-border)]" />
                <button v-if="!props.canGoIncognito" type="button" role="menuitem" data-testid="talos-chat-options-delete" class="talos-pressable delete-chat" @click="optionsOpen = false; deleteOpen = true">
                    <Trash2 class="size-4 shrink-0" aria-hidden="true" /> {{ $t('chat.deleteChat') }}
                </button>
            </div>
        </Transition>

        <TalosMobileConfirmDialog
            v-if="renameOpen"
            :title="$t('chat.renameChat')"
            :description="$t('chat.renameDescription')"
            @close="renameOpen = false"
        >
            <input
                ref="renameInput"
                v-model="renameValue"
                :aria-label="$t('chat.chatName')"
                class="min-h-touch w-full rounded-md border border-[var(--talos-border)] bg-[var(--talos-input,var(--talos-background))] px-3 text-sm text-[var(--talos-text)] outline-none focus:border-[var(--talos-accent)]"
                @keydown.enter.prevent="submitRename"
            >
            <template #footer>
                <Button type="button" variant="ghost" @click="renameOpen = false"><X class="size-4" aria-hidden="true" /> {{ $t('common.cancel') }}</Button>
                <Button type="button" :disabled="!renameValue.trim() || props.busy" @click="submitRename">
                    <Check class="size-4" aria-hidden="true" /> {{ $t('common.save') }}
                </Button>
            </template>
        </TalosMobileConfirmDialog>

        <TalosMobileConfirmDialog
            v-if="pendingExit"
            :title="$t('chat.exitTemporaryTitle')"
            :description="$t('chat.exitMessages')"
            @close="pendingExit = null"
        >
            <template #footer>
                <!-- 44px, on the one gate protecting an unrecoverable
                     conversation: the shared Button defaults to 32. -->
                <Button type="button" variant="ghost" class="min-h-12" @click="pendingExit = null">
                    <X class="size-4" aria-hidden="true" /> {{ $t('chat.exitStay') }}
                </Button>
                <Button
                    type="button"
                    data-testid="talos-leave-incognito-confirm"
                    class="min-h-12"
                    :disabled="props.busy"
                    @click="confirmExit"
                >
                    <Ghost class="size-4" aria-hidden="true" /> {{ $t('chat.leaveIncognitoConfirm') }}
                </Button>
            </template>
        </TalosMobileConfirmDialog>

        <TalosMobileDeleteChatDialog
            v-if="deleteOpen"
            :title="props.activeTitle"
            :plan="props.cleanupPlan"
            :busy="props.busy"
            @close="deleteOpen = false"
            @confirm="confirmDelete"
        />
    </div>
</template>

<style scoped>
.chat-actions {
    width: min(16.5rem, calc(100vw - 2rem));
    max-height: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 6rem);
}
.chat-actions button {
    display: flex;
    align-items: center;
    gap: var(--talos-space-control);
    width: 100%;
    min-height: var(--talos-touch-target);
    padding: .5rem .75rem;
    border-radius: var(--talos-radius-control);
    font-size: var(--text-sm);
    color: var(--talos-text);
    text-align: left;
    overflow-wrap: anywhere;
}
.chat-actions button:disabled { opacity: .5; }
.chat-actions button:enabled:not(.delete-chat):hover { background: var(--talos-active); }
.chat-actions button.delete-chat {
    background: var(--talos-danger-soft);
    color: var(--talos-danger);
}
</style>
