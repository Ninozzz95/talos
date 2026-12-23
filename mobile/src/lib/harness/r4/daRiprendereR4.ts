/**
 * Decisions 198-199 (owner 04/11/2026), row 19 of the 0.1.53 audit: the ▶ Resume of Code lights up only when there is a turn to
 * resume, as on the PC. A copy of the PC rule (the server's table and the PC button), not an import: LANE-01 keeps the core's
 * sources out of the phone. The cases file `tests/fixtures/r4/da-riprendere.casi.json` is the PC's, byte for byte (sha pinned in
 * `daRiprendereR4.test.ts`): if the PC changes the rule, the copy goes red.
 *
 *   'fermata'     the last turn was stopped;
 *   'errore'      it ended on an error;
 *   'giri-finiti' it ran out of rounds;
 *   'interrotta'  a restart cut it off (only from the session row: no event says it);
 *   null          nothing to resume: running, finished well, paused, a model refusal, or a request that went back to the composer.
 *
 * One difference from the PC, on purpose: a phone can meet an older PC whose list has no `daRiprendere`. There the state is unknown
 * (`null`) and the ▶ stays as it was before (on, the server judges), instead of going dark on every session.
 */
export const MOTIVI_DA_RIPRENDERE_R4 = Object.freeze(['fermata', 'errore', 'giri-finiti', 'interrotta'] as const)
export type MotivoDaRiprendereR4 = typeof MOTIVI_DA_RIPRENDERE_R4[number]

export interface StatoDaRiprendereR4 {
    valore: MotivoDaRiprendereR4 | null
    /** Inside the current turn its request went back to the composer (`talos.richiesta-non-inviata` comes BEFORE the RunError). */
    nonInviata: boolean
}

export const STATO_INIZIALE_DA_RIPRENDERE_R4: StatoDaRiprendereR4 = Object.freeze({ valore: null, nonInviata: false })

const eMotivo = (v: unknown): v is MotivoDaRiprendereR4 => (MOTIVI_DA_RIPRENDERE_R4 as readonly unknown[]).includes(v)

type EventoR4 = { type?: unknown; code?: unknown; classe?: unknown; name?: unknown }

/** What a closing `RunError` leaves to resume. */
function daRiprendereDelTerminale(evento: EventoR4): MotivoDaRiprendereR4 | null {
    const codice = typeof evento.code === 'string' ? evento.code : null
    if (codice === 'fermato') return 'fermata'
    if (codice === 'giri-esauriti') return 'giri-finiti'
    const rifiuto = codice === 'rifiuto-del-modello' || (codice === 'PROVIDER_EMPTY_RESPONSE' && evento.classe === 'rifiuto-del-modello')
    if (codice === 'in-pausa' || rifiuto) return null
    return 'errore'
}

/** One step of the fold: the server's table. */
export function passoDaRiprendereR4(stato: StatoDaRiprendereR4 | null, evento: EventoR4 | null | undefined): StatoDaRiprendereR4 {
    const prima = stato ?? STATO_INIZIALE_DA_RIPRENDERE_R4
    switch (evento?.type) {
        case 'RunStarted': return STATO_INIZIALE_DA_RIPRENDERE_R4
        case 'RunFinished': return prima.valore === null ? prima : { valore: null, nonInviata: prima.nonInviata }
        case 'RunError': return { valore: prima.nonInviata ? null : daRiprendereDelTerminale(evento), nonInviata: prima.nonInviata }
        case 'CUSTOM': return evento.name === 'talos.richiesta-non-inviata' ? { valore: null, nonInviata: true } : prima
        default: return prima
    }
}

/**
 * The state from the session row of `GET /api/v1/sessions`. A value it does not know counts as «nothing», like the PC; a row
 * without the field (an older PC) gives `null` = unknown.
 */
export function statoDaRiprendereDallaRigaR4(riga: unknown): StatoDaRiprendereR4 | null {
    if (!riga || typeof riga !== 'object' || !Object.hasOwn(riga, 'daRiprendere')) return null
    const valore = (riga as { daRiprendere?: unknown }).daRiprendere
    return { valore: eMotivo(valore) ? valore : null, nonInviata: false }
}

/** The ▶: off while a turn runs, with the contact lost, with the session gone from the list; then the rule (unknown = on). */
export function tastoRiprendiAccesoR4(p: { stato: StatoDaRiprendereR4 | null; giroAttivo?: boolean; contattoPerso?: boolean; rigaPresente?: boolean }): boolean {
    if (p.giroAttivo || p.contattoPerso || p.rigaPresente === false) return false
    return p.stato === null || eMotivo(p.stato.valore)
}
