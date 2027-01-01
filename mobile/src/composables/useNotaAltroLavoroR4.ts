/**
 * Riga 316, P5: la nota «Dopo questa richiesta TALOS ha continuato a lavorare» sulla carta di un permesso, uguale per la carta di casa e
 * per quella delle automazioni. La nota viene dall'evento (`voce.altroLavoro`) o dal rifiuto `APPROVAL_WORLD_CHANGED` di un sì dato senza.
 */
import { computed, ref } from 'vue'
import type { VoceApprovazioneR4 } from '@/lib/harness/r4/approvazioneChiave'
import type { SceltaApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'

export function useNotaAltroLavoroR4(voce: () => VoceApprovazioneR4) {
    /** La richiesta del sì rifiutato: se il componente passa a un'altra carta, la nota non la segue. */
    const rifiutato = ref<string | null>(null)
    const nota = computed(() => !voce().esito && (voce().altroLavoro === true || rifiutato.value === voce().requestId))
    return {
        nota,
        /**
         * TALOS è andato avanti: restano il sì per una volta e il no, come sulla carta del PC. Un «per questa sessione» cambierebbe i
         * permessi, e un cambio di permessi fa decadere la carta sotto le dita; una cartella intera il nucleo la rifiuta sempre.
         */
        soloUnaVolta: computed(() => voce().superato === true || nota.value),
        /** Da leggere AL TOCCO: vero solo per un sì dato con la nota già a schermo. Il no non lo porta mai. */
        visto: (scelta: SceltaApprovazioneR4): boolean => scelta !== 'nega' && nota.value,
        /** Il nucleo ha rifiutato il sì: vero se la nota basta a spiegarlo. Se la conferma c'era già, serve l'avviso di sempre. */
        spiegaIlRifiuto(mondoCambiato: boolean | undefined, giaVisto: boolean): boolean {
            if (!mondoCambiato) return false
            rifiutato.value = voce().requestId
            return nota.value && !giaVisto
        },
    }
}
