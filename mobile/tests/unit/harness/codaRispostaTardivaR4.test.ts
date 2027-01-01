import { describe, expect, it } from 'vitest'
import { partonoColProssimoR4, statoCodaR4, testoVoceCodaR4, vociDellaStrisciaR4 } from '@/lib/harness/r4/codaR4'
import { applicaEventoR4, creaConversazioneR4 } from '@/lib/harness/r4/eventiR4'
import { trascrizioneMarkdownR4 } from '@/lib/harness/r4/trascrizioneR4'

/*
 * Riga 316, N1f: una risposta data in ritardo a una domanda (`risposta-domanda`) o a un permesso (`risposta-permesso`) aspetta in coda
 * con un testo scritto per il MODELLO. Il telefono non la scambia per un messaggio della persona, né in attesa, né consegnata, né
 * esportata; lo stesso per un'origine che non conosce ancora. Le forme sono quelle di `statoCodaDi` e `codaMessaggiFn` del nucleo.
 */
const PER_IL_MODELLO = 'The user answered requestId q-1 later: {"status":"answered"}'
const LINGUE = ['it', 'en'] as const
const ATTESA = {
    'risposta-domanda': { it: 'La tua risposta a una domanda è in attesa', en: 'Your answer to a question is waiting' },
    'risposta-permesso': { it: 'La tua risposta a un permesso è in attesa', en: 'Your answer to a permission request is waiting' },
    'risposta-piano': { it: 'La tua scelta sul piano è in attesa', en: 'Your choice on the plan is waiting' },
    'origine-di-domani': { it: 'Avviso di sistema', en: 'System notice' },
} as const
const CONSEGNATA = {
    'risposta-domanda': { it: 'La tua risposta a una domanda', en: 'Your answer to a question' },
    'risposta-permesso': { it: 'La tua risposta a un permesso', en: 'Your answer to a permission request' },
    'risposta-piano': { it: 'La tua scelta sul piano', en: 'Your choice on the plan' },
    'origine-di-domani': { it: 'Avviso di sistema', en: 'System notice' },
} as const
const ORIGINI = Object.keys(ATTESA) as Array<keyof typeof ATTESA>
const TARDIVE = ['risposta-domanda', 'risposta-permesso', 'risposta-piano'] as const
const voce = (origine: unknown, altro: Record<string, unknown> = {}) => ({ id: 'q-1', testo: PER_IL_MODELLO, immagini: 0, origine, requestId: 'q-1', ...altro })
// come nell'app: lo stato si normalizza all'arrivo (`useConversazioneR4`) e la striscia lo rilegge
const striscia = (voci: unknown[], lingua: string, inPausa = false) => vociDellaStrisciaR4(statoCodaR4({ voci, inPausa }), { sessioneId: 's', lingua, ora: 'o' })
const dellaPersona = (eventi: Array<Record<string, unknown>>) =>
    eventi.reduce((c, e) => applicaEventoR4(c, e), creaConversazioneR4()).messaggi.filter((m) => m.role === 'user').map((m) => m.content)

const VIA = { type: 'RunStarted', runId: 'g1', input: { consegna: 'Correggi il test' } }
const FINE = { type: 'RunFinished', runId: 'g1' }
const consegna = (origine?: string) => ({ type: 'QueuedMessageDelivered', testo: PER_IL_MODELLO, codaId: 'q-1', ...(origine ? { origine, requestId: 'q-1' } : {}) })
const giroNuovo = (origine?: string) => ({ type: 'RunStarted', runId: 'g2', input: { consegna: PER_IL_MODELLO, seguito: true, codaId: 'q-1', ...(origine ? { origine } : {}) } })

describe('la risposta in ritardo non è un messaggio della persona (riga 316, N1f)', () => {
    it('TARDIVA-01 in pausa: un\'etichetta, mai il testo per il modello, mai «Modifica» né «Togli»; a coda in moto nascosta (it e en)', () => {
        for (const origine of TARDIVE) for (const lingua of LINGUE) {
            expect(striscia([voce(origine)], lingua, true), `${origine} ${lingua}`).toEqual([{ id: 'q-1', testo: ATTESA[origine][lingua], creataAlle: 'o', modificabile: false, toglibile: false }])
            expect(striscia([voce(origine)], lingua, false), `${origine} ${lingua} in moto`).toEqual([])
        }
    })

    it('TARDIVA-02 un\'origine ignota, di qualunque forma, non è della persona', () => {
        for (const origine of ['origine-di-domani', 'ignota', 7, { tipo: 'x' }]) for (const lingua of LINGUE) {
            expect(striscia([voce(origine)], lingua), JSON.stringify(origine)).toEqual([{ id: 'q-1', testo: ATTESA['origine-di-domani'][lingua], creataAlle: 'o', modificabile: false }])
        }
        // «Modifica» della schermata cerca una voce senza origine: qui non la trova
        expect(statoCodaR4({ voci: [voce('origine-di-domani')] }).voci.filter((v) => !v.origine)).toEqual([])
        expect(partonoColProssimoR4(statoCodaR4({ voci: [voce('origine-di-domani')] }), false)).toBe(false)
    })

    it('TARDIVA-03 una `bolla` leggibile vince sull\'etichetta di un avviso; mai su quella di una risposta in ritardo', () => {
        const bolla = { testo: 'Hai scelto: blu' }
        expect(striscia([voce('origine-di-domani', { bolla })], 'it')[0]).toMatchObject({ testo: 'Hai scelto: blu', modificabile: false })
        for (const origine of TARDIVE) expect(striscia([voce(origine, { bolla })], 'it', true)[0]!.testo).toBe(ATTESA[origine].it)
        for (const origine of ORIGINI) for (const storta of [{ testo: '  ' }, { testo: 3 }, null, 'x']) {
            expect(striscia([voce(origine, { bolla: storta })], 'it', true)[0]!.testo).toBe(ATTESA[origine].it)
        }
    })

    it('TARDIVA-04 la voce della persona resta sua e modificabile: origine assente (o vuota)', () => {
        for (const origine of [undefined, null, '']) {
            const v = { id: 'p', testo: 'Controlla anche i test', immagini: 0, ...(origine === undefined ? {} : { origine }) }
            expect(striscia([v], 'it')).toEqual([{ id: 'p', testo: 'Controlla anche i test', creataAlle: 'o', modificabile: true }])
            expect(testoVoceCodaR4(v, { sessioneId: null, lingua: 'en' })).toBe('Controlla anche i test')
        }
    })

    it('TARDIVA-05 consegnata nel giro: nessuna bolla della persona; senza origine sì', () => {
        for (const origine of ORIGINI) expect(dellaPersona([VIA, consegna(origine)]), origine).toEqual(['Correggi il test'])
        expect(dellaPersona([VIA, consegna()])).toEqual(['Correggi il test', PER_IL_MODELLO])
    })

    it('TARDIVA-06 un giro nuovo partito dalla risposta: nessuna bolla della persona; senza origine sì', () => {
        for (const origine of ORIGINI) expect(dellaPersona([VIA, FINE, giroNuovo(origine)]), origine).toEqual(['Correggi il test'])
        expect(dellaPersona([VIA, FINE, giroNuovo()])).toEqual(['Correggi il test', PER_IL_MODELLO])
    })

    it('TARDIVA-07 la storia rigiocata (gli stessi eventi due volte, o solo la coda della storia) non ne crea', () => {
        for (const origine of ORIGINI) {
            const storia = [VIA, consegna(origine), FINE, giroNuovo(origine)]
            expect(dellaPersona([...storia, ...storia.slice(1)]), origine).toEqual(['Correggi il test'])
            expect(dellaPersona([consegna(origine), giroNuovo(origine)]), origine).toEqual([])
        }
    })

    it('TARDIVA-08 l\'esportazione: nel giro e nel giro nuovo l\'etichetta o la bolla, mai il testo per il modello', () => {
        for (const origine of ORIGINI) for (const lingua of LINGUE) {
            const md = trascrizioneMarkdownR4({ sessionId: 's', eventi: [VIA, consegna(origine), FINE, giroNuovo(origine)] }, lingua)
            expect(md, `${origine} ${lingua}`).not.toContain('requestId')
            expect(md.split('\n').filter((r) => r.replace('**Follow-up:** ', '') === CONSEGNATA[origine][lingua])).toHaveLength(2)
            const conBolla = trascrizioneMarkdownR4({ sessionId: 's', eventi: [{ ...consegna(origine), bolla: { testo: 'Hai scelto: blu' } }] }, lingua)
            expect(conBolla.split('\n')).toContain('Hai scelto: blu')
            expect(conBolla).not.toContain('requestId')
        }
    })

    it('TARDIVA-09 l\'esportazione col PC di prima non cambia: persona, agenti, Workflow, sottofondo, obiettivo', () => {
        for (const origine of [undefined, 'delega', 'agent-dialogue', 'workflow', 'sfondo']) {
            expect(trascrizioneMarkdownR4({ sessionId: 's', eventi: [consegna(origine)] }, 'it').split('\n'), origine).toContain(PER_IL_MODELLO)
        }
        for (const origine of [undefined, 'delega', 'agent-dialogue', 'workflow', 'sfondo', 'obiettivo']) {
            expect(trascrizioneMarkdownR4({ sessionId: 's', eventi: [giroNuovo(origine)] }, 'it').split('\n'), origine).toContain(`**Follow-up:** ${PER_IL_MODELLO}`)
        }
    })
})
