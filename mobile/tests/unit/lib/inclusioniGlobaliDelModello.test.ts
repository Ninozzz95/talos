import { describe, expect, it } from 'vitest'
import {
    talosInclusioniDellaChatCancellata,
    talosInclusioniGlobaliDaTogliere,
    talosPolicyDelleChatDaRipulire,
    type TalosAttivitaPerLaRipulitura,
} from '@/lib/library/inclusioniGlobaliDelModello'

/*
 * ⛔⛔ Ottava revisione privacy 0.1.54, B3 (owner 11/12 10:31, «Toglierle all'aggiornamento»): quali inclusioni GLOBALI togliere.
 * Dati finti: nessun file vero, nessun nome di persona.
 */
const ricevuta = (opzioni: {
    file_ids?: unknown
    prima?: unknown
    scope?: string
    azione?: string
    status?: string
    senzaRicevuta?: boolean
}): TalosAttivitaPerLaRipulitura => ({
    operation: 'tool.library_context_policy_update',
    status: opzioni.status ?? 'succeeded',
    payload: { action: 'write', input: { action: opzioni.azione ?? 'include_files', scope: opzioni.scope ?? 'global', expected_revision: 1, file_ids: opzioni.file_ids } },
    evidence: opzioni.senzaRicevuta
        ? { contract: 'talos.mobile.tool.activity.v1' }
        : {
            contract: 'talos.library-context-policy-receipt/1', receipt_id: 'r', scope: opzioni.scope ?? 'global', session_id: null,
            previous_revision: 1, applied_revision: 2, action: opzioni.azione ?? 'include_files', created_at: '2026-12-01T10:00:00.000Z',
            before: opzioni.prima === undefined ? undefined : { enabled: true, mode: 'broad_compat_v1', included_file_ids: opzioni.prima, excluded_file_ids: [] },
        },
})

const caricati = new Set(['dal-modello', 'della-persona', 'caricato-solo', 'rimesso'])

describe('B3: inclusioni globali del modello tolte all aggiornamento', () => {
    it('REV8-B3-02 toglie quelle che il modello ha aggiunto, tiene quelle della persona', () => {
        const esito = talosInclusioniGlobaliDaTogliere({
            inclusi: ['della-persona', 'dal-modello', 'caricato-solo'],
            attivita: [ricevuta({ file_ids: [' dal-modello ', 'della-persona'], prima: ['della-persona'] })],
            caricati,
        })
        expect(esito.tolti).toEqual(['dal-modello'])
        expect(esito).toMatchObject({ dalModello: 1, incerti: 0, nonDallaLibreria: 0 })
    })

    it('REV8-B3-03 non contano: ambito chat o turno, altre azioni, chiamate fallite, altri attrezzi', () => {
        const esito = talosInclusioniGlobaliDaTogliere({
            inclusi: ['della-persona', 'caricato-solo'],
            attivita: [
                ricevuta({ file_ids: ['della-persona'], prima: [], scope: 'chat' }),
                ricevuta({ file_ids: ['della-persona'], prima: [], scope: 'turn' }),
                ricevuta({ file_ids: ['della-persona'], prima: [], azione: 'exclude_files' }),
                ricevuta({ file_ids: ['caricato-solo'], prima: [], status: 'failed' }),
                { ...ricevuta({ file_ids: ['caricato-solo'], prima: [] }), operation: 'tool.library_read' },
            ],
            caricati,
        })
        expect(esito.tolti).toEqual([])
    })

    it('REV8-B3-04 nel dubbio si toglie: ricevuta senza la policy di prima, senza input, illeggibile', () => {
        // senza `before`: tutti gli id chiesti
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['della-persona', 'caricato-solo'],
            attivita: [ricevuta({ file_ids: ['della-persona'], prima: undefined })],
            caricati,
        })).toMatchObject({ tolti: ['della-persona'], incerti: 1 })
        // riuscita ma senza ricevuta: l'input dice comunque global + include_files
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['della-persona'],
            attivita: [ricevuta({ file_ids: ['della-persona'], senzaRicevuta: true })],
            caricati,
        }).tolti).toEqual(['della-persona'])
        // senza input: tutto quello che non c'era prima di quella scrittura
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['della-persona', 'caricato-solo'],
            attivita: [ricevuta({ file_ids: 'non-un-elenco', prima: ['della-persona'] })],
            caricati,
        }).tolti).toEqual(['caricato-solo'])
        // né input né prima: niente si distingue, si toglie tutto
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['della-persona', 'caricato-solo'],
            attivita: [ricevuta({ file_ids: 7, prima: 'rotto' })],
            caricati,
        }).tolti).toEqual(['della-persona', 'caricato-solo'])
    })

    it('REV8-B3-05 un file generato o sparito non può essere una scelta dalla Library: si toglie, senza ricevute', () => {
        const esito = talosInclusioniGlobaliDaTogliere({
            inclusi: ['della-persona', 'generato', 'sparito'],
            attivita: [],
            caricati,
        })
        expect(esito.tolti).toEqual(['generato', 'sparito'])
        expect(esito.nonDallaLibreria).toBe(2)
    })

    it('REV8-B3-06 un id aggiunto dal modello e rimesso dopo resta incerto: si toglie (regola dell owner)', () => {
        const esito = talosInclusioniGlobaliDaTogliere({
            inclusi: ['rimesso'],
            attivita: [ricevuta({ file_ids: ['rimesso'], prima: [] }), ricevuta({ file_ids: ['altro'], prima: ['rimesso'] })],
            caricati,
        })
        expect(esito.tolti).toEqual(['rimesso'])
    })
})

/*
 * ⛔⛔ Telefono 0.1.55, i BASSI della revisione avversaria della cura 8 (R2, R4, R5). Dati finti.
 */
const passo = (opzioni: {
    azione: string
    rev?: number
    file_ids?: unknown
    prima?: string[]
    primaEsclusi?: string[]
    scope?: string
}): TalosAttivitaPerLaRipulitura => {
    const scope = opzioni.scope ?? 'global'
    const rev = opzioni.rev ?? 1
    const input = { action: opzioni.azione, scope, expected_revision: rev, file_ids: opzioni.file_ids }
    if (opzioni.azione === 'undo') {
        return {
            operation: 'tool.library_context_policy_update', status: 'succeeded', payload: { action: 'write', input: { ...input, receipt_id: 'r' } },
            evidence: { contract: 'talos.library-context-policy-undo/1', receipt_id: 'r', scope, session_id: null,
                restored_from_revision: rev, applied_revision: rev + 1 },
        }
    }
    return {
        operation: 'tool.library_context_policy_update', status: 'succeeded', payload: { action: 'write', input },
        evidence: {
            contract: 'talos.library-context-policy-receipt/1', receipt_id: `r${rev}`, scope, session_id: scope === 'global' ? null : 'chat-b',
            previous_revision: rev, applied_revision: rev + 1, action: opzioni.azione, created_at: '2026-12-01T10:00:00.000Z',
            before: { enabled: true, mode: 'broad_compat_v1', included_file_ids: opzioni.prima ?? [], excluded_file_ids: opzioni.primaEsclusi ?? [] },
        },
    }
}

describe('0.1.55: i bassi della cura 8', () => {
    it('R5-01 il modello include X, X esce, la persona lo rimette: resta (una ricevuta dopo dice che X era fuori)', () => {
        for (const uscita of [
            // il modello lo esclude: X fuori alla revisione 3
            passo({ azione: 'exclude_files', rev: 2, file_ids: ['rimesso'], prima: ['rimesso'] }),
            // il modello toglie tutto
            passo({ azione: 'clear_overrides', rev: 2, prima: ['rimesso'] }),
        ]) {
            const esito = talosInclusioniGlobaliDaTogliere({
                inclusi: ['rimesso'],
                attivita: [passo({ azione: 'include_files', rev: 1, file_ids: ['rimesso'] }), uscita],
                caricati,
            })
            expect(esito.tolti).toEqual([])
            expect(esito.dalModello).toBe(0)
        }
        // la persona lo toglie dalla Library (nessuna ricevuta), una ricevuta dopo lo vede fuori, poi lo rimette
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['rimesso'],
            attivita: [passo({ azione: 'include_files', rev: 1, file_ids: ['rimesso'] }), passo({ azione: 'set_mode', rev: 3, prima: [] })],
            caricati,
        }).tolti).toEqual([])
    })

    it('R5-02 nel dubbio si toglie ancora: rimesso dal modello dopo, undo dopo, nessuna prova, file non caricato', () => {
        const dentro = passo({ azione: 'include_files', rev: 1, file_ids: ['rimesso'] })
        const fuori = passo({ azione: 'exclude_files', rev: 2, file_ids: ['rimesso'], prima: ['rimesso'] })
        // il modello lo rimette dopo l'uscita
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['rimesso'], caricati,
            attivita: [dentro, fuori, passo({ azione: 'include_files', rev: 3, file_ids: ['rimesso'] })],
        }).tolti).toEqual(['rimesso'])
        // un undo dopo l'uscita può averlo rimesso (R1 nella 0.1.52)
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['rimesso'], caricati,
            attivita: [dentro, fuori, passo({ azione: 'undo', rev: 3 })],
        }).tolti).toEqual(['rimesso'])
        // l'uscita è PRIMA dell'inclusione del modello: non prova niente
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['rimesso'], caricati,
            attivita: [passo({ azione: 'exclude_files', rev: 1, file_ids: ['rimesso'] }), passo({ azione: 'include_files', rev: 2, file_ids: ['rimesso'] })],
        }).tolti).toEqual(['rimesso'])
        // una ricevuta dopo con X DENTRO non prova un'uscita
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['rimesso'], caricati,
            attivita: [dentro, passo({ azione: 'set_mode', rev: 2, prima: ['rimesso'] })],
        }).tolti).toEqual(['rimesso'])
        // rimesso dalla persona ma non è un file caricato: la regola 3 vale ancora
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['generato'], caricati,
            attivita: [passo({ azione: 'include_files', rev: 1, file_ids: ['generato'] }), passo({ azione: 'set_mode', rev: 3, prima: [] })],
        })).toMatchObject({ tolti: ['generato'], nonDallaLibreria: 1 })
        // revisione illeggibile: nessuna esenzione
        const senzaRevisione = passo({ azione: 'include_files', rev: 1, file_ids: ['rimesso'] })
        ;(senzaRevisione.evidence as Record<string, unknown>).applied_revision = 'due'
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: ['rimesso'], caricati, attivita: [senzaRevisione, fuori],
        }).tolti).toEqual(['rimesso'])
    })

    it('R2-01 l «Escludi sempre» della persona tolto dal modello torna: daRiescludere', () => {
        const esito = talosInclusioniGlobaliDaTogliere({
            inclusi: ['escluso-da-me', 'della-persona'],
            attivita: [passo({ azione: 'include_files', rev: 1, file_ids: ['escluso-da-me', 'mai-escluso', 'della-persona'],
                prima: ['della-persona'], primaEsclusi: ['escluso-da-me', 'altro-escluso'] })],
            caricati: new Set(['escluso-da-me', 'della-persona', 'mai-escluso']),
        })
        expect(esito.tolti).toEqual(['escluso-da-me'])
        // anche se oggi non è più incluso (già tolto dalla 0.1.54): lo decide chi scrive
        expect(esito.daRiescludere).toEqual(['escluso-da-me'])
        // ambito diverso: niente
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: [], caricati,
            attivita: [passo({ azione: 'include_files', rev: 1, file_ids: ['x'], primaEsclusi: ['x'], scope: 'chat' })],
        }).daRiescludere).toEqual([])
    })

    it('R4-01 ambito chat: contano le ricevute della chat, non quelle globali; senza «caricati» la regola 3 non vale', () => {
        const esito = talosInclusioniGlobaliDaTogliere({
            ambito: 'chat',
            inclusi: ['altra-chat', 'della-persona', 'generato'],
            attivita: [
                passo({ azione: 'include_files', rev: 0, scope: 'chat', file_ids: ['altra-chat', 'della-persona'], prima: ['della-persona'],
                    primaEsclusi: ['altra-chat'] }),
                passo({ azione: 'include_files', rev: 5, scope: 'global', file_ids: ['generato'] }),
            ],
        })
        expect(esito.tolti).toEqual(['altra-chat'])
        expect(esito.daRiescludere).toEqual(['altra-chat'])
        expect(esito.nonDallaLibreria).toBe(0)
    })
})

describe('0.1.55: la policy di ogni chat (R4, con R1 e R2 per lo scope chat)', () => {
    const file = [
        { id: 'di-b', metadata: { origin: 'uploaded', origin_session_id: 'chat-b' } },
        { id: 'di-a', metadata: { origin: 'uploaded', origin_session_id: 'chat-a' } },
        { id: 'senza-origine', metadata: { origin: 'uploaded', origin_session_id: '' } },
        { id: 'scelto-da-me', metadata: { origin: 'uploaded', origin_session_id: 'chat-a' } },
    ]
    it('R4-02 toglie solo i file di altre chat messi dal modello; la revisione sale sempre; l «Escludi» torna solo per quelli', () => {
        const piano = talosPolicyDelleChatDaRipulire({
            file,
            chat: [
                {
                    id: 'chat-b',
                    policy: { revision: 4, included_file_ids: ['scelto-da-me', 'di-b', 'di-a', 'senza-origine', 'sparito'], excluded_file_ids: ['mio'] },
                    attivita: [passo({ azione: 'include_files', rev: 1, scope: 'chat', prima: ['scelto-da-me'],
                        file_ids: ['di-b', 'di-a', 'senza-origine', 'sparito'], primaEsclusi: ['di-b', 'di-a', 'mio'] })],
                },
                { id: 'chat-c', policy: { revision: 9, included_file_ids: ['di-a'], excluded_file_ids: [] }, attivita: [] },
                { id: 'chat-senza-policy', policy: null, attivita: [passo({ azione: 'include_files', rev: 1, scope: 'chat', file_ids: ['di-a'] })] },
                // un file di QUESTA chat incluso dal modello togliendo l'«Escludi», poi uscito: non è una fuga, niente torna
                {
                    id: 'chat-a', policy: { revision: 2, included_file_ids: [], excluded_file_ids: [] },
                    attivita: [passo({ azione: 'include_files', rev: 0, scope: 'chat', file_ids: ['scelto-da-me'], primaEsclusi: ['scelto-da-me'] })],
                },
            ],
        })
        expect(piano).toEqual([
            // «di-b» è di questa chat: resta, e il suo «Escludi» non torna (allora la scheda diceva «per la chat»)
            { id: 'chat-b', revisione: 4, included_file_ids: ['scelto-da-me', 'di-b'], excluded_file_ids: ['mio', 'di-a'], tolti: 3, riesclusi: 1 },
            // nessuna ricevuta: la scelta della persona resta, ma la revisione sale lo stesso (chi scrive la alza di uno)
            { id: 'chat-c', revisione: 9, included_file_ids: ['di-a'], excluded_file_ids: [], tolti: 0, riesclusi: 0 },
            { id: 'chat-a', revisione: 2, included_file_ids: [], excluded_file_ids: [], tolti: 0, riesclusi: 0 },
        ])
        expect(JSON.stringify(piano)).not.toMatch(/chat-senza-policy/)
    })
})

/*
 * ⛔⛔ Telefono 0.1.55, R3 (decisione dell'owner 11/12 11:41, «Toglierlo alla cancellazione»): quando si cancella la chat d'origine,
 * l'inclusione GLOBALE che il modello ha messo da quella chat (provata da una sua ricevuta) esce dalle altre chat. Il file resta;
 * le scelte della persona restano. Dati finti.
 */
describe('0.1.55: R3, la chat d origine cancellata', () => {
    const dalModello = passo({ azione: 'include_files', rev: 1, file_ids: ['dal-modello', 'della-persona'], prima: ['della-persona'] })

    it('R3-01 la chat d origine cancellata porta via l inclusione del modello; quella della persona resta', () => {
        expect(talosInclusioniDellaChatCancellata({
            inclusi: ['della-persona', 'dal-modello'], cancellata: [dalModello], altre: [],
        })).toEqual(['dal-modello'])
    })

    it('R3-02 una ricevuta di un altra chat che esiste ancora la tiene; anche una prova R5 di un altra chat', () => {
        expect(talosInclusioniDellaChatCancellata({
            inclusi: ['dal-modello'], cancellata: [dalModello],
            altre: [passo({ azione: 'include_files', rev: 3, file_ids: ['dal-modello'], prima: [] })],
        })).toEqual([])
        // R5/N3: la persona l'ha rimesso, una ricevuta di un'altra chat lo vede fuori dopo l'ultima mano del modello
        expect(talosInclusioniDellaChatCancellata({
            inclusi: ['dal-modello'], cancellata: [dalModello], altre: [passo({ azione: 'set_mode', rev: 3, prima: [] })],
        })).toEqual([])
        // N3: il modello l'ha rimesso DOPO, dalla chat cancellata: quella ricevuta conta ancora, la prova vecchia non basta
        expect(talosInclusioniDellaChatCancellata({
            inclusi: ['dal-modello'], altre: [passo({ azione: 'set_mode', rev: 3, prima: [] })],
            cancellata: [dalModello, passo({ azione: 'include_files', rev: 5, file_ids: ['dal-modello'], prima: [] })],
        })).toEqual(['dal-modello'])
    })

    it('R3-03 una chat senza ricevute non cambia niente, nemmeno i file non caricati o sconosciuti', () => {
        expect(talosInclusioniDellaChatCancellata({
            inclusi: ['della-persona', 'generato', 'sparito'], cancellata: [],
            altre: [passo({ azione: 'include_files', rev: 1, file_ids: ['altro'], prima: [] })],
        })).toEqual([])
        // ricevute di altri ambiti o attrezzi nella chat cancellata: niente
        expect(talosInclusioniDellaChatCancellata({
            inclusi: ['della-persona'], altre: [],
            cancellata: [passo({ azione: 'include_files', rev: 1, file_ids: ['della-persona'], prima: [], scope: 'chat' })],
        })).toEqual([])
    })
})

/*
 * ⛔⛔ Telefono 0.1.55, N2 della revisione avversaria dei bassi: l'«Escludi» rimesso (R2) guarda le prove DOPO l'ultima mano del
 * modello su quell'id. Se dopo la persona ha scelto altro, la sua ultima scelta resta. Nel dubbio (undo o clear del modello dopo,
 * revisione illeggibile) torna fra gli esclusi come prima. Dati finti.
 */
describe('0.1.55: N2, l «Escludi» rimesso guarda le prove dopo', () => {
    const incluso = passo({ azione: 'include_files', rev: 1, file_ids: ['x'], primaEsclusi: ['x'] })
    const torna = (...dopo: TalosAttivitaPerLaRipulitura[]) => talosInclusioniGlobaliDaTogliere({ inclusi: [], attivita: [incluso, ...dopo] }).daRiescludere

    it('N2-01 la persona ha portato X in «automatico» dopo il modello: non torna fra gli esclusi', () => {
        expect(torna(passo({ azione: 'set_mode', rev: 4, prima: [] }))).toEqual([])
        // anche nello scope chat
        expect(talosInclusioniGlobaliDaTogliere({
            ambito: 'chat', inclusi: [],
            attivita: [passo({ azione: 'include_files', rev: 1, scope: 'chat', file_ids: ['x'], primaEsclusi: ['x'] }),
                passo({ azione: 'set_mode', rev: 4, scope: 'chat', prima: [] })],
        }).daRiescludere).toEqual([])
    })

    it('N2-02 il modello l ha incluso e poi escluso, la persona l ha rimesso: l ultima mano del modello era «escludi», non torna', () => {
        expect(torna(passo({ azione: 'exclude_files', rev: 3, file_ids: ['x'], prima: ['x'] }))).toEqual([])
    })

    it('N2-03 senza una scelta dopo torna ancora (R2), anche nel dubbio', () => {
        expect(torna()).toEqual(['x'])
        // una ricevuta dopo con X ancora dentro non è una scelta della persona
        expect(torna(passo({ azione: 'set_mode', rev: 3, prima: ['x'] }))).toEqual(['x'])
        // una ricevuta PRIMA dell'inclusione non conta
        expect(talosInclusioniGlobaliDaTogliere({
            inclusi: [], attivita: [passo({ azione: 'set_mode', rev: 0, prima: [] }), passo({ azione: 'include_files', rev: 2, file_ids: ['x'], primaEsclusi: ['x'] })],
        }).daRiescludere).toEqual(['x'])
        // il modello ha tolto tutto o ha fatto undo dopo: chi ha lasciato X fuori non si sa
        expect(torna(passo({ azione: 'clear_overrides', rev: 3, prima: ['x'] }), passo({ azione: 'set_mode', rev: 5, prima: [] }))).toEqual(['x'])
        expect(torna(passo({ azione: 'undo', rev: 3 }), passo({ azione: 'set_mode', rev: 5, prima: [] }))).toEqual(['x'])
        expect(torna(passo({ azione: 'exclude_files', rev: 3, file_ids: ['x'], prima: ['x'] }), passo({ azione: 'undo', rev: 4 }))).toEqual(['x'])
        // l'esclusione del modello con la revisione illeggibile non prova niente
        const senzaRevisione = passo({ azione: 'exclude_files', rev: 3, file_ids: ['x'], prima: ['x'] })
        ;(senzaRevisione.evidence as Record<string, unknown>).applied_revision = 'tre'
        expect(torna(senzaRevisione)).toEqual(['x'])
    })
})
