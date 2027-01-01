<script setup lang="ts">
/**
 * A saved link as a list row.
 *
 * The root is a `div` with `role="listitem"`, not an `li`: owner 2026-07-30
 * asked for files and links in ONE list, and a file row is not an `li` — an `li`
 * among divs, or a div inside a `ul`, is invalid either way. The role carries
 * the meaning to assistive tech, which is what the element was for.
 *
 * Two shapes, chosen by whoever mounts it. With `actions` (the Library, owner
 * 14/09/2026) the page in the browser is one entry of the ⋯ menu, next to
 * attach, save and delete — the same menu a file has. Without them (a chat's
 * media panel) the browser keeps its own button, as before.
 *
 * (The explanation lives here rather than above the root element because a
 * comment there makes this a multi-root component, and a fragment has no
 * attributes of its own — which is exactly how LINK-PARITY-01 caught it.)
 */
import { useId } from 'vue'
import { ExternalLink, Globe } from '@lucide/vue'
import TalosRowActions, { type TalosRowAction } from '@/components/talos/ui/TalosRowActions.vue'
import type { TalosSavedLinkRow } from '@/lib/vaultLibrary'

withDefaults(defineProps<{
    row: TalosSavedLinkRow
    /** The date beside the host. The Library passes none (owner 14/09/2026). */
    savedAtLabel?: string | null
    copyTestId?: string
    browserTestId?: string
    /**
     * The site's own favicon, captured when the link was saved and read from
     * disk. Absent for anything saved before capture existed, for a dead site,
     * or for a phone that was offline — and absence must look deliberate, so
     * the Globe stays as the mark rather than a broken image.
     */
    faviconUrl?: string | null
    /** The chat it came from, when the Library is grouped by chat. */
    originLabel?: string | null
    /** Given, the row has a ⋯ menu instead of its own browser button. */
    actions?: readonly TalosRowAction[] | null
    actionsLabel?: string
}>(), {
    savedAtLabel: null,
    copyTestId: undefined,
    browserTestId: undefined,
    faviconUrl: null,
    originLabel: null,
    actions: null,
    actionsLabel: '',
})

const descriptionId = useId()
const emit = defineEmits<{
    openCopy: []
    openBrowser: []
    action: [action: string]
}>()
</script>

<template>
    <div
        role="listitem"
        data-talos-saved-link-row
        class="flex min-w-0 items-center border-b border-[var(--talos-border)] py-[11px] min-[501px]:py-[13px] [&_button[aria-haspopup=menu]_svg]:rotate-90 gap-2"
    >
        <button
            type="button"
            :data-testid="copyTestId"
            class="talos-pressable flex min-h-12 min-w-0 flex-1 items-center rounded-[13px] text-left gap-3 max-[370px]:gap-[9px] min-[850px]:gap-[17px] focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
            :aria-describedby="descriptionId"
            :aria-label="$t('library.openSavedCopyOf', { title: row.title })"
            @click="emit('openCopy')"
        >
            <span class="link-art flex size-[52px] shrink-0 items-center justify-center overflow-hidden rounded-[13px] max-[370px]:size-12 min-[850px]:h-[58px] min-[850px]:w-[62px]">
                <img
                    v-if="faviconUrl"
                    data-testid="talos-library-link-favicon"
                    :src="faviconUrl"
                    alt=""
                    class="size-6 rounded-sm object-contain"
                >
                <Globe v-else class="size-6" aria-hidden="true" />
            </span>
            <span class="flex-1 grid min-h-12 w-full min-w-0 content-center gap-1 text-left [overflow-wrap:anywhere] min-[850px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] min-[850px]:items-center min-[850px]:gap-x-5">
                <span class="line-clamp-2 text-sm font-semibold leading-[1.3] tracking-[-0.016em] text-[var(--talos-text)]">{{ row.title }}</span>
                <span :id="descriptionId" class="min-w-0 text-xs leading-[1.35] text-[var(--talos-muted)]">
                    {{ row.host }}
                    <template v-if="savedAtLabel"><span aria-hidden="true"> · </span>{{ savedAtLabel }}</template>
                    <template v-if="originLabel"><span aria-hidden="true"> · </span>{{ originLabel }}</template>
                </span>
            </span>
        </button>
        <TalosRowActions
            v-if="actions"
            :label="actionsLabel"
            :test-id="`talos-library-link-actions-${row.fileId}`"
            :items="actions"
            @select="(action) => emit('action', action)"
        />
        <button
            v-else
            type="button"
            :data-testid="browserTestId"
            class="talos-pressable flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-full text-[var(--talos-text)] focus-visible:ring-2 focus-visible:ring-[var(--talos-ring)]"
            :aria-label="$t('library.openHostInBrowser', { host: row.host })"
            @click="emit('openBrowser')"
        >
            <ExternalLink class="size-4" aria-hidden="true" />
        </button>
    </div>
</template>

<style scoped>
.link-art {
    color: #504688;
    background: linear-gradient(148deg, #fff3, transparent 58%, #24180611), #dcd8f0;
}
</style>
