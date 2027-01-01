/**
 * ⛔ K3-AP1: ciò che la schermata del Codice dà alla carta d'approvazione (`provide`): la politica della sessione e la risposta a r4.
 * File a parte da `approvazioneChiave.ts`: quello lo importa la lista della chat, che parte all'avvio (tetto del pacchetto d'avvio).
 */
import type { InjectionKey } from 'vue'
import { TALOS_METADATA_APPROVAZIONE } from './approvazioneChiave'
import type { PoliticaSessioneR4, SceltaApprovazioneR4 } from './approvazioniR4'
import type { EsitoDomandaR4 } from './domandaChiave'
import type { DecisionePianoR4 } from './pianoChiave'
import { TALOS_METADATA_SENZA_CARTA } from './senzaCartaChiave'
import type { AnnulloSenzaCartaR4 } from './senzaCartaR4'

export interface PonteApprovazioniR4 {
    politica: () => PoliticaSessioneR4
    leggiPolitica: () => Promise<void>
    /** Vero se la sessione sta su un altro PC: solo lì `siSoloSulPC` toglie il sì. Se il server è il telefono, il sì si dà qui. */
    pcRemoto?: () => boolean
    /** K3-AP3: con `figlia` la risposta va alla sotto-sessione che chiede, con `rispostoDa`. `soloSulPC`: il PC ha rifiutato il sì, la carta resta aperta. `altroLavoroVisto`: la nota «ha continuato a lavorare» era a schermo; `mondoCambiato`: non lo era, il sì è rifiutato. */
    rispondi: (requestId: string, scelta: SceltaApprovazioneR4, tipo: string | null, figlia?: { sessionId: string }, altroLavoroVisto?: boolean) => Promise<{ ok: boolean; sempreNonSalvato: boolean; soloSulPC?: true; mondoCambiato?: true }>
    /** K3-AP2: la risposta alla carta delle domande (`POST /question`, con la rilettura del registro), la sessione e il giro in corso. */
    rispondiDomanda: (corpo: { requestId: string; status: string; answers?: Record<string, string | string[]> }, figlia?: { sessionId: string }) => Promise<
        { ok: true; riconciliata?: EsitoDomandaR4 } | { ok: false; stato: number | null; codice: string | null; messaggio: string }>
    /** K3 piano: la scelta sulla carta del piano (`POST /plan-decision`); un rifiuto torna con la sua busta, `null` se r4 non ha risposto. */
    decidiPiano: (corpo: { requestId: string; decisione: DecisionePianoR4; hash: string; feedback?: string }) => Promise<
        { ok: true } | { ok: false; errore: { code: string; message: string; reason?: string; params?: Record<string, unknown> } | null }>
    sessioneId: () => string | null
    /** Vero mentre un giro è in corso; falso a storia finita senza giro: una domanda ancora aperta è sopravvissuta a un riavvio. */
    giroInCorso: () => boolean | null
    /** K3-AP3 (owner 16/10 «link discreto»): il nome dell'agente sulla carta apre la sotto-sessione, come dalla scheda Agenti. */
    apriFiglia: (sessionId: string) => void
    /** Telefono 0.1.56: l'annullo di un cambio fatto senza carta, legato alla sessione aperta in quel momento; `null` se non c'è. */
    annulloSenzaCarta?: (idAnnulla: string) => AnnulloSenzaCartaR4 | null
    /** Vero se quella richiesta è l'ultima cosa rimasta in sospeso e il giro si può riprendere. */
    riprendibile?: (requestId: string) => boolean
    /** «Chiedi di nuovo»: riprende il giro, e il modello ripropone il passo che non ha avuto risposta. */
    riprendi?: () => Promise<void>
}

interface GiroDaRiprendere {
    messaggi: { readonly value: readonly { role: string; run_id?: string | null; metadata?: Record<string, unknown> | null }[] }
    riprendibile?: { readonly value: boolean }
    riprendi: () => Promise<unknown>
}
/**
 * Tablet, 31/12/2026: closing the app with a card open stops the request, and on reopening there was no way back. Only the last
 * request counts, with nothing after it but the lines that closed its turn: once the conversation moved on (a message of the person,
 * another turn, a tool that ran), there is nothing to ask again.
 */
export function ripresaDellaCartaR4(conversazione: () => GiroDaRiprendere | null | undefined): Required<Pick<PonteApprovazioniR4, 'riprendibile' | 'riprendi'>> {
    return {
        riprendibile: (requestId) => {
            const c = conversazione()
            if (!c?.riprendibile?.value) return false
            const messaggi = c.messaggi.value
            const giriDopo = new Set<string>()
            for (let i = messaggi.length - 1; i >= 0; i -= 1) {
                const { role, metadata, run_id: giro } = messaggi[i]
                const voce = metadata?.[TALOS_METADATA_APPROVAZIONE] as { requestId?: unknown } | undefined
                if (voce) return voce.requestId === requestId && (!giro || [...giriDopo].every((dopo) => dopo === giro))
                // After the card only the quiet lines of its own turn may stand: an answer or a tool that ran means work went on.
                if (role !== 'system' || metadata?.[TALOS_METADATA_SENZA_CARTA]) return false
                if (giro) giriDopo.add(giro)
            }
            return false
        },
        riprendi: async () => { await conversazione()?.riprendi() },
    }
}
export const TALOS_APPROVAZIONI_R4: InjectionKey<PonteApprovazioniR4> = Symbol('talos-approvazioni-r4')
