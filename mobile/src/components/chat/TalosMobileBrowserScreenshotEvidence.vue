<script setup lang="ts">
import { computed, ref } from 'vue'
import { Expand, ShieldCheck } from '@lucide/vue'
import type { TalosMobileBrowserActivityView } from '@/components/chat/mobileChatTypes'
import type { TalosMobileBrowserEvidenceArtifact } from '@/lib/browser/browserContracts'
import TalosMobileBrowserInteractiveFrame from '@/components/chat/TalosMobileBrowserInteractiveFrame.vue'

const props = defineProps<{
    activities: readonly TalosMobileBrowserActivityView[]
}>()

const frame = ref<InstanceType<typeof TalosMobileBrowserInteractiveFrame> | null>(null)
const artifacts = computed(() => {
    const unique = new Map<string, TalosMobileBrowserEvidenceArtifact>()
    for (const activity of props.activities) {
        for (const artifact of activity.evidence?.artifacts ?? []) {
            if (artifact.type !== 'screenshot' || !artifact.media_type.startsWith('image/') || !artifact.preview_uri) continue
            unique.set(artifact.id, artifact)
        }
    }
    return [...unique.values()].slice(-8)
})
// La posizione di ogni miniatura si riferisce alla galleria intera, anche oltre due acquisizioni.
const previews = computed(() => artifacts.value.slice(-2).map((artifact, index) => ({
    artifact,
    current: Math.max(0, artifacts.value.length - 2) + index + 1,
})))
</script>

<template>
    <figure v-if="artifacts.length" class="captures" data-testid="talos-mobile-browser-screenshot-evidence">
        <figcaption>
            <ShieldCheck class="size-4 shrink-0 text-[var(--talos-success)]" aria-hidden="true" />
            <span class="sr-only">{{ $t('browser.integrityVerifiedCapture') }}</span>
            <span>{{ artifacts.length === 1
                ? $t('browser.captureCountOne')
                : $t('browser.captureCountMany', { count: artifacts.length }) }}</span>
        </figcaption>
        <div class="capture-list">
            <button
                v-for="{ artifact, current } in previews"
                :key="artifact.id"
                type="button"
                :data-testid="`browser-evidence-open-${artifact.id}`"
                class="capture-preview"
                aria-haspopup="dialog"
                :aria-label="$t('browser.inspectCapture', { current, total: artifacts.length })"
                @click="frame?.openArtifact(artifact.id)"
            >
                <img
                    :src="artifact.preview_uri ?? undefined"
                    :data-browser-artifact-id="artifact.id"
                    :alt="$t('browser.screenshotPosition', { current, total: artifacts.length })"
                    class="aspect-[8/5] w-full max-w-full object-contain"
                    loading="lazy"
                >
                <span class="capture-action">
                    {{ $t('browser.inspect') }} {{ current }}
                    <Expand class="size-4 shrink-0" aria-hidden="true" />
                </span>
            </button>
        </div>
    </figure>

    <TalosMobileBrowserInteractiveFrame
        ref="frame"
        :artifacts="artifacts"
    />
</template>

<style scoped>
.captures { margin-top: 0.625rem; min-width: 0; border-top: 1px solid var(--talos-border); }
.captures figcaption, .capture-action { display: flex; align-items: center; gap: 0.5rem; }
.captures figcaption { padding-block: 0.625rem; color: var(--talos-muted); font-weight: 550; }
.capture-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 7rem), 1fr)); gap: 0.625rem; }
.capture-preview {
    overflow: hidden;
    min-width: 0;
    min-height: max(48px, var(--talos-touch-target, 3rem));
    border-radius: 0.75rem;
    border: 1px solid var(--talos-border);
    background: var(--talos-panel-soft, var(--talos-window-bg));
}
.capture-preview img { max-height: 15rem; }
.capture-preview:focus-visible { outline: 2px solid var(--talos-ring); outline-offset: 2px; }
.capture-action {
    padding: 0.5rem 0.625rem;
    justify-content: space-between;
    text-align: start;
    font-weight: 550;
    overflow-wrap: anywhere;
}
</style>
