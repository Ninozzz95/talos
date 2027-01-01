import type { TalosPreparata } from '@/lib/tools/azioniTalos/altreAzioni'
import type { TalosPrestitoDellaChat } from '@/lib/tools/azioniTalos/fonti'

export { elenco, errore, fatto, gia, manca, riportaTesto, type TalosPreparata } from '@/lib/tools/azioniTalos/altreAzioni'

export interface TalosChiamata {
    readonly name: string
    readonly target: string | undefined
    /** `value` già ripulito. */
    readonly testo: string
}

/** Ciò che i gruppi del secondo blocco chiedono a `fonti.ts` invece di rifarlo. */
export interface TalosAiutiSecondo {
    readonly prestito: TalosPrestitoDellaChat
    /** La chat della risposta è quella che la persona guarda. */
    aSchermo(): boolean
    /** I modelli scaricati, con lo stesso id e lo stesso nome di `model.list`, e il loro file. */
    modelli(): Promise<readonly { readonly id: string, readonly nome: string, readonly path: string, readonly inUso: boolean }[]>
}

/** `null` = l'azione non è di questo gruppo. Non tocca niente: esegue solo `esegui`. */
export type TalosGruppo = (chiamata: TalosChiamata, aiuti: TalosAiutiSecondo) => Promise<TalosPreparata | null>
