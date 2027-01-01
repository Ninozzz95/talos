<script setup lang="ts">
import { FileText, Link2 } from '@lucide/vue'
import { computed } from 'vue'
import { useTalosI18n } from '@/i18n'
import type { TalosSavedLinkRow } from '@/lib/vaultLibrary'
import type { TalosLocalVaultFile } from '@/repositories/chatRepository'

const props = defineProps<{
    files: readonly TalosLocalVaultFile[]
    links: readonly TalosSavedLinkRow[]
}>()
const { t } = useTalosI18n()

// A search or the current page can hide siblings of the link that opened this dialog.
// Use the Library's canonical URL associations, never the filename or a filtered list.
const copies = computed(() => {
    const byId = new Map<string, TalosSavedLinkRow[]>()
    for (const file of props.files) byId.set(file.id, [])
    for (const link of props.links) byId.get(link.fileId)?.push(link)
    return props.files.map(file => ({ file, links: byId.get(file.id) ?? [] }))
})
const hasLinks = computed(() => copies.value.some(copy => copy.links.length > 0))
</script>

<template>
    <div data-testid="talos-library-removal-summary" class="grid min-w-0 gap-3 wrap-anywhere">
        <section
            v-for="copy in copies"
            :key="copy.file.id"
            class="min-w-0 rounded-2xl border border-[var(--talos-border)] bg-[var(--talos-panel)] px-4 py-3"
        >
            <h3 class="flex items-start gap-2 text-sm font-semibold">
                <FileText class="mt-0.5 size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
                <bdi>{{ copy.file.display_name }}</bdi>
            </h3>
            <template v-if="copy.links.length">
                <p class="mt-2 mb-1 text-xs text-[var(--talos-muted)]">
                    {{ t('library.copyLinkCount', { count: copy.links.length }) }}
                </p>
                <ul role="list">
                    <li v-for="link in copy.links" :key="link.url"
                        class="flex items-start gap-2 border-t border-[var(--talos-border)] py-2.5 last:pb-0">
                        <Link2 class="mt-0.5 size-4 shrink-0 text-[var(--talos-muted)]" aria-hidden="true" />
                        <div class="min-w-0">
                            <bdi class="block text-sm font-medium">{{ link.title }}</bdi>
                            <bdi class="mt-1 block font-mono text-xs leading-relaxed text-[var(--talos-muted)]" dir="ltr">{{ link.url }}</bdi>
                        </div>
                    </li>
                </ul>
            </template>
        </section>
        <p v-if="hasLinks" class="text-sm leading-normal text-[var(--talos-muted)]">{{ t('library.webUnchanged') }}</p>
    </div>
</template>
