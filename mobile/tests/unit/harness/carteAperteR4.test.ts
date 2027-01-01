// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { effectScope } from 'vue'
import { createTalosI18n } from '@/i18n'
import TalosCodiceR4Approvazione from '@/components/codice/TalosCodiceR4Approvazione.vue'
import TalosCodiceR4CartaAutomazione from '@/components/codice/TalosCodiceR4CartaAutomazione.vue'
import TalosCodiceR4Coda from '@/components/codice/TalosCodiceR4Coda.vue'
import TalosCodiceR4Piano from '@/components/codice/TalosCodiceR4Piano.vue'
import { useConversazioneR4 } from '@/composables/useConversazioneR4'
import { TALOS_METADATA_APPROVAZIONE, type VoceApprovazioneR4 } from '@/lib/harness/r4/approvazioneChiave'
import { TALOS_APPROVAZIONI_R4 } from '@/lib/harness/r4/approvazioniPonte'
import { corpoApprovazioneR4 } from '@/lib/harness/r4/approvazioniR4'
import { statoCodaR4 } from '@/lib/harness/r4/codaR4'
import { conversazioneDaEventi, type ConversazioneR4 } from '@/lib/harness/r4/eventiR4'
import { TALOS_METADATA_PIANO, type VocePianoR4 } from '@/lib/harness/r4/pianoChiave'

/*
 * Riga 316, P5: i permessi superati sul telefono, contro gli eventi del contratto del lotto F (`talos.permesso-aperto`,
 * `QueuedMessageDelivered.carteAperte`, `talos.coda.aspettaLaCarta`, `APPROVAL_WORLD_CHANGED`). Le parole sono quelle approvate.
 */
const PAROLE = {
    altro: { it: 'Dopo questa richiesta TALOS ha continuato a lavorare: i file possono essere cambiati.', en: 'TALOS kept working after this request: files may have changed.' },
    diNuovo: { it: 'Te lo chiedo di nuovo: dopo la prima richiesta TALOS ha continuato a lavorare e i file possono essere cambiati.', en: 'Asking again: TALOS kept working after the first request, so files may have changed.' },
    letto: { it: 'TALOS ha letto il tuo messaggio. Puoi ancora scegliere che cosa fare di questo piano.', en: 'TALOS read your message. You can still choose what to do with this plan.' },
    prima: { it: 'Rispondi prima al permesso: TALOS legge il messaggio appena finisce il passo in corso.', en: 'Answer the permission first: TALOS reads the message as soon as the current step ends.' },
    sceltaInAttesa: { it: 'La tua scelta sul piano è in attesa', en: 'Your choice on the plan is waiting' },
} as const
const LINGUE = ['it', 'en'] as const

type Evento = Record<string, unknown>
const VIA: Evento = { type: 'RunStarted', runId: 'g1', input: { consegna: 'Correggi il test' } }
const chiede = (requestId: string, azione: Evento = { tipo: 'shell', comando: 'npm test' }): Evento => ({ type: 'ApprovalRequested', requestId, azione })
const aperto = (requestId: unknown, altroLavoro: unknown = true): Evento => ({ type: 'CUSTOM', name: 'talos.permesso-aperto', value: { requestId, altroLavoro } })
const rifatta = (requestId: unknown, richiestoDiNuovo: unknown = true): Evento => ({ type: 'CUSTOM', name: 'talos.permesso-aperto', value: { requestId, richiestoDiNuovo } })
const risolto = (requestId: string): Evento => ({ type: 'ApprovalResolved', requestId, approvato: true })
const HASH = `sha256:${'a'.repeat(64)}`
const piano = (revision: number, requestId: string): Evento => ({
    type: 'CUSTOM', name: 'talos.plan',
    value: { schema: 'talos.plan.v1', sessionId: 's1', planId: 'p1', revision, status: 'proposed', content: '# Il piano', at: '2026-12-25T10:00:00.000Z', requestId, hash: HASH },
})
const letto = (carteAperte?: unknown): Evento => ({ type: 'QueuedMessageDelivered', testo: 'Guarda anche i test', codaId: 'm1', ...(carteAperte === undefined ? {} : { carteAperte }) })
const conversazione = (eventi: Evento[]) => conversazioneDaEventi(eventi, { sessioneId: 's1' })
const permessi = (c: ConversazioneR4) => c.messaggi.map((m) => m.metadata[TALOS_METADATA_APPROVAZIONE] as VoceApprovazioneR4 | undefined).filter((v) => v !== undefined)
const piani = (c: ConversazioneR4) => c.messaggi.map((m) => m.metadata[TALOS_METADATA_PIANO] as VocePianoR4 | undefined).filter((v) => v !== undefined)

let i18n: { locale: { value: string } }
let linguaDiPrima = 'en'
beforeAll(async () => {
    i18n = (await createTalosI18n()).global as unknown as typeof i18n
    linguaDiPrima = i18n.locale.value
})
beforeEach(() => { i18n.locale.value = 'it' })
afterAll(() => { i18n.locale.value = linguaDiPrima })

describe('gli eventi del lotto F nella conversazione (316, P5)', () => {
    it('APERTE-01 `talos.permesso-aperto` segna solo la carta di quella richiesta, dal vivo e nella storia rigiocata due volte', () => {
        const storia = [VIA, chiede('q1'), chiede('q2'), aperto('q2')]
        for (const eventi of [storia, [...storia, aperto('q2')], [...storia, ...storia.slice(1)]]) {
            expect(permessi(conversazione(eventi)).map((v) => [v.requestId, v.altroLavoro])).toEqual([['q1', undefined], ['q2', true]])
        }
    })

    it('APERTE-02 un valore storto, una carta che non c\'è, una già risposta: niente segno', () => {
        for (const e of [aperto('q9'), aperto(7), aperto('q1', false), aperto('q1', 'true'), { type: 'CUSTOM', name: 'talos.permesso-aperto' }]) {
            expect(permessi(conversazione([VIA, chiede('q1'), e]))[0]!.altroLavoro, JSON.stringify(e)).toBeUndefined()
        }
        expect(permessi(conversazione([VIA, chiede('q1'), risolto('q1'), aperto('q1')]))[0]!.altroLavoro).toBeUndefined()
    })

    it('APERTE-13 il permesso rimasto aperto dopo un messaggio letto è superato, senza la nota; gli altri, uno già risposto e il PC di prima no', () => {
        const carte = [{ requestId: 'q1', tipo: 'permesso' }, { requestId: 'r1', tipo: 'piano' }]
        const si = [VIA, piano(1, 'r1'), chiede('q1'), chiede('q2'), letto(carte)]
        for (const eventi of [si, [...si, ...si.slice(1)]]) {
            expect(permessi(conversazione(eventi)).map((v) => [v.requestId, v.superato, v.altroLavoro])).toEqual([['q1', true, undefined], ['q2', undefined, undefined]])
            expect(piani(conversazione(eventi)).map((v) => v.letto)).toEqual([true])
        }
        expect(permessi(conversazione([VIA, chiede('q1'), risolto('q1'), letto(carte)]))[0]!.superato).toBeUndefined()
        expect(permessi(conversazione([VIA, chiede('q1'), letto()]))[0]!.superato).toBeUndefined()
    })

    it('APERTE-03 il piano rimasto aperto dopo un messaggio letto prende il segno; una revisione nuova riparte senza; il PC di prima niente', () => {
        const carte = [{ requestId: 'r1', tipo: 'piano' }]
        const si = [VIA, piano(1, 'r1'), letto(carte)]
        expect(piani(conversazione(si)).map((v) => v.letto)).toEqual([true])
        expect(piani(conversazione([...si, ...si.slice(1)])).map((v) => v.letto)).toEqual([true])
        expect(piani(conversazione([...si, piano(2, 'r2')])).map((v) => [v.proposta.revision, v.letto])).toEqual([[2, undefined]])
        for (const altre of [undefined, null, 'x', [null], [{ requestId: 'r1', tipo: 'domanda' }], [{ requestId: 'r9', tipo: 'piano' }]]) {
            expect(piani(conversazione([VIA, piano(1, 'r1'), letto(altre)]))[0]!.letto, JSON.stringify(altre)).toBeUndefined()
        }
        // il messaggio letto resta un messaggio della persona
        expect(conversazione(si).messaggi.filter((m) => m.role === 'user').map((m) => m.content)).toEqual(['Correggi il test', 'Guarda anche i test'])
    })
})

describe('la seconda richiesta (316, S5)', () => {
    const segni = (eventi: Evento[]) => permessi(conversazione(eventi)).map((v) => [v.requestId, v.richiestoDiNuovo, v.altroLavoro, v.superato])

    it('APERTE-16 `richiestoDiNuovo` segna solo la carta rifatta, dal vivo e nella storia rigiocata, e non accende nient\'altro', () => {
        const storia = [VIA, chiede('q1'), risolto('q1'), chiede('q2'), rifatta('q2'), chiede('q3')]
        for (const eventi of [storia, [...storia, rifatta('q2')], [...storia, ...storia.slice(1)]]) {
            expect(segni(eventi)).toEqual([['q1', undefined, undefined, undefined], ['q2', true, undefined, undefined], ['q3', undefined, undefined, undefined]])
        }
        // poi TALOS lavora ancora: i due segni convivono, in qualunque ordine arrivino
        for (const eventi of [[...storia, aperto('q2')], [VIA, chiede('q2'), aperto('q2'), rifatta('q2')]]) {
            expect(segni(eventi).find(([id]) => id === 'q2')).toEqual(['q2', true, true, undefined])
        }
    })

    it('APERTE-17 un valore storto, una richiesta che manca, una carta che non c\'è o già chiusa: niente segno', () => {
        for (const e of [rifatta('q1', 'true'), rifatta('q1', 1), rifatta('q1', false), rifatta('q1', null), rifatta(undefined), rifatta(''), rifatta('q9')]) {
            expect(segni([VIA, chiede('q1'), e]), JSON.stringify(e)).toEqual([['q1', undefined, undefined, undefined]])
        }
        expect(segni([VIA, chiede('q1'), risolto('q1'), rifatta('q1')])).toEqual([['q1', undefined, undefined, undefined]])
    })
})

type Esito = { ok: boolean; sempreNonSalvato: boolean; mondoCambiato?: true }
const CARTE = [['di casa', TalosCodiceR4Approvazione, { tipo: 'shell', comando: 'ls' }], ['automazione', TalosCodiceR4CartaAutomazione, { tipo: 'automation_create', nome: 'Report' }]] as const
function carta(componente: unknown, azione: Evento, altro: Evento = {}, esiti: Esito[] = []) {
    const rispondi = vi.fn(async (..._a: unknown[]) => esiti.shift() ?? { ok: true, sempreNonSalvato: false })
    const voce = { requestId: 'q1', azione, esito: null, ...altro }
    const w = mount(componente as typeof TalosCodiceR4Approvazione, {
        props: { voce: voce as never },
        global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { politica: () => ({ permessi: 'On request', perAttrezzo: {} }), leggiPolitica: async () => {}, rispondi, apriFiglia: () => {} } } },
    })
    const tocca = async (scelta: string) => { await w.get(`[data-scelta="${scelta}"]`).trigger('click'); await flushPromises() }
    const nota = () => w.findAll('[data-parte="altro-lavoro"]').map((n) => n.text())
    const visto = () => rispondi.mock.calls.map((c) => c[4] === true)
    return { w, voce, tocca, nota, visto }
}

describe('la carta del permesso (316, P5)', () => {
    it.each(CARTE)('APERTE-04 %s: la nota nelle due lingue, una volta; il sì porta la conferma, il no mai', async (_n, componente, azione) => {
        for (const lingua of LINGUE) {
            i18n.locale.value = lingua
            const { nota, tocca, visto } = carta(componente, azione, { altroLavoro: true })
            expect(nota()).toEqual([PAROLE.altro[lingua]])
            await tocca('unaVolta')
            expect(visto()).toEqual([true])
        }
        const no = carta(componente, azione, { altroLavoro: true })
        await no.tocca('nega')
        expect(no.visto()).toEqual([false])
    })

    it.each(CARTE)('APERTE-05 %s senza l\'evento: nessuna nota e nessuna conferma; la nota arriva a carta aperta', async (_n, componente, azione) => {
        const ieri = carta(componente, azione)
        expect(ieri.nota()).toEqual([])
        await ieri.tocca('unaVolta')
        expect(ieri.visto()).toEqual([false])
        const { w, voce, nota } = carta(componente, azione)
        await w.setProps({ voce: { ...voce, altroLavoro: true } as never })
        expect(nota()).toEqual([PAROLE.altro.it])
        await w.setProps({ voce: { ...voce, altroLavoro: true, esito: { approvato: true } } as never })
        expect(nota()).toEqual([])
    })

    it.each(CARTE)('APERTE-06 %s rifiutata perché il mondo è cambiato: la carta resta, la nota compare, nessun errore, il secondo sì la porta', async (_n, componente, azione) => {
        const { w, tocca, nota, visto } = carta(componente, azione, {}, [{ ok: false, sempreNonSalvato: false, mondoCambiato: true }])
        await tocca('unaVolta')
        expect(nota()).toEqual([PAROLE.altro.it])
        expect(w.find('[data-parte="non-inviata"]').exists()).toBe(false)
        expect(w.get('[data-scelta="unaVolta"]').attributes('disabled')).toBeUndefined()
        await tocca('unaVolta')
        expect(visto()).toEqual([false, true])
    })

    it('APERTE-07 quali carte prendono la nota lo decide solo il PC: senza il segno niente, col segno sempre, con qualunque nome', async () => {
        for (const tipo of ['goal_create', 'evolution_apply', 'uno_mai_visto']) {
            for (const altroLavoro of [undefined, true] as const) {
                const { nota, tocca, visto } = carta(TalosCodiceR4Approvazione, { tipo }, { altroLavoro })
                expect(nota(), tipo).toEqual(altroLavoro ? [PAROLE.altro.it] : [])
                await tocca('unaVolta')
                expect(visto(), tipo).toEqual([altroLavoro === true])
            }
        }
    })

    it('APERTE-14 TALOS è andato avanti: la carta tiene il no e il sì per una volta, senza «Per questa sessione»; una carta normale le ha tutte', async () => {
        const scelte = (w: ReturnType<typeof carta>['w']) => w.findAll('[data-scelta]').map((n) => n.attributes('data-scelta'))
        const [, componente, azione] = CARTE[0]
        const normale = carta(componente, azione, {}, [{ ok: false, sempreNonSalvato: false, mondoCambiato: true }])
        expect(scelte(normale.w)).toEqual(['nega', 'unaVolta', 'sessione'])
        await normale.tocca('unaVolta')
        expect(scelte(normale.w)).toEqual(['nega', 'unaVolta'])
        expect(scelte(carta(componente, azione, { altroLavoro: true }).w)).toEqual(['nega', 'unaVolta'])
        // superata senza altro lavoro: nessuna nota e nessuna conferma, solo le scelte larghe in meno
        const superata = carta(componente, azione, { superato: true })
        expect(scelte(superata.w)).toEqual(['nega', 'unaVolta'])
        expect(superata.nota()).toEqual([])
        await superata.tocca('unaVolta')
        expect(superata.visto()).toEqual([false])
    })

    it('APERTE-15 la nota nata da un rifiuto resta di quella richiesta: un\'altra carta nello stesso posto parte pulita', async () => {
        const { w, voce, tocca, nota } = carta(CARTE[0][1], CARTE[0][2], {}, [{ ok: false, sempreNonSalvato: false, mondoCambiato: true }])
        await tocca('unaVolta')
        expect(nota()).toEqual([PAROLE.altro.it])
        await w.setProps({ voce: { ...voce, requestId: 'q2' } as never })
        expect(nota()).toEqual([])
    })

    const frasi = (w: ReturnType<typeof carta>['w']) => w.findAll('[data-parte="richiesto-di-nuovo"], [data-parte="altro-lavoro"]').map((n) => n.text())
    const FIGLIA = ['di una figlia', TalosCodiceR4Approvazione, { tipo: 'shell', comando: 'ls' }, { figlia: { sessionId: 'f1', chi: 'Ada', politica: null } }] as const

    it.each([...CARTE, FIGLIA])('APERTE-18 %s chiesta di nuovo: la frase nelle due lingue; da sola il sì non porta la conferma e le scelte restano tutte', async (_n, componente, azione, altro: Evento = {}) => {
        const scelte = (w: ReturnType<typeof carta>['w']) => w.findAll('[data-scelta]').map((n) => n.attributes('data-scelta'))
        for (const lingua of LINGUE) {
            i18n.locale.value = lingua
            const { w, tocca, visto } = carta(componente, azione, { ...altro, richiestoDiNuovo: true })
            expect(frasi(w)).toEqual([PAROLE.diNuovo[lingua]])
            expect(scelte(w)).toEqual(scelte(carta(componente, azione, altro).w))
            await tocca('unaVolta')
            expect(visto()).toEqual([false])
        }
    })

    it.each([...CARTE, FIGLIA])('APERTE-19 %s con le due frasi: prima la seconda richiesta, sotto l\'altra; ognuna si annuncia da sola, la conferma segue solo la seconda', async (_n, componente, azione, altro: Evento = {}) => {
        for (const lingua of LINGUE) {
            i18n.locale.value = lingua
            const { w, voce, tocca, visto } = carta(componente, azione, altro)
            const regione = (parte: string) => w.get(`[data-parte="${parte}"]`).element.closest('[role="status"]')
            expect(frasi(w)).toEqual([])
            const vive = w.findAll('[role="status"]').map((n) => n.element)
            await w.setProps({ voce: { ...voce, richiestoDiNuovo: true } as never })
            const prima = regione('richiesto-di-nuovo')
            await w.setProps({ voce: { ...voce, richiestoDiNuovo: true, altroLavoro: true } as never })
            expect(frasi(w)).toEqual([PAROLE.diNuovo[lingua], PAROLE.altro[lingua]])
            // le regioni vive c'erano già, e la frase di prima non si rilegge quando arriva l'altra
            expect(vive).toContain(prima)
            expect(vive).toContain(regione('altro-lavoro'))
            expect(regione('richiesto-di-nuovo')).toBe(prima)
            expect(regione('altro-lavoro')).not.toBe(prima)
            await tocca('unaVolta')
            expect(visto()).toEqual([true])
            await w.setProps({ voce: { ...voce, richiestoDiNuovo: true, altroLavoro: true, esito: { approvato: true } } as never })
            expect(frasi(w)).toEqual([])
        }
    })

    it('APERTE-20 chiesta di nuovo e rifiutata perché il mondo è cambiato: compare anche l\'altra frase, il secondo sì porta la conferma', async () => {
        const { w, tocca, visto } = carta(CARTE[0][1], CARTE[0][2], { richiestoDiNuovo: true }, [{ ok: false, sempreNonSalvato: false, mondoCambiato: true }])
        await tocca('unaVolta')
        expect(frasi(w)).toEqual([PAROLE.diNuovo.it, PAROLE.altro.it])
        await tocca('unaVolta')
        expect(visto()).toEqual([false, true])
    })

    it('APERTE-08 il corpo per il PC: il campo solo su un sì e solo se richiesto', () => {
        for (const scelta of ['unaVolta', 'sessione'] as const) {
            expect(corpoApprovazioneR4('q1', scelta, true)).toMatchObject({ altroLavoroVisto: true })
            expect(corpoApprovazioneR4('q1', scelta)).not.toHaveProperty('altroLavoroVisto')
        }
        expect(corpoApprovazioneR4('q1', 'nega', true)).not.toHaveProperty('altroLavoroVisto')
    })
})

describe('il sì fino al PC (316, P5)', () => {
    const scope = effectScope()
    afterEach(() => scope.stop())
    it('APERTE-09 `APPROVAL_WORLD_CHANGED` torna alla carta senza diventare un errore; il corpo inviato porta la conferma solo quando c\'è', async () => {
        const corpi: Evento[] = []
        let code = 'APPROVAL_WORLD_CHANGED'
        const cliente = {
            richiesta: async (r: { corpo?: string }) => {
                corpi.push(JSON.parse(r.corpo ?? '{}'))
                return { stato: 409, corpo: JSON.stringify({ ok: false, error: { code, message: 'grezzo' } }) }
            },
            apriFlusso: async () => undefined, chiudiFlusso: async () => undefined, addListener: async () => ({ remove: async () => undefined }),
        }
        const conv = scope.run(() => useConversazioneR4({ cliente: cliente as never, cartella: '/w', sessioneId: 's1', attesaRiapertura: () => 0 }))!
        expect(await conv.rispondiApprovazione('q1', 'unaVolta', 'shell')).toEqual({ ok: false, sempreNonSalvato: false, mondoCambiato: true })
        expect(conv.errore.value).toBeNull()
        await conv.rispondiApprovazione('q1', 'unaVolta', 'shell', undefined, true)
        await conv.rispondiApprovazione('q1', 'nega', 'shell', undefined, true)
        expect(corpi.map((c) => c.altroLavoroVisto)).toEqual([undefined, true, undefined])
        code = 'ALTRO'
        expect(await conv.rispondiApprovazione('q1', 'unaVolta', 'shell')).toEqual({ ok: false, sempreNonSalvato: false })
        expect(conv.errore.value).toMatchObject({ code: 'ALTRO' })
    })
})

describe('il piano letto (316, P5)', () => {
    it('APERTE-10 la frase sotto il piano nelle due lingue, con le quattro scelte ancora vive; senza segno niente', () => {
        const proposta = { planId: 'p1', revision: 1, status: 'proposed', text: 'Il piano', at: '2026-12-25T10:00:00.000Z', requestId: 'r1', hash: HASH }
        const monta = (altro: Evento) => mount(TalosCodiceR4Piano, {
            props: { voce: { proposta, esito: null, ...altro } as never },
            global: { provide: { [TALOS_APPROVAZIONI_R4 as symbol]: { decidiPiano: vi.fn(), apriFiglia: vi.fn() } }, stubs: { TalosMobileMessageContent: true } },
        })
        for (const lingua of LINGUE) {
            i18n.locale.value = lingua
            const w = monta({ letto: true })
            expect(w.findAll('[data-parte="letto"]').map((n) => n.text())).toEqual([PAROLE.letto[lingua]])
            expect(w.findAll('[data-decisione]:not([disabled])')).toHaveLength(4)
        }
        expect(monta({}).find('[data-parte="letto"]').exists()).toBe(false)
    })
})

const persona = { id: 'm1', testo: 'Guarda anche i test', immagini: 0 }
const tardiva = (origine: string) => ({ id: `t-${origine}`, testo: 'The user answered requestId q-1 later', immagini: 0, origine, requestId: 'q-1' })
const striscia = (coda: Evento, giroVivo = true) => mount(TalosCodiceR4Coda, {
    props: { coda: statoCodaR4(coda), giroVivo, sessioneId: 's1', richiesta: (async () => ({ stato: 404, corpo: '{}' })) as never, alCompositore: () => undefined },
})

describe('la striscia della coda (316, P5)', () => {
    it('APERTE-11 un permesso trattiene il messaggio: lo dice la testata; altri valori e il PC di prima no', async () => {
        const testata = async (coda: Evento) => {
            const w = striscia(coda)
            await w.get('[data-testid="talos-queue-toggle"]').trigger('click')
            return w.get('[data-testid="talos-queue-hint"]').text()
        }
        for (const lingua of LINGUE) {
            i18n.locale.value = lingua
            expect(await testata({ voci: [persona], inPausa: false, revisione: 1, aspettaLaCarta: 'permesso' })).toBe(PAROLE.prima[lingua])
            for (const aspettaLaCarta of [undefined, 'mcp', 7]) expect(await testata({ voci: [persona], inPausa: false, revisione: 1, aspettaLaCarta })).not.toContain(PAROLE.prima[lingua])
        }
    })

    it('APERTE-12 una risposta in ritardo in pausa: l\'etichetta e il solo «Invia ora»; a coda in moto non si vede', async () => {
        for (const origine of ['risposta-domanda', 'risposta-permesso', 'risposta-piano']) {
            const id = `t-${origine}`
            expect(striscia({ voci: [tardiva(origine)], inPausa: false, revisione: 1 }, false).find('[data-testid="talos-queue-strip"]').exists(), origine).toBe(false)
            const w = striscia({ voci: [tardiva(origine), persona], inPausa: true, revisione: 1 }, false)
            await w.get('[data-testid="talos-queue-toggle"]').trigger('click')
            const riga = w.get(`[data-testid="talos-queue-item-${id}"]`)
            expect(riga.findAll('button').map((b) => b.attributes('data-testid')), origine).toEqual([`talos-queue-primary-${id}`])
            expect(w.html()).not.toContain('requestId')
            // la voce della persona, accanto, tiene il suo menu
            expect(w.get('[data-testid="talos-queue-item-m1"]').findAll('button').length).toBeGreaterThan(1)
            await riga.get('button').trigger('click')
            expect(w.emitted('invia')).toEqual([[id]])
        }
        for (const lingua of LINGUE) {
            i18n.locale.value = lingua
            const w = striscia({ voci: [tardiva('risposta-piano')], inPausa: true, revisione: 1 }, false)
            expect(w.get('[data-testid="talos-queue-text-t-risposta-piano"]').text()).toBe(PAROLE.sceltaInAttesa[lingua])
        }
    })
})
