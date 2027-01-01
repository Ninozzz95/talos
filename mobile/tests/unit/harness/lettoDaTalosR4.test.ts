// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import TalosMobileMessageList from '@/components/chat/TalosMobileMessageList.vue'
import TalosCodiceR4LettoAnnuncio from '@/components/codice/TalosCodiceR4LettoAnnuncio.vue'
import { useTalosLocalization } from '@/i18n'
import { applicaEventoR4, creaConversazioneR4, type ConversazioneR4 } from '@/lib/harness/r4/eventiR4'
import { TALOS_METADATA_LETTO } from '@/lib/harness/r4/lettoChiave'
import { oraSulDispositivo } from '@/lib/remoto/scartoOrologioPc'

/**
 * Riga 316, N1f-P4: «Letto da TALOS alle {ora}» sotto il messaggio che TALOS ha letto a metà lavoro. Gli eventi sono quelli di
 * `codaMessaggiFn` del nucleo (`QueuedMessageDelivered` con `timestamp` in millisecondi); la fila è quella della pagina del PC
 * (`messaggi-in-attesa.js`, `segnaLetto`): messaggi letti uno dopo l'altro hanno una riga sola, sull'ultimo.
 */
type Evento = Record<string, unknown>
const alle = (ore: number, minuti: number) => new Date(2026, 11, 25, ore, minuti, 5).getTime()
const VIA: Evento = { type: 'RunStarted', runId: 'g1', input: { consegna: 'Correggi il test' } }
const DAL_VIVO: Evento = { type: 'CUSTOM', name: 'talos.fine-rigiocata' }
const detto = (delta: string): Evento[] => [{ type: 'TextMessageStart', messageId: `m-${delta}`, role: 'assistant' },
    { type: 'TextMessageContent', messageId: `m-${delta}`, delta }]
const letto = (codaId: string, timestamp?: unknown, altro: Evento = {}): Evento =>
    ({ type: 'QueuedMessageDelivered', testo: `testo ${codaId}`, codaId, autore: 'persona', ...(timestamp === undefined ? {} : { timestamp }), ...altro })
const applica = (eventi: Evento[], da: ConversazioneR4 = creaConversazioneR4()) => eventi.reduce((c, e) => applicaEventoR4(c, e), da)
const segni = (c: ConversazioneR4) => c.messaggi.filter((m) => m.metadata?.[TALOS_METADATA_LETTO])
    .map((m) => [m.id, m.metadata![TALOS_METADATA_LETTO]])

const montati: VueWrapper[] = []
async function asciuga() { for (let i = 0; i < 4; i++) { await flushPromises(); await vi.dynamicImportSettled() } }
async function lista(c: ConversazioneR4, oraMostrata?: (iso: string) => string) {
    const w = mount(TalosMobileMessageList, { props: { messages: c.messaggi, sending: false, ...(oraMostrata ? { oraMostrata } : {}) } })
    montati.push(w)
    await asciuga()
    return w
}
const righe = (w: VueWrapper) => w.findAll('[data-testid="talos-letto"]').map((x) => [x.element.closest('[data-message-id]')?.getAttribute('data-message-id'), x.text()])

beforeEach(async () => { await useTalosLocalization().setMode('it') })
afterEach(async () => { montati.splice(0).forEach((w) => w.unmount()); await useTalosLocalization().setMode('en') })

describe('«Letto da TALOS alle…» (riga 316, N1f-P4)', () => {
    it('LET-01 il messaggio letto a metà lavoro porta l\'ora del PC, una riga sotto la sua bolla; gli altri no', async () => {
        const c = applica([VIA, DAL_VIVO, ...detto('leggo'), letto('a', alle(14, 5)), ...detto('fatto')])
        expect(segni(c)).toEqual([['coda:a', { alle: new Date(alle(14, 5)).toISOString(), quante: 1, dalVivo: true }]])
        const w = await lista(c)
        expect(righe(w)).toEqual([['coda:a', 'Letto da TALOS alle 14:05']])
        await useTalosLocalization().setMode('en')
        await asciuga()
        expect(righe(w)).toEqual([['coda:a', 'Read by TALOS at 14:05']])
    })

    it('LET-02 riaprendo la chat la riga torna con la stessa ora, senza annuncio; l\'evento rimandato non la raddoppia', async () => {
        const eventi = [VIA, ...detto('leggo'), letto('a', alle(9, 7))]
        const c = applica([...eventi, letto('a', alle(9, 7)), letto('a', alle(9, 30)), DAL_VIVO])
        expect(segni(c)).toEqual([['coda:a', { alle: new Date(alle(9, 7)).toISOString(), quante: 1, dalVivo: false }]])
        expect(righe(await lista(c))).toEqual([['coda:a', 'Letto da TALOS alle 09:07']])
    })

    it('LET-03 due messaggi letti insieme: una riga sola, sull\'ultimo; se in mezzo TALOS parla, una per ciascuno', () => {
        const insieme = applica([VIA, DAL_VIVO, ...detto('x'), letto('a', alle(10, 0)), letto('b', alle(10, 1))])
        expect(segni(insieme)).toEqual([['coda:b', { alle: new Date(alle(10, 1)).toISOString(), quante: 2, dalVivo: true }]])
        expect(insieme.messaggi.find((m) => m.id === 'coda:a')).toMatchObject({ content: 'testo a', metadata: { origine: 'r4' } })
        const separati = applica([VIA, DAL_VIVO, letto('a', alle(10, 0)), ...detto('capito'), letto('b', alle(10, 1))])
        expect(segni(separati).map(([id, v]) => [id, (v as { quante: number }).quante])).toEqual([['coda:a', 1], ['coda:b', 1]])
    })

    it('LET-04 mai su una risposta in ritardo, sul risultato di un agente o su un\'origine ignota', () => {
        for (const origine of ['risposta-domanda', 'risposta-permesso', 'origine-di-domani']) {
            expect(segni(applica([VIA, DAL_VIVO, letto('a', alle(10, 0), { origine })])), origine).toEqual([])
        }
        const delega = letto('a', alle(10, 0), { origine: 'delega', childId: 'f1', runId: 'r1', testo: '[Result from sub-agent f1]\nfatto' })
        expect(segni(applica([VIA, DAL_VIVO, delega]))).toEqual([])
        // e non chiude la fila di un altro: il messaggio della persona tiene la sua riga
        expect(segni(applica([VIA, DAL_VIVO, letto('p', alle(10, 0)), letto('a', alle(10, 1), { origine: 'risposta-domanda' })])).map(([id]) => id)).toEqual(['coda:p'])
    })

    it('LET-05 un PC di prima non manda l\'ora: il messaggio c\'è, la riga no, mai un\'ora inventata', async () => {
        for (const ora of [undefined, null, 'ieri', 0, Number.NaN, 9e15]) {
            const c = applica([VIA, DAL_VIVO, letto('a', ora)])
            expect(c.messaggi.at(-1)).toMatchObject({ id: 'coda:a', content: 'testo a', metadata: { origine: 'r4' } })
            expect(segni(c), String(ora)).toEqual([])
        }
    })

    it('LET-06 col PC, l\'ora è quella del dispositivo', async () => {
        const c = applica([VIA, letto('a', alle(14, 5))])
        expect(righe(await lista(c, (iso) => oraSulDispositivo(iso, 10 * 60_000)))).toEqual([['coda:a', 'Letto da TALOS alle 14:15']])
    })

    it('LET-07 il lettore di schermo lo sente dal vivo: uno, poi due in fila; alla riapertura tace', async () => {
        const riaperta = applica([VIA, letto('z', alle(8, 0)), DAL_VIVO])
        const w = mount(TalosCodiceR4LettoAnnuncio, { props: { messaggi: riaperta.messaggi } })
        montati.push(w)
        const voce = () => w.get('[data-testid="talos-letto-annuncio"]')
        await asciuga()
        expect([voce().text(), voce().attributes('role'), voce().attributes('aria-live')]).toEqual(['', 'status', 'polite'])
        const uno = applica([...detto('x'), letto('a', alle(10, 0))], riaperta)
        await w.setProps({ messaggi: uno.messaggi })
        await asciuga()
        expect(voce().text()).toBe('TALOS ha letto il messaggio')
        const due = applica([letto('b', alle(10, 1))], uno)
        await w.setProps({ messaggi: due.messaggi })
        await asciuga()
        expect(voce().text()).toBe('TALOS ha letto 2 messaggi')
        // un altro testo di TALOS non lo ridice; una conversazione aperta con letture già fatte tace
        await w.setProps({ messaggi: applica(detto('y'), due).messaggi })
        await asciuga()
        expect(voce().text()).toBe('TALOS ha letto 2 messaggi')
        const altra = mount(TalosCodiceR4LettoAnnuncio, { props: { messaggi: due.messaggi } })
        montati.push(altra)
        await asciuga()
        expect(altra.text()).toBe('')
    })
})
