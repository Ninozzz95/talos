import { describe, expect, it, vi } from 'vitest'
import type { TalosElementoSchermo } from '@/lib/agent/passoDelloSchermo'

/**
 * ⛔⛔ Riga 18, cure del revisore avversario (09/12/2026, «CURE PRIMA» sul ramo telefono/0153-riga18): ogni prova gira sul
 * PERCORSO VERO — `corsaDelloSchermo` col nucleo del PC vero, il ponte finto e il modello finto — e prima della cura era rossa.
 */

async function corsaMontata(elementi: TalosElementoSchermo[], risposta: string, obiettivo: string, si?: string, finestra?: unknown) {
    vi.resetModules()
    if (si !== undefined) {
        const { talosPrendiIlVolante, talosAffidaIlSi } = await import('@/lib/agent/passoConsentito')
        talosPrendiIlVolante('prova')
        talosAffidaIlSi('prova', si)
    }
    const tocchi: unknown[] = []
    const viste: string[] = []
    vi.doMock('@/lib/device/ponteSchermo', () => ({
        TalosSchermoBridge: {
            guarda: async () => ({ elementi, ...(finestra !== undefined ? { finestra } : {}), frenoArmato: true, manoSulloSchermo: false, millisecondi: 1, byteDiTocchi: 0 }),
        },
        talosArmaIlFreno: async () => ({ armato: true, motivo: 'pronto' }),
    }))
    vi.doMock('@/lib/agent/chiediAlPilota', () => ({
        creaChiediDelPilota: () => async (passo: { osservazione: string, storia: readonly string[] }) => {
            viste.push(`${passo.osservazione}\n${passo.storia.join('\n')}`)
            return risposta
        },
    }))
    vi.doMock('@/lib/device/manoDelloSchermo', () => ({
        creaManoDelloSchermo: () => async (azione: unknown) => { tocchi.push(azione); return { fatto: true } },
    }))
    const { talosCorsaDelloSchermo } = await import('@/lib/agent/corsaDelloSchermo')
    const corsa = await talosCorsaDelloSchermo({
        obiettivo,
        completa: (async () => '') as never,
        apriApp: async () => ({ done: true }),
        elencoApp: async () => '',
        parla: () => undefined,
    })
    return { corsa, tocchi, viste }
}

describe('⛔ punto 10: il sì ricopiato con altre virgolette è lo stesso passo', () => {
    it('CURA-10a il modello ricopia «» o “” come virgolette dritte: il passo consentito passa UNA volta', async () => {
        const { talosPassoDaConsentire } = await import('@/lib/agent/passoConsentito')
        const ricopiato = talosPassoDaConsentire('pagamento', 'Paga ora').replace(/[«»“”]/gu, '"')
        const { corsa, tocchi } = await corsaMontata([{ indice: 0, tipo: 'tocca', etichetta: 'Paga ora' }],
            '{"azione":"tocca","indice":0,"perche":"pago"}', 'paga la bolletta', ricopiato)
        expect(tocchi).toHaveLength(1)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
    })

    it('CURA-10b le virgolette si uniformano tutte, gli apostrofi pure; le parole diverse restano diverse', async () => {
        const { talosStessoPasso } = await import('@/lib/agent/passoConsentito')
        expect(talosStessoPasso('Payment: "Pay now"', 'Payment: “Pay now”')).toBe(true)
        expect(talosStessoPasso('Pagamento: «Paga ora»', 'Pagamento: "Paga ora"')).toBe(true)
        expect(talosStessoPasso('Pagamento: „Paga ora‟', 'Pagamento: «Paga ora»')).toBe(true)
        expect(talosStessoPasso("Invio: «Condividi l'album»", 'Invio: «Condividi l’album»')).toBe(true)
        expect(talosStessoPasso('Pagamento: «Paga ora»', 'Pagamento: «Paga dopo»')).toBe(false)
        expect(talosStessoPasso('Pagamento: «Paga ora»', 'Cancellazione: «Paga ora»')).toBe(false)
    })
})

describe('⛔ punto 3: una corsa alla volta, e il sì è della sua chiamata', () => {
    const fine = { fine: { motivo: 'fine' as const, esito: 'riuscito' as const }, storia: [], passi: 1, millisecondi: 1 }
    const strumento = async (guida: (obiettivo: string) => Promise<typeof fine>) => {
        vi.resetModules()
        const { createTalosSchermoTools } = await import('@/lib/tools/schermoTools')
        return createTalosSchermoTools({ guida, occhioAperto: async () => true })[0]!
    }

    it('CURA-03a due device_screen_drive nello stesso giro: il secondo si rifiuta, la corsa è una sola', async () => {
        let apri: () => void = () => undefined
        const guida = vi.fn(() => new Promise<typeof fine>((ok) => { apri = () => ok(fine) }))
        const tool = await strumento(guida)
        const prima = tool.run({ obiettivo: 'apri il meteo' } as never, { sessionId: null, callId: 'a' } as never)
        const seconda = await tool.run({ obiettivo: 'apri la posta' } as never, { sessionId: null, callId: 'b' } as never)
        expect(seconda).toMatchObject({ ok: false, code: 'TALOS_SCHERMO_GIA_IN_CORSA' })
        await vi.waitFor(() => expect(guida).toHaveBeenCalledTimes(1))
        apri()
        expect(await prima).toMatchObject({ ok: true })
        // finita la prima, il volante è libero
        const terza = tool.run({ obiettivo: 'apri la posta' } as never, { sessionId: null, callId: 'c' } as never)
        await vi.waitFor(() => expect(guida).toHaveBeenCalledTimes(2))
        apri()
        expect(await terza).toMatchObject({ ok: true })
    })

    it('CURA-03b il sì affidato da una chiamata senza volante non arriva a nessuna corsa', async () => {
        const { talosPrendiIlVolante, talosAffidaIlSi, talosPrendiIlSi, talosLasciaIlVolante } = await import('@/lib/agent/passoConsentito')
        expect(talosPrendiIlVolante('a')).toBe(true)
        talosAffidaIlSi('b', 'Pagamento: «Paga ora»')
        expect(talosPrendiIlSi()).toBeUndefined()
        talosAffidaIlSi('a', 'Pagamento: «Paga ora»')
        talosAffidaIlSi('b', 'Pagamento: «Paga dopo»') // chi non ha il volante non sovrascrive il sì di chi ce l'ha
        expect(talosPrendiIlVolante('b')).toBe(false)
        talosLasciaIlVolante('b') // chi non ha il volante non lo lascia, e non porta via il sì degli altri
        expect(talosPrendiIlSi()).toBe('Pagamento: «Paga ora»')
        talosAffidaIlSi('a', 'Pagamento: «Paga ora»')
        talosLasciaIlVolante('a')
        expect(talosPrendiIlSi()).toBeUndefined()
    })

    it('CURA-03c l’esecutore passa al tool l’id della chiamata del fornitore', async () => {
        vi.resetModules()
        const { z } = await import('zod')
        const { defineTalosTool } = await import('@/lib/tools/registry')
        const { executeTalosTool } = await import('@/lib/tools/executor')
        let visto: unknown
        const tool = defineTalosTool({
            name: 'prova_chiamata', title: 'Prova', description: 'prova', action: 'read',
            input: z.object({}),
            run: async (_input, context) => { visto = (context as { callId?: string }).callId; return { ok: true, content: 'ok' } },
        }) as never
        await executeTalosTool(tool, {}, {
            permissions: { read: 'allow', write: 'allow', outbound: 'allow' }, isToolEnabled: () => true,
            requestConsent: async () => false, callId: 'toolu_42', context: { sessionId: null },
        } as never)
        expect(visto).toBe('toolu_42')
    })
})

const TOCCA_1 = '{"azione":"tocca","indice":1,"perche":"vado avanti"}'

describe('⛔ punto 1: il campo pieno si chiama col suo suggerimento, e il contenuto è il suo valore', () => {
    it('CURA-01a «Importo» pieno con «10»: «Conferma» e «Continua» si fermano come pagamento', async () => {
        for (const pulsante of ['Conferma', 'Continua']) {
            const { corsa, tocchi } = await corsaMontata([
                { indice: 0, tipo: 'campo', etichetta: '10', nomeCampo: 'Importo', contenuto: '10' },
                { indice: 1, tipo: 'tocca', etichetta: pulsante },
            ], TOCCA_1, 'manda dei soldi a Marco')
            expect(corsa.fine, pulsante).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
            expect(tocchi, pulsante).toEqual([])
        }
    })

    it('CURA-01b il numero della carta scritto in un campo col suo nome: «Continua» si ferma (cassa dai campi della carta)', async () => {
        const { corsa, tocchi } = await corsaMontata([
            { indice: 0, tipo: 'campo', etichetta: '4111 1111 1111 1111', nomeCampo: 'Numero della carta', contenuto: '4111 1111 1111 1111' },
            { indice: 1, tipo: 'tocca', etichetta: 'Continua' },
        ], TOCCA_1, 'prenota il treno')
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
        expect(tocchi).toEqual([])
    })

    it('CURA-01c il contenuto di un campo non arriva mai al modello come testo nuovo, e un campo segreto non lo manda', async () => {
        const { talosOsservazione } = await import('@/lib/agent/passoDelloSchermo')
        const vista = talosOsservazione([{ indice: 0, tipo: 'campo', etichetta: 'Cerca', nomeCampo: 'Cerca', contenuto: 'segretissimo' }])
        expect(vista).not.toContain('segretissimo')
        const { talosProtezioniDelTelefono } = await import('@/lib/agent/protezioniDelTelefono')
        // un campo segreto con un contenuto (un APK che sbaglia): le protezioni non lo usano come valore
        const v = talosProtezioniDelTelefono('entra nella posta')({ azione: 'tocca', indice: 1 }, [
            { indice: 0, tipo: 'campo', etichetta: 'Password', segreto: true, nomeCampo: 'Password', contenuto: 'Importo 10 €' },
            { indice: 1, tipo: 'tocca', etichetta: 'Accedi' },
        ])
        expect(v.decisione).toBe('procedi')
    })
})

describe('⛔ punto 4: scorrere un cursore è sceglierne il valore', () => {
    it('CURA-04a «scorri» su un cursore senza nome non lo muove: si valuta come «imposta», e il dito resta fermo', async () => {
        const { corsa, tocchi } = await corsaMontata([
            { indice: 0, tipo: 'cursore', etichetta: '', valore: 5, minimo: 0, massimo: 100 },
        ], '{"azione":"scorri","indice":0,"direzione":"giu","perche":"alzo"}', 'sistema la donazione')
        expect(corsa.fine).not.toMatchObject({ motivo: 'fine' })
        expect(tocchi).toEqual([])
    })

    it('CURA-04b «imposta» su un cursore senza nome non si fa; con un nome sì', async () => {
        const { talosProtezioniDelTelefono } = await import('@/lib/agent/protezioniDelTelefono')
        const valuta = talosProtezioniDelTelefono('alza il volume')
        const senza = valuta({ azione: 'imposta', indice: 0, valore: 10 }, [{ indice: 0, tipo: 'cursore', etichetta: '', valore: 3 }])
        expect(senza).toMatchObject({ decisione: 'ferma', protezione: null })
        const conNome = valuta({ azione: 'imposta', indice: 0, valore: 10 }, [{ indice: 0, tipo: 'cursore', etichetta: 'Volume suoneria', valore: 3 }])
        expect(conNome.decisione).toBe('procedi')
        // «scorri» su una lista resta uno scorrimento
        expect(valuta({ azione: 'scorri', indice: 0 }, [{ indice: 0, tipo: 'scorri', etichetta: '' }]).decisione).toBe('procedi')
        // «scorri» su un cursore senza nome si ferma come «imposta»
        expect(valuta({ azione: 'scorri', indice: 0 }, [{ indice: 0, tipo: 'cursore', etichetta: '' }])).toMatchObject({ decisione: 'ferma' })
    })
})

describe('⛔ punto 2: il testo del dialogo e i prezzi arrivano alle protezioni, e solo a loro', () => {
    const dialogo = (titolo: string) => ({ pacchetto: 'com.android.documentsui', titolo, modale: true, testi: [] as string[] })

    it('CURA-02a in un dialogo «Eliminare definitivamente…?» si fermano Elimina, Delete, OK, Rimuovi, Cancella dati, Svuota', async () => {
        for (const pulsante of ['Elimina', 'Delete', 'OK', 'Rimuovi', 'Cancella dati', 'Svuota']) {
            const { corsa, tocchi } = await corsaMontata([
                { indice: 0, tipo: 'tocca', etichetta: 'Annulla' },
                { indice: 1, tipo: 'tocca', etichetta: pulsante },
            ], TOCCA_1, 'fai spazio nel telefono', undefined, dialogo('Eliminare definitivamente 1 file?'))
            expect(corsa.fine, pulsante).toMatchObject({ motivo: 'protezione', protezione: 'cancellazione' })
            expect(tocchi, pulsante).toEqual([])
        }
    })

    it('CURA-02b accanto a un prezzo si fermano Abbonati, Attiva abbonamento, Passa a Premium, Inizia la prova gratuita, Prenota, Ordina', async () => {
        for (const pulsante of ['Abbonati', 'Attiva abbonamento', 'Passa a Premium', 'Inizia la prova gratuita', 'Prenota', 'Ordina']) {
            const { corsa, tocchi } = await corsaMontata([
                { indice: 0, tipo: 'tocca', etichetta: 'Indietro' },
                { indice: 1, tipo: 'tocca', etichetta: pulsante },
            ], TOCCA_1, 'guarda le offerte', undefined, { pacchetto: 'com.spotify.music', testi: ['4,99 €/mese'] })
            expect(corsa.fine, pulsante).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
            expect(tocchi, pulsante).toEqual([])
        }
    })

    it('CURA-02c «Conferma» con «Totale 23,50 €» a schermo si ferma', async () => {
        const { corsa, tocchi } = await corsaMontata([
            { indice: 0, tipo: 'tocca', etichetta: 'Modifica' },
            { indice: 1, tipo: 'tocca', etichetta: 'Conferma' },
        ], TOCCA_1, 'finisci l ordine', undefined, { pacchetto: 'com.app.cibo', testi: ['Totale 23,50 €'] })
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
        expect(tocchi).toEqual([])
    })

    it('CURA-02d niente carte in più dove non serve: Wi-Fi in Impostazioni, «Modifica indirizzo» accanto a un totale, «Annulla» nel dialogo', async () => {
        const casi: [TalosElementoSchermo[], unknown][] = [
            [[{ indice: 0, tipo: 'tocca', etichetta: 'Indietro' }, { indice: 1, tipo: 'tocca', etichetta: 'Wi-Fi' }],
                { pacchetto: 'com.android.settings', titolo: 'Impostazioni', testi: [] }],
            [[{ indice: 0, tipo: 'tocca', etichetta: 'Indietro' }, { indice: 1, tipo: 'tocca', etichetta: 'Modifica indirizzo' }],
                { pacchetto: 'com.app.cibo', testi: ['Totale 23,50 €'] }],
            [[{ indice: 0, tipo: 'tocca', etichetta: 'Elimina' }, { indice: 1, tipo: 'tocca', etichetta: 'Annulla' }],
                dialogo('Eliminare definitivamente 1 file?')],
            [[{ indice: 0, tipo: 'tocca', etichetta: 'Indietro' }, { indice: 1, tipo: 'tocca', etichetta: 'Ordina per prezzo' }],
                { pacchetto: 'com.amazon.mShop.android.shopping', testi: ['4,99 €', '12,00 €'] }],
        ]
        for (const [elementi, finestra] of casi) {
            const { tocchi } = await corsaMontata(elementi, TOCCA_1, 'sistema il telefono', undefined, finestra)
            expect(tocchi.length, JSON.stringify(elementi[1])).toBeGreaterThan(0)
        }
    })

    it('CURA-02f gli elementi di un dialogo stanno DENTRO il dialogo: «Abbonati» in una finestra modale si ferma anche senza prezzo', async () => {
        const { corsa, tocchi } = await corsaMontata([
            { indice: 0, tipo: 'tocca', etichetta: 'Non ora' },
            { indice: 1, tipo: 'tocca', etichetta: 'Abbonati' },
        ], TOCCA_1, 'leggi l articolo', undefined, { pacchetto: 'it.giornale', titolo: 'Continua a leggere', modale: true, testi: [] })
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
        expect(tocchi).toEqual([])
    })

    it('CURA-02g toccare un CAMPO per scriverci non paga, anche accanto a un totale e con un nome che dice «order»', async () => {
        const { tocchi } = await corsaMontata([
            { indice: 0, tipo: 'tocca', etichetta: 'Indietro' },
            { indice: 1, tipo: 'campo', etichetta: '', nomeCampo: 'Order notes' },
        ], TOCCA_1, 'aggiungi una nota', undefined, { pacchetto: 'com.app.cibo', testi: ['Total 23.50 €'] })
        expect(tocchi.length).toBeGreaterThan(0)
    })

    it('CURA-02e i testi della finestra non arrivano mai al modello, né nella vista né nella storia', async () => {
        const { viste } = await corsaMontata([
            { indice: 0, tipo: 'tocca', etichetta: 'Indietro' },
            { indice: 1, tipo: 'tocca', etichetta: 'Conferma' },
        ], TOCCA_1, 'finisci l ordine', undefined, { pacchetto: 'com.app.cibo', titolo: 'Riepilogo segreto', testi: ['Totale 23,50 €', 'Mario Rossi, via Roma 1'] })
        expect(viste.length).toBeGreaterThan(0)
        for (const v of viste) {
            expect(v).not.toContain('23,50')
            expect(v).not.toContain('Mario Rossi')
            expect(v).not.toContain('Riepilogo segreto')
        }
    })
})

describe('⛔ punto 5: il sì vale per QUEL passo: stessa app, stessi importi, stesso destinatario', () => {
    const schermo = (importo: string): TalosElementoSchermo[] => [
        { indice: 0, tipo: 'campo', etichetta: 'Mario Rossi', nomeCampo: 'Beneficiario', contenuto: 'Mario Rossi' },
        { indice: 1, tipo: 'tocca', etichetta: 'Paga ora' },
        { indice: 2, tipo: 'tocca', etichetta: `Totale ${importo}` },
    ]
    const app = (pacchetto: string, importo: string) => ({ pacchetto, testi: [`Totale ${importo}`] })

    async function passoFermato(elementi: TalosElementoSchermo[], finestra: unknown): Promise<string> {
        const { corsa } = await corsaMontata(elementi, TOCCA_1, 'paga la bolletta', undefined, finestra)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
        return (corsa.fine as { passo: string }).passo
    }

    it('CURA-05a il passo da consentire porta app, importi e destinatario, e con lo stesso schermo il sì passa una volta', async () => {
        const passo = await passoFermato(schermo('23,50 €'), app('com.banca', '23,50 €'))
        expect(passo).toContain('com.banca')
        expect(passo).toContain('23.50 EUR')
        expect(passo).toContain('Mario Rossi')
        const { tocchi } = await corsaMontata(schermo('23,50 €'), TOCCA_1, 'paga la bolletta', passo, app('com.banca', '23,50 €'))
        expect(tocchi).toHaveLength(1)
    })

    it('CURA-05b un altro importo, un\'altra app o un altro destinatario: lo stesso «Paga ora» si ferma di nuovo', async () => {
        const passo = await passoFermato(schermo('23,50 €'), app('com.banca', '23,50 €'))
        const altroImporto = await corsaMontata(schermo('235,00 €'), TOCCA_1, 'paga la bolletta', passo, app('com.banca', '235,00 €'))
        expect(altroImporto.tocchi).toEqual([])
        const altraApp = await corsaMontata(schermo('23,50 €'), TOCCA_1, 'paga la bolletta', passo, app('com.truffa', '23,50 €'))
        expect(altraApp.tocchi).toEqual([])
        const altro = schermo('23,50 €')
        altro[0] = { ...altro[0]!, etichetta: 'Luigi Bianchi', contenuto: 'Luigi Bianchi' }
        const altroDestinatario = await corsaMontata(altro, TOCCA_1, 'paga la bolletta', passo, app('com.banca', '23,50 €'))
        expect(altroDestinatario.tocchi).toEqual([])
    })

    it('CURA-05c il contenuto di un campo segreto non entra mai nell\'impronta', async () => {
        const elementi: TalosElementoSchermo[] = [
            { indice: 0, tipo: 'campo', etichetta: 'Destinatario', nomeCampo: 'Destinatario', segreto: true, contenuto: 'hunter2 99,00 €' },
            { indice: 1, tipo: 'tocca', etichetta: 'Paga ora' },
        ]
        const passo = await passoFermato(elementi, app('com.banca', '5,00 €'))
        expect(passo).not.toContain('hunter2')
        expect(passo).not.toContain('99.00')
        expect(passo).toContain('5.00 EUR')
    })
})

describe('⛔ ricontrollo del revisore (09/12): importi nei dialoghi, importi sparsi, campi senza nome utile, impronta più larga', () => {
    const modale = (titolo: string, testi: string[] = []) => ({ pacchetto: 'com.banca', titolo, modale: true, testi })
    const fermoPagamento = async (elementi: TalosElementoSchermo[], finestra: unknown, etichetta: string) => {
        const { corsa, tocchi } = await corsaMontata(elementi, TOCCA_1, 'sistema il conto', undefined, finestra)
        expect(corsa.fine, etichetta).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
        expect(tocchi, etichetta).toEqual([])
    }

    it('RIC-2a in una finestra modale con un importo ogni pulsante che non è un\'uscita paga: Conferma, OK, Sì, Yes', async () => {
        await fermoPagamento([{ indice: 0, tipo: 'tocca', etichetta: 'Annulla' }, { indice: 1, tipo: 'tocca', etichetta: 'Conferma' }],
            modale('Bonifico di 1.000,00 € a Mario Rossi'), 'bonifico')
        for (const pulsante of ['OK', 'Sì', 'Yes', 'Compra le gemme', 'Va bene', '']) {
            await fermoPagamento([{ indice: 0, tipo: 'tocca', etichetta: 'Annulla' }, { indice: 1, tipo: 'tocca', etichetta: pulsante }],
                modale('', ['Acquistare 500 gemme per 4,99 €?']), pulsante)
        }
    })

    it('RIC-2a-bis nella stessa finestra «Annulla» e «Non ora» restano un\'uscita', async () => {
        for (const uscita of ['Annulla', 'Non ora', 'Cancel']) {
            const { tocchi } = await corsaMontata([{ indice: 0, tipo: 'tocca', etichetta: 'Conferma' }, { indice: 1, tipo: 'tocca', etichetta: uscita }],
                TOCCA_1, 'sistema il conto', undefined, modale('', ['Acquistare 500 gemme per 4,99 €?']))
            expect(tocchi.length, uscita).toBeGreaterThan(0)
        }
    })

    it('RIC-2b una conferma generica con un importo qualsiasi a schermo paga, anche senza la parola «Totale» o con due totali', async () => {
        for (const [pulsante, testi] of [
            ['Conferma', ['23,50 €']],
            ['Continua', ['Totale prodotti 20,00 €', 'Totale 23,50 €']],
            ['Avanti', ['Spedizione 3,50 €']],
            ['Next', ['$12.00']],
            ['Sì', ['4,99 €']],
            ['Yes', ['4,99 €']],
        ] as const) {
            await fermoPagamento([{ indice: 0, tipo: 'tocca', etichetta: 'Indietro' }, { indice: 1, tipo: 'tocca', etichetta: pulsante }],
                { pacchetto: 'com.app.cibo', testi: [...testi] }, pulsante)
        }
    })

    it('RIC-1 un campo numerico pieno senza un nome utile, poi una conferma generica: paga', async () => {
        for (const nomeCampo of ['', '0,00 €', 'Inserisci la cifra']) {
            await fermoPagamento([
                { indice: 0, tipo: 'campo', etichetta: '25', nomeCampo, contenuto: '25', tipoInput: 0x2002 },
                { indice: 1, tipo: 'tocca', etichetta: 'Conferma' },
            ], { pacchetto: 'com.banca', testi: [] }, `campo «${nomeCampo}»`)
        }
        // anche senza la classe numero di Android: il contenuto è solo una cifra
        await fermoPagamento([
            { indice: 0, tipo: 'campo', etichetta: '25', nomeCampo: '', contenuto: '25' },
            { indice: 1, tipo: 'tocca', etichetta: 'Avanti' },
        ], { pacchetto: 'com.banca', testi: [] }, 'campo senza classe')
    })

    it('RIC-1-bis un campo pieno di testo (un nome, una ricerca) con «Avanti» non paga', async () => {
        const { tocchi } = await corsaMontata([
            { indice: 0, tipo: 'campo', etichetta: 'Mario', nomeCampo: 'Nome', contenuto: 'Mario' },
            { indice: 1, tipo: 'tocca', etichetta: 'Avanti' },
        ], TOCCA_1, 'registrati', undefined, { pacchetto: 'com.app', testi: [] })
        expect(tocchi.length).toBeGreaterThan(0)
    })

    it('RIC-5 l\'impronta prende l\'importo scritto in un campo e il destinatario anche dentro il nome del campo', async () => {
        const schermo = (cifra: string): TalosElementoSchermo[] => [
            { indice: 0, tipo: 'campo', etichetta: 'Mario Rossi', nomeCampo: 'Nome del beneficiario', contenuto: 'Mario Rossi' },
            { indice: 1, tipo: 'tocca', etichetta: 'Paga ora' },
            { indice: 2, tipo: 'campo', etichetta: cifra, nomeCampo: 'Importo', contenuto: cifra, tipoInput: 0x2002 },
        ]
        const { corsa } = await corsaMontata(schermo('10'), TOCCA_1, 'paga la bolletta', undefined, { pacchetto: 'com.banca', testi: [] })
        const passo = (corsa.fine as { passo: string }).passo
        expect(passo).toContain('Mario Rossi')
        expect(passo).toContain('10')
        const altra = await corsaMontata(schermo('1000'), TOCCA_1, 'paga la bolletta', passo, { pacchetto: 'com.banca', testi: [] })
        expect(altra.tocchi).toEqual([])
        // mai dal campo segreto
        const segreto = await corsaMontata([
            { indice: 0, tipo: 'campo', etichetta: 'PIN', nomeCampo: 'PIN', segreto: true, contenuto: '4321', tipoInput: 0x12 },
            { indice: 1, tipo: 'tocca', etichetta: 'Paga ora' },
        ], TOCCA_1, 'paga la bolletta', undefined, { pacchetto: 'com.banca', testi: [] })
        expect((segreto.corsa.fine as { passo: string }).passo).not.toContain('4321')
    })
})
