import { describe, expect, it } from 'vitest'
import type { ChatTurn } from '@/stores/chat'
import {
    TALOS_ESITO_NON_CONSERVATO,
    talosChiamateSalvate,
    talosStoriaConLeChiamate,
} from '@/lib/chat/storiaConLeChiamate'

/**
 * Il difetto vero, misurato sul Pad il 2026-08-13: dopo un invio WhatsApp
 * riuscito, TALOS diceva «Messaggio inviato ad Antonino Rizzo» **senza chiamare
 * niente** — perché la sua risposta riuscita gli tornava indietro come puro
 * testo. Tre volte di fila, dalla chat e dalla barra.
 */
const CHIAMATA = { id: 'toolu_01', name: 'app_azione', arguments: '{"app":"whatsapp"}' }

describe('talosChiamateSalvate', () => {
    it('rende le chiamate salvate nei metadati', () => {
        expect(talosChiamateSalvate({ tool_calls: [CHIAMATA] })).toEqual([CHIAMATA])
    })

    it('rende vuoto quando non c’è niente da rendere', () => {
        expect(talosChiamateSalvate(undefined)).toEqual([])
        expect(talosChiamateSalvate({})).toEqual([])
        expect(talosChiamateSalvate({ tool_calls: 'app_azione' })).toEqual([])
        expect(talosChiamateSalvate({ tool_calls: [] })).toEqual([])
    })

    /*
     * ⛔ TUTTO O NIENTE. Una chiamata senza `id` diventerebbe un `tool_result`
     * orfano, cioè un 400 al primo messaggio dopo — su una sessione che la
     * persona aveva già. Il caso arriva dai backup e dalle importazioni, dove
     * `metadata` è un sacco aperto.
     */
    /*
     * ⛔⛔ LA SECONDA FORMA, e senza di lei la cura non curava NIENTE.
     *
     * Misurato sul Pad: con la sola prima forma il tool continuava a non
     * partire. Causa: `tool_calls` è l'ULTIMA risposta del modello, e dopo un
     * giro dell'agente riuscito è vuota — cioè proprio i turni che AGISCONO,
     * quelli che insegnavano a mentire, non lasciavano traccia lì.
     */
    it('legge le chiamate AVVENUTE, che è il caso di un giro riuscito', () => {
        expect(talosChiamateSalvate({
            tool_calls_done: [{ name: 'app_azione', arguments: '{"app":"whatsapp"}' }],
        }, 'm7')).toEqual([
            { id: 'm7-0', name: 'app_azione', arguments: '{"app":"whatsapp"}' },
        ])
    })

    it('conia id DIVERSI per messaggi diversi, o la richiesta è invalida', () => {
        const uno = talosChiamateSalvate({ tool_calls_done: [{ name: 'a', arguments: '{}' }] }, 'm1')
        const due = talosChiamateSalvate({ tool_calls_done: [{ name: 'a', arguments: '{}' }] }, 'm2')
        expect(uno[0]!.id).not.toBe(due[0]!.id)
    })

    /*
     * ⛔ LA TERZA FORMA: le conversazioni che la persona AVEVA GIÀ. Senza,
     * una sessione già avvelenata resterebbe avvelenata per sempre.
     */
    it('ricade su `actions_done` per le sessioni scritte prima della cura', () => {
        expect(talosChiamateSalvate({ actions_done: [{ tool: 'app_azione' }] }, 'm3')).toEqual([
            { id: 'm3-a0', name: 'app_azione', arguments: '{}' },
        ])
    })

    it('preferisce la forma più ricca quando ci sono entrambe', () => {
        const chiamate = talosChiamateSalvate({
            tool_calls_done: [{ name: 'app_azione', arguments: '{"testo":"ciao"}' }],
            actions_done: [{ tool: 'app_azione' }],
        }, 'm4')
        expect(chiamate).toHaveLength(1)
        expect(chiamate[0]!.arguments).toBe('{"testo":"ciao"}')
    })

    it('scarta TUTTE le chiamate se anche una sola è malformata', () => {
        expect(talosChiamateSalvate({ tool_calls: [CHIAMATA, { name: 'x', arguments: '{}' }] }))
            .toEqual([])
        expect(talosChiamateSalvate({ tool_calls: [CHIAMATA, { id: '', name: 'x', arguments: '{}' }] }))
            .toEqual([])
        expect(talosChiamateSalvate({ tool_calls: [{ id: 'a', name: 'b', arguments: 42 }] }))
            .toEqual([])
    })
})

describe('talosStoriaConLeChiamate', () => {
    /*
     * ⛔ È QUESTO il test che morde: senza la cura, la storia che il modello
     * riceve contiene la frase «Messaggio inviato» e NESSUNA chiamata — ed è
     * esattamente ciò che gli insegnava a rispondere con una frase.
     */
    it('infila il risultato SUBITO dopo l’assistente che ha chiamato', () => {
        const storia: ChatTurn[] = [
            { role: 'user', content: 'manda un whatsapp ad Antonino Rizzo che dice occhio aperto' },
            { role: 'assistant', content: 'Messaggio inviato.', toolCalls: [CHIAMATA] },
            { role: 'user', content: 'manda un whatsapp ad Antonino Rizzo che dice occhio spento' },
        ]
        const esito = talosStoriaConLeChiamate(storia)
        expect(esito.map((turno) => turno.role)).toEqual(['user', 'assistant', 'tool', 'user'])
        expect(esito[2]).toEqual({
            role: 'tool',
            content: TALOS_ESITO_NON_CONSERVATO,
            toolCallId: 'toolu_01',
            toolName: 'app_azione',
        })
    })

    it('rende un risultato PER OGNI chiamata, nell’ordine del modello', () => {
        const due = [CHIAMATA, { id: 'toolu_02', name: 'device_torch', arguments: '{}' }]
        const esito = talosStoriaConLeChiamate([
            { role: 'assistant', content: 'Fatto.', toolCalls: due },
        ])
        expect(esito.map((turno) => turno.toolCallId)).toEqual([undefined, 'toolu_01', 'toolu_02'])
    })

    it('non tocca una storia senza chiamate', () => {
        const storia: ChatTurn[] = [
            { role: 'user', content: 'ciao' },
            { role: 'assistant', content: 'ciao a te' },
        ]
        expect(talosStoriaConLeChiamate(storia)).toEqual(storia)
    })

    /*
     * ⛔ L'esito segnaposto deve dire di RICHIAMARE. Senza quella riga,
     * «risultato non conservato» è un invito a inventare — cioè il difetto di
     * partenza con un'altra faccia.
     */
    it('l’esito segnaposto dice di richiamare, non di ricordare', () => {
        expect(TALOS_ESITO_NON_CONSERVATO).toMatch(/call the tool again/i)
        expect(TALOS_ESITO_NON_CONSERVATO).toMatch(/do not restate or invent/i)
    })
})

/**
 * STORIA-LINGUA-01..03 — la lingua delle risposte (owner 28/10/2026, «come scrivi o parli»; nucleo r4 b32dfadb8, revisione del Desktop):
 * la lingua che il dispositivo ha sentito o riconosciuto per il messaggio di QUESTO giro (`metadata.lingua_del_messaggio`) entra come
 * nota in coda a quel messaggio, solo in Automatica. Le note dei messaggi di prima NON restano: dopo un messaggio dettato in persiano e
 * uno scritto senza lingua nota, il modello leggeva ancora «l'ultimo è in persiano». Ogni messaggio porta la sua lingua, o nessuna.
 */
describe('un allegato perduto non chiude la chat', () => {
    const storia = [
        { id: 'u1', role: 'user', content: 'guarda questa foto' },
        { id: 'a1', role: 'assistant', content: 'Un gatto.' },
        { id: 'u2', role: 'user', content: 'e questa?' },
    ]
    const foto = { type: 'text', text: 'la seconda foto' }
    async function turni(rotto: string, codice: string) {
        const { talosTurniDallaStoria } = await import('@/lib/chat/storiaConLeChiamate')
        return talosTurniDallaStoria({
            messaggi: storia,
            conAllegati: new Set(['u1', 'u2']),
            pezziDelMessaggio: async (id) => {
                if (id === rotto) throw new Error(codice)
                return [foto] as never
            },
        })
    }
    const PERDUTI = ['TALOS_VAULT_FILE_UNAVAILABLE', 'TALOS_ATTACHMENT_SIZE_MISMATCH', 'TALOS_ATTACHMENT_TEXT_UNAVAILABLE']

    it.each(PERDUTI)('%s su un messaggio passato: si invia, e il modello sa che l\'allegato manca', async (codice) => {
        const esito = await turni('u1', codice)
        expect(esito[0]!.content).toMatch(/^guarda questa foto\n\n\[The attachments of this message can no longer be read/)
        expect(esito[0]!.parts).toBeUndefined()
        expect(esito[2]).toMatchObject({ content: 'e questa?', parts: [foto] })
    })

    it.each(PERDUTI)('%s sul messaggio che parte adesso: l\'invio si ferma e lo dice', async (codice) => {
        await expect(turni('u2', codice)).rejects.toThrow(codice)
    })

    it.each(['TALOS_ATTACHMENT_AUTHORITY_INVALID', 'TALOS_DB_LOCKED'])('%s ferma l\'invio anche su un messaggio passato', async (codice) => {
        await expect(turni('u1', codice)).rejects.toThrow(codice)
    })
})

describe('STORIA-LINGUA la nota della lingua del messaggio nella storia', () => {
    const msg = (id: string, role: string, content: string, lingua?: string) => ({ id, role, content, ...(lingua ? { metadata: { lingua_del_messaggio: lingua } } : {}) })
    const storia = [
        msg('u1', 'user', 'سلام، حالت چطوره؟', 'fa'),
        msg('a1', 'assistant', 'خوبم، ممنون.'),
        msg('u2', 'user', 'Now in English please', 'en'),
    ]
    it('STORIA-LINGUA-01 Automatica: la nota solo sul messaggio di questo giro (l\'ultimo della persona)', async () => {
        const { talosTurniDallaStoria } = await import('@/lib/chat/storiaConLeChiamate')
        const turni = await talosTurniDallaStoria({ messaggi: storia, conAllegati: new Set(), lingua: 'auto' })
        expect(turni.filter((t) => t.role === 'user').map((t) => t.content)).toEqual([
            'سلام، حالت چطوره؟',
            "Now in English please\n\nThe person's last message is in English: reply in English.",
        ])
    })

    it('STORIA-LINGUA-02 l\'ultimo messaggio senza lingua nota: nessuna nota, mai quella di un messaggio di prima', async () => {
        const { talosTurniDallaStoria } = await import('@/lib/chat/storiaConLeChiamate')
        const turni = await talosTurniDallaStoria({ messaggi: [...storia, msg('a2', 'assistant', 'Sure.'), msg('u3', 'user', 'ok')], conAllegati: new Set(), lingua: 'auto' })
        expect(turni.filter((t) => t.role === 'user').map((t) => t.content)).toEqual(['سلام، حالت چطوره؟', 'Now in English please', 'ok'])
    })

    it('STORIA-LINGUA-03 con una lingua scelta, o senza impostazione nota, nessuna nota', async () => {
        const { talosTurniDallaStoria } = await import('@/lib/chat/storiaConLeChiamate')
        for (const lingua of ['it-IT', undefined]) {
            const turni = await talosTurniDallaStoria({ messaggi: storia, conAllegati: new Set(), ...(lingua ? { lingua } : {}) })
            expect(turni.filter((t) => t.role === 'user').map((t) => t.content), String(lingua)).toEqual(['سلام، حالت چطوره؟', 'Now in English please'])
        }
    })
})
