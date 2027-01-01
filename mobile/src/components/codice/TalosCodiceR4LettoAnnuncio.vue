<script setup lang="ts">
/**
 * Riga 316, N1f-P4: il lettore di schermo sente che TALOS ha letto il messaggio, con le parole della pagina del PC. Sta fuori dalla lista
 * perché una regione viva deve esserci già prima del suo testo. Tace per ciò che è già successo (chat riaperta, storia rigiocata).
 */
import { nextTick, ref, watch } from 'vue'
import { useTalosI18n } from '@/i18n'
import type { TalosMobileMessageView } from '@/components/chat/mobileChatTypes'
import { parolaDellaCodaR4 } from '@/lib/harness/r4/codaR4'
import { TALOS_METADATA_LETTO, type VoceLettoR4 } from '@/lib/harness/r4/lettoChiave'

const props = defineProps<{ messaggi: readonly TalosMobileMessageView[] }>()
const { locale } = useTalosI18n()
const annuncio = ref('')

function ultimoLetto(): { id: string; voce: VoceLettoR4 } | null {
    for (let i = props.messaggi.length - 1; i >= 0; i--) {
        const voce = props.messaggi[i].metadata?.[TALOS_METADATA_LETTO] as VoceLettoR4 | undefined
        if (voce) return { id: props.messaggi[i].id, voce }
    }
    return null
}
let sentito = ultimoLetto()?.id
watch(() => props.messaggi, async () => {
    const letto = ultimoLetto()
    if (letto?.id === sentito) return
    sentito = letto?.id
    if (!letto?.voce.dalVivo) return
    annuncio.value = '' // la stessa frase, detta due volte di fila, si sente due volte
    await nextTick()
    const { quante } = letto.voce
    annuncio.value = quante === 1 ? parolaDellaCodaR4('queue.read.one', locale.value)
        : parolaDellaCodaR4('queue.read.many', locale.value).replace('{n}', String(quante))
})
</script>

<template>
    <p data-testid="talos-letto-annuncio" role="status" aria-live="polite" class="sr-only">{{ annuncio }}</p>
</template>
