/** Il banco delle prove del secondo blocco: l'attrezzo vero sopra il blocco vero, coi soli servizi finti di ogni prova. */
import { createTalosI18n, useTalosLocalization } from '@/i18n'
import { createTalosAzioniTools } from '@/lib/tools/azioniTalos/attrezzi'
import type { TalosFontiAzioni } from '@/lib/tools/azioniTalos/azioni'
import type { TalosAiutiSecondo } from '@/lib/tools/azioniTalos/secondo/comune'
import { creaSecondoBlocco } from '@/lib/tools/azioniTalos/secondoBlocco'

export const inItaliano = async () => {
    await createTalosI18n()
    await useTalosLocalization().setMode('it')
}

export function banco(aiuti: Partial<Record<keyof TalosAiutiSecondo, unknown>> = {}) {
    const tutti = { prestito: { sessione: 'qui' }, aSchermo: () => true, modelli: async () => [], ...aiuti } as unknown as TalosAiutiSecondo
    const fonti = { chatInCorso: () => 'qui', chat: () => [], preparaSecondo: creaSecondoBlocco(tutti) } as unknown as TalosFontiAzioni
    const attrezzo = createTalosAzioniTools(async () => fonti)[0]!
    const ingresso = (name: string, altro: object) => ({ op: 'run', name, ...altro }) as never
    return {
        /** La frase che legge la persona; null = nessuna carta per una lettura, o non si può. */
        carta: async (name: string, altro: object = {}, callId?: string) => (await attrezzo.perLaScheda!(ingresso(name, altro), { sessionId: 'qui', callId }))?.azione ?? null,
        fai: async (name: string, altro: object = {}, callId?: string) => attrezzo.run(ingresso(name, altro), { sessionId: 'qui', callId } as never),
        /** La carta esce anche con un «sempre» già dato. */
        chiedeSempre: async (name: string) => attrezzo.schedaObbligatoriaSe!(ingresso(name, {})) === true && await attrezzo.confermaOgniVoltaSe!(ingresso(name, {})) === true,
        scrive: (name: string) => attrezzo.azioniDellaChiamata!(ingresso(name, {})).includes('write'),
    }
}
