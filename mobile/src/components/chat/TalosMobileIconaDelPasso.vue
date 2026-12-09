<script setup lang="ts">
import { computed } from 'vue'
import { FileText, Folder, Globe, Pencil, Search, SquareCheck, SquareTerminal } from '@lucide/vue'
import type { TalosPassoDelRiepilogo } from '@/lib/chat/riepilogoDeiPassi'
import { talosToolIconName } from '@/lib/tools/toolLabels'
import { TALOS_TOOL_ICONS } from '@/lib/tools/toolIcons'

/**
 * The sign of a step, the bozzetto's in the app's own icon set: 🌐 web → Globe, 📄 a new file → FileText, ✎ a changed file →
 * Pencil, ›_ a command → SquareTerminal, ☑ a plan → SquareCheck. Any other tool keeps the icon its row already had
 * (`TALOS_TOOL_ICONS`), except the Code's own reading tools, which that table does not know (`leggi`, `cerca`, `elenca`). Reasoning has no icon: the timeline draws it as a small dot.
 */
const ICONE_DEL_CODICE: Readonly<Record<string, typeof FileText>> = { leggi: FileText, cerca: Search, elenca: Folder }

const props = defineProps<{ passo: TalosPassoDelRiepilogo }>()

const icona = computed(() => {
    const passo = props.passo
    switch (passo.specie) {
        case 'web': return Globe
        case 'file': return passo.file?.creato ? FileText : Pencil
        case 'comando': return SquareTerminal
        case 'piano': return SquareCheck
        default: return ICONE_DEL_CODICE[passo.nome] ?? TALOS_TOOL_ICONS[talosToolIconName(passo.nome)]
    }
})
</script>

<template>
    <component :is="icona" class="talos-icona-del-passo" :data-icona="passo.specie" aria-hidden="true" />
</template>

<style scoped>
.talos-icona-del-passo {
    width: 0.875rem;
    height: 0.875rem;
}
</style>
