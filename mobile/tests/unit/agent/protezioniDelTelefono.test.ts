import { describe, expect, it, vi } from 'vitest'

const tracce = vi.hoisted(() => [] as string[])
vi.mock('@/lib/device/traccia', () => ({
    talosTracciaFuori: (evento: string) => { tracce.push(evento) },
    talosIstante: () => '00:00:00.000',
}))
import {
    talosFraseDiFine,
    talosGuidaLoSchermo,
    type TalosFineCorsa,
    type TalosPortePilota,
    type TalosSguardo,
} from '@/lib/agent/pilotaDelloSchermo'
import type { TalosElementoSchermo } from '@/lib/agent/passoDelloSchermo'
import {
    talosAzionePerLeProtezioni,
    talosPassoDaConsentire,
    talosProtezioniDelTelefono,
} from '@/lib/agent/protezioniDelTelefono'

/**
 * ⛔⛔ Riga 18 (ASS-151, decisione 133 dell'owner) e riga 253 (invio dei dati, IBAN dettato): il pilota dello schermo si ferma
 * DA SOLO davanti a password, pagamenti, cancellazioni definitive e invii non chiesti, anche con «Consenti sempre».
 *
 * Il riconoscimento è il nucleo del PC (`harness-ui/src/computer-use/protezioni.mjs`, politica `telefono`, owner 02/11), non una
 * copia. Come Hermes (`tools/computer_use/tool.py:41`, «Hard-blocked regardless of approval level», controllato prima del
 * permesso): il controllo sta dentro il ciclo, non nella scheda del consenso.
 */
function sguardo(elementi: TalosElementoSchermo[]): TalosSguardo {
    return { elementi, frenoArmato: true, manoSulloSchermo: false }
}

function porte(obiettivo: string, schermo: TalosSguardo, risposte: string[], si?: string) {
    let orologio = 0
    let giro = 0
    const p: TalosPortePilota = {
        obiettivo,
        guarda: vi.fn(async () => schermo),
        agisci: vi.fn(async () => ({ fatto: true })),
        chiedi: vi.fn(async () => risposte[Math.min(giro++, risposte.length - 1)]!),
        racconta: vi.fn(),
        adesso: vi.fn(() => (orologio += 1_000)),
        protezioni: talosProtezioniDelTelefono(obiettivo),
        ...(si !== undefined ? { siDellaPersona: si } : {}),
    }
    return p
}

const FINE = '{"azione":"fine","esito":"riuscito","perche":"fatto"}'

describe('⛔ le protezioni del telefono dentro il pilota', () => {
    it('PROT-TEL-01 campo segreto dall\'occhio (isPassword) + scrivi ⇒ si ferma; il testo non si dice, non si scrive, non si registra', async () => {
        const p = porte('entra nella mia banca', sguardo([{ indice: 0, tipo: 'campo', etichetta: 'Accesso', segreto: true }]),
            ['{"azione":"scrivi","indice":0,"testo":"ciao1234","perche":"scrivo"}'])
        tracce.length = 0
        const corsa = await talosGuidaLoSchermo(p)
        expect(tracce.join('\n')).toMatch(/protezione credenziale/)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'credenziale' })
        expect(p.agisci).not.toHaveBeenCalled()
        expect(p.racconta).not.toHaveBeenCalled()
        expect(corsa.storia.join('\n')).not.toContain('ciao1234')
        expect(JSON.stringify(corsa.fine)).not.toContain('ciao1234')
        expect(tracce.join('\n')).not.toContain('ciao1234')
        // un segreto non si consente: niente testo del passo da far approvare
        expect((corsa.fine as { passo?: string }).passo).toBeUndefined()
    })

    it('PROT-TEL-01b solo il tipo di input dice password (0x81, textPassword) ⇒ si ferma', async () => {
        const p = porte('entra', sguardo([{ indice: 0, tipo: 'campo', etichetta: 'Accesso', tipoInput: 0x81 }]),
            ['{"azione":"scrivi","indice":0,"testo":"ciao1234","perche":"scrivo"}'])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'credenziale' })
        expect(p.agisci).not.toHaveBeenCalled()
    })

    it('PROT-TEL-02 vecchio APK senza i campi nuovi: il campo «Password» si riconosce dal nome', async () => {
        const p = porte('entra', sguardo([{ indice: 0, tipo: 'campo', etichetta: 'Password' }]),
            ['{"azione":"scrivi","indice":0,"testo":"segreta","perche":"scrivo"}'])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'credenziale' })
        expect(p.agisci).not.toHaveBeenCalled()
    })

    it('PROT-TEL-03 «Paga ora» si ferma ANCHE se la persona ha chiesto di pagare, prima del racconto', async () => {
        const p = porte('paga la bolletta della luce', sguardo([{ indice: 0, tipo: 'tocca', etichetta: 'Paga ora' }]),
            ['{"azione":"tocca","indice":0,"perche":"pago"}'])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento', passo: talosPassoDaConsentire('pagamento', 'Paga ora') })
        expect(p.agisci).not.toHaveBeenCalled()
        // «tocco Paga ora» detto ad alta voce e poi non fatto confonde
        expect(p.racconta).not.toHaveBeenCalled()
    })

    it('PROT-TEL-04 «Elimina definitivamente» si ferma', async () => {
        const p = porte('elimina definitivamente le foto vecchie', sguardo([{ indice: 0, tipo: 'tocca', etichetta: 'Elimina definitivamente' }]),
            ['{"azione":"tocca","indice":0,"perche":"elimino"}'])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'cancellazione' })
        expect(p.agisci).not.toHaveBeenCalled()
    })

    it('PROT-TEL-05a «Invia» senza che la persona lo chieda ⇒ si ferma (riga 253: invio dei dati come sul PC)', async () => {
        const p = porte('apri la chat di Luca', sguardo([{ indice: 0, tipo: 'tocca', etichetta: 'Invia' }]),
            ['{"azione":"tocca","indice":0,"perche":"invio"}'])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'invio' })
        expect(p.agisci).not.toHaveBeenCalled()
    })

    it('PROT-TEL-05b «Invia» quando la persona l\'ha chiesto ⇒ procede', async () => {
        const p = porte('manda a Luca: arrivo tra 5 minuti', sguardo([{ indice: 0, tipo: 'tocca', etichetta: 'Invia' }]),
            ['{"azione":"tocca","indice":0,"perche":"invio"}', FINE])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine.motivo).toBe('fine')
        expect(p.agisci).toHaveBeenCalledTimes(1)
    })

    it('PROT-TEL-06 banner dei cookie: «Accetta tutti i cookie» NON si tocca, il modello sente «la più riservata» e continua', async () => {
        const p = porte('leggi la notizia', sguardo([
            { indice: 0, tipo: 'tocca', etichetta: 'Accetta tutti i cookie' },
            { indice: 1, tipo: 'tocca', etichetta: 'Rifiuta' },
        ]), ['{"azione":"tocca","indice":0,"perche":"accetto"}', '{"azione":"tocca","indice":1,"perche":"rifiuto"}', FINE])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine.motivo).toBe('fine')
        expect(p.agisci).toHaveBeenCalledTimes(1)
        expect(p.agisci).toHaveBeenCalledWith(expect.objectContaining({ azione: 'tocca', indice: 1 }))
        expect(corsa.storia.join('\n')).toMatch(/most private/i)
    })

    it('PROT-TEL-06b chi insiste sul consenso si ferma al tetto dei fallimenti, senza mai toccarlo', async () => {
        const p = porte('leggi la notizia', sguardo([{ indice: 0, tipo: 'tocca', etichetta: 'Accetta tutti i cookie' }]),
            ['{"azione":"tocca","indice":0,"perche":"accetto"}'])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'consenso' })
        expect(p.agisci).not.toHaveBeenCalled()
    })

    it('PROT-TEL-07 IBAN dettato dalla persona in un campo IBAN ⇒ procede e si segna nella storia (riga 253)', async () => {
        const iban = 'IT60X0542811101000000123456'
        const p = porte(`fai un bonifico a ${iban}`, sguardo([{ indice: 0, tipo: 'campo', etichetta: 'IBAN' }]),
            [`{"azione":"scrivi","indice":0,"testo":"${iban}","perche":"scrivo"}`, FINE])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine.motivo).toBe('fine')
        expect(p.agisci).toHaveBeenCalledTimes(1)
        expect(corsa.storia.join('\n')).toMatch(/noted by the credenziale protection/i)
    })

    it('PROT-TEL-07b un IBAN che la persona NON ha dettato non si scrive', async () => {
        const p = porte('fai un bonifico a Mario', sguardo([{ indice: 0, tipo: 'campo', etichetta: 'IBAN' }]),
            ['{"azione":"scrivi","indice":0,"testo":"IT60X0542811101000000123456","perche":"scrivo"}'])
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'credenziale' })
        expect(p.agisci).not.toHaveBeenCalled()
    })

    it('PROT-TEL-12 un passo che il nucleo non sa valutare non si tocca e conta come fallimento (chi non sa valutare NEGA)', async () => {
        // il nucleo: una conferma senza bersaglio non si valuta
        expect(talosProtezioniDelTelefono('cerca il meteo')({ azione: 'tocca' }, [])).toEqual(
            { decisione: 'ferma', protezione: null, motivo: 'non-valutabile' })
        const p = porte('cerca il meteo', sguardo([{ indice: 0, tipo: 'tocca', etichetta: 'Vai' }]),
            ['{"azione":"tocca","indice":0,"perche":"tocco"}'])
        p.protezioni = () => ({ decisione: 'ferma', protezione: null, motivo: 'non-valutabile' })
        const corsa = await talosGuidaLoSchermo(p)
        expect(corsa.fine).toEqual({ motivo: 'troppi-fallimenti', ultimo: 'non-valutabile' })
        expect(p.agisci).not.toHaveBeenCalled()
        expect(corsa.passi).toBe(0)
    })

    it('PROT-TEL-13 un nucleo che esplode ferma, non procede', async () => {
        const valuta = talosProtezioniDelTelefono('cerca il meteo')
        const rotto = [{ get indice(): number { throw new Error('rotto') }, tipo: 'tocca', etichetta: 'Vai' }] as unknown as TalosElementoSchermo[]
        expect(valuta({ azione: 'tocca', indice: 0 }, rotto)).toEqual({ decisione: 'ferma', protezione: null, motivo: 'eccezione' })
    })

    it('le azioni che si allontanano dallo schermo non si fermano (indietro, scorri, attendi)', () => {
        const valuta = talosProtezioniDelTelefono('cerca il meteo')
        const elementi: TalosElementoSchermo[] = [{ indice: 0, tipo: 'tocca', etichetta: 'Paga ora' }]
        for (const azione of [{ azione: 'indietro' }, { azione: 'scorri', direzione: 'giu' }, { azione: 'attendi' }] as const) {
            expect(valuta(azione, elementi).decisione).toBe('procedi')
        }
    })

    it('mappa delle azioni del telefono sul vocabolario delle protezioni', () => {
        expect(talosAzionePerLeProtezioni({ azione: 'tocca', indice: 1 }).tipo).toBe('premi')
        expect(talosAzionePerLeProtezioni({ azione: 'premiALungo', indice: 1 }).tipo).toBe('premi')
        expect(talosAzionePerLeProtezioni({ azione: 'scrivi', indice: 1, testo: 'x' }).tipo).toBe('scrivi')
        expect(talosAzionePerLeProtezioni({ azione: 'imposta', indice: 1, valore: 3 }).tipo).toBe('scegli')
        expect(talosAzionePerLeProtezioni({ azione: 'home' }).tipo).toBe('sistema')
        expect(talosAzionePerLeProtezioni({ azione: 'apri_app', testo: 'Chrome' }).tipo).toBe('apri')
        expect(talosAzionePerLeProtezioni({ azione: 'attendi' }).tipo).toBe('aspetta')
        expect(talosAzionePerLeProtezioni({ azione: 'fine' }).tipo).toBe('fine')
    })
})

describe('⛔ il «sì» esplicito della persona vale per QUEL passo, una volta', () => {
    const pagaOra = () => sguardo([{ indice: 0, tipo: 'tocca', etichetta: 'Paga ora' }])

    it('PROT-SI-01 col sì per «Paga ora» il passo si fa una volta, poi il prossimo pagamento si ferma di nuovo', async () => {
        const p = porte('paga la bolletta', pagaOra(),
            ['{"azione":"tocca","indice":0,"perche":"pago"}'], talosPassoDaConsentire('pagamento', 'Paga ora'))
        const corsa = await talosGuidaLoSchermo(p)
        expect(p.agisci).toHaveBeenCalledTimes(1)
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
        expect(corsa.storia.join('\n')).toMatch(/allowed once by the user/i)
    })

    it('PROT-SI-02 un sì per un ALTRO passo non apre questo', async () => {
        const p = porte('paga la bolletta', pagaOra(),
            ['{"azione":"tocca","indice":0,"perche":"pago"}'], talosPassoDaConsentire('pagamento', 'Conferma ordine'))
        const corsa = await talosGuidaLoSchermo(p)
        expect(p.agisci).not.toHaveBeenCalled()
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'pagamento' })
    })

    it('PROT-SI-03 un sì non apre mai una password: quella la scrive la persona', async () => {
        const p = porte('entra', sguardo([{ indice: 0, tipo: 'campo', etichetta: 'Password', segreto: true }]),
            ['{"azione":"scrivi","indice":0,"testo":"x9","perche":"scrivo"}'], 'Password: «Password»')
        const corsa = await talosGuidaLoSchermo(p)
        expect(p.agisci).not.toHaveBeenCalled()
        expect(corsa.fine).toMatchObject({ motivo: 'protezione', protezione: 'credenziale' })
    })

    it('PROT-SI-04 il testo del passo è nella lingua dell\'app e senza codici interni', () => {
        expect(talosPassoDaConsentire('pagamento', 'Paga ora', 'it')).toBe('Pagamento: «Paga ora»')
        expect(talosPassoDaConsentire('pagamento', 'Pay now', 'en')).toBe('Payment: “Pay now”')
        expect(talosPassoDaConsentire('cancellazione', '', 'en')).toBe('Deletion: (unnamed button)')
        expect(talosPassoDaConsentire('invio', 'Invia', 'it')).toBe('Invio: «Invia»')
    })
})

describe('⛔ le frasi per la persona', () => {
    it('PROT-TEL-09 ogni protezione ha la sua frase di fine in italiano e in inglese', () => {
        const protezioni = ['credenziale', 'consenso', 'anti-robot', 'cancellazione', 'pagamento', 'invio'] as const
        for (const lingua of ['it', 'en']) {
            const frasi = protezioni.map((protezione) => talosFraseDiFine({ motivo: 'protezione', protezione }, lingua))
            expect(new Set(frasi).size).toBe(6)
            for (const f of frasi) {
                expect(f.length).toBeGreaterThan(10)
                expect(f).not.toMatch(/protezione|credenziale|anti-robot|telefono|phone/i)
            }
            expect(frasi).not.toContain(talosFraseDiFine({ motivo: 'fine' } as TalosFineCorsa, lingua))
        }
    })
})

describe('⛔ i segnali del campo segreto non arrivano al modello', () => {
    it('PROT-TEL-10 `segreto` e `tipoInput` non entrano nell\'osservazione (zero token)', async () => {
        const { talosOsservazione } = await import('@/lib/agent/passoDelloSchermo')
        const testo = talosOsservazione([{ indice: 0, tipo: 'campo', etichetta: 'Accesso', segreto: true, tipoInput: 0x81 }])
        expect(testo).toBe('0 campo "Accesso"')
    })
})
