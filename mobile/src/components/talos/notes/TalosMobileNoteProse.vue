<script setup lang="ts">
/**
 * Una nota, letta come prosa invece che come un blocco di testo.
 *
 * ## Che cosa fa, e cosa NON fa
 *
 * Riconosce quattro forme — titolo interno, citazione, punto elenco,
 * paragrafo — e le disegna diverse. Non è un renderer Markdown: una nota è
 * contenuto NON ATTENDIBILE (`trust_level: 'untrusted'`), e un renderer vero
 * porterebbe con sé link, immagini e HTML, cioè tre modi perché una nota faccia
 * qualcosa invece di dire qualcosa. Qui il testo resta testo: l'unica cosa che
 * cambia è come è impaginato.
 *
 * Il riconoscimento sta in `noteShape.ts`, non qui, perché la stessa risposta
 * serve anche alla riga dell'elenco e al conteggio delle spunte.
 *
 * ## Le due densità
 *
 * `preview` è la scheda: caratteri piccoli, la citazione appena più grande del
 * resto perché è la cosa che si è voluta ricordare. `full` è la pagina: corpo
 * più largo, interlinea alta, e la citazione diventa l'elemento più grande
 * della pagina dopo il titolo. È lo stesso salto del mockup
 * (`.p-full-prose blockquote` a `--text-xl`).
 */
import type { TalosNoteBlock } from '@/components/talos/notes/noteShape'

const props = withDefaults(defineProps<{
    blocks: readonly TalosNoteBlock[]
    variant?: 'preview' | 'full'
}>(), { variant: 'preview' })
</script>

<template>
    <div data-testid="talos-note-prose" class="note-prose" :data-variant="props.variant">
        <template v-for="(block, index) in props.blocks" :key="index">
            <component
                :is="props.variant === 'full' ? 'h2' : 'span'"
                v-if="block.kind === 'heading'"
                class="note-heading"
            >{{ block.text }}</component>
            <blockquote v-else-if="block.kind === 'quote'">{{ block.text }}</blockquote>
            <p v-else-if="block.kind === 'bullet'" class="note-bullet">{{ block.text }}</p>
            <p v-else-if="block.kind === 'paragraph'">{{ block.text }}</p>
            <span v-else aria-hidden="true" class="note-gap" />
        </template>
    </div>
</template>
