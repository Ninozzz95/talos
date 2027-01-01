import { nomePulito } from '@/lib/tools/azioniTalos/scheda'
import type { TalosFontiAzioni } from '@/lib/tools/azioniTalos/azioni'
import type { TalosAiutiSecondo, TalosGruppo } from '@/lib/tools/azioniTalos/secondo/comune'

/** Un gruppo si carica solo quando una sua azione serve: qui, nel pezzo d'avvio e nelle ricerche non pesa. */
const GRUPPI: Readonly<Record<string, () => Promise<TalosGruppo>>> = {
    forge: async () => (await import('@/lib/tools/azioniTalos/secondo/forge')).preparaForge,
    task: async () => (await import('@/lib/tools/azioniTalos/secondo/attivita')).preparaAttivita,
    voice: async () => (await import('@/lib/tools/azioniTalos/secondo/voce')).preparaVoce,
    updates: async () => (await import('@/lib/tools/azioniTalos/secondo/aggiornamenti')).preparaAggiornamenti,
    download: async () => (await import('@/lib/tools/azioniTalos/secondo/scaricamenti')).preparaScaricamenti,
    chatgpt: async () => (await import('@/lib/tools/azioniTalos/secondo/accessi')).preparaAccessi,
    openrouter: async () => (await import('@/lib/tools/azioniTalos/secondo/accessi')).preparaAccessi,
    icon: async () => (await import('@/lib/tools/azioniTalos/secondo/accessi')).preparaAccessi,
    notification: async () => (await import('@/lib/tools/azioniTalos/secondo/avvisi')).preparaAvvisi,
}

/** Il gruppo di un'azione è la parola prima del punto. */
export const creaSecondoBlocco = (aiuti: TalosAiutiSecondo): NonNullable<TalosFontiAzioni['preparaSecondo']> => async (name, target, testo) => {
    const prima = name.split('.')[0]!
    if (!Object.hasOwn(GRUPPI, prima)) return null
    return (await GRUPPI[prima]!())({ name, target, testo: nomePulito(testo) }, aiuti)
}
