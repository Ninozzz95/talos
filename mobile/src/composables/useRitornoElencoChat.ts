import { nextTick, onMounted, type Ref } from 'vue'
import type { TalosFacetteChat, TalosFiltroStatoChat, TalosOrdineChat } from '@/lib/chat/filtriElencoChat'

/*
 * Coming back from a chat finds the list as it was left: search, status tab, options, order and position (seen on the Pad,
 * 27/12: the screen is unmounted when a chat opens, so everything went back to «All»). Only in memory, and only once: the
 * snapshot is taken when a chat is opened FROM the list and dropped at the first return.
 */
interface StatoElencoChat {
    query: string
    scheda: TalosFiltroStatoChat
    facette: TalosFacetteChat
    ordine: TalosOrdineChat
    scorrimento: number
}
interface FontiElencoChat {
    query: Ref<string>
    scheda: Ref<TalosFiltroStatoChat>
    facette: Ref<TalosFacetteChat>
    ordine: Ref<TalosOrdineChat>
    radice: Ref<HTMLElement | null>
}

let lasciato: StatoElencoChat | null = null

export function useRitornoElencoChat(fonti: FontiElencoChat, attivo: () => boolean): { ricorda: () => void } {
    const contenitore = (): HTMLElement | null => fonti.radice.value?.closest('main') ?? null
    const ritorno = attivo() ? lasciato : null
    if (attivo()) lasciato = null
    if (ritorno) {
        fonti.query.value = ritorno.query
        fonti.scheda.value = ritorno.scheda
        fonti.facette.value = { ...ritorno.facette }
        fonti.ordine.value = ritorno.ordine
        onMounted(async () => {
            await nextTick()
            const main = contenitore()
            if (main) main.scrollTop = ritorno.scorrimento
        })
    }
    return {
        ricorda() {
            lasciato = {
                query: fonti.query.value,
                scheda: fonti.scheda.value,
                facette: { ...fonti.facette.value },
                ordine: fonti.ordine.value,
                scorrimento: contenitore()?.scrollTop ?? 0,
            }
        },
    }
}
