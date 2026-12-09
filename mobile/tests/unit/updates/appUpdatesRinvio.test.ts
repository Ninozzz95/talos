import { afterEach, describe, expect, it, vi } from 'vitest'

const nativo = vi.hoisted(() => ({
    rinvio: vi.fn(async (opzioni: Record<string, unknown>) => ({ ...opzioni })),
    impostazioni: vi.fn(async (opzioni: Record<string, unknown>) => ({ ...opzioni })),
}))
vi.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => true },
    registerPlugin: () => nativo,
}))

import {
    talosAggiornamenti,
    talosAggiornamentoDaMostrare,
    talosAnnullaSalto,
    talosApplicaStatoAggiornamenti,
    talosAzzeraAggiornamentiPerTest,
    talosImpostaModoAggiornamenti,
    talosModoAggiornamenti,
    talosRimandaADomani,
    talosSaltaVersione,
    talosVersioneDiSicurezza,
} from '@/services/appUpdates'

/*
 * Owner 02/12/2026 (v3053): per rimandare solo «Domani»; le versioni di sicurezza non si saltano; gli aggiornamenti automatici hanno
 * tre scelte, Scarica e avvisa / Solo avvisa / Spento. Il rinvio e il salto li tiene il nativo (lo stato non sta in due posti): così
 * anche la notifica di sistema li rispetta.
 */
afterEach(() => {
    talosAzzeraAggiornamentiPerTest()
    nativo.rinvio.mockClear()
    nativo.impostazioni.mockClear()
})

const UN_GIORNO = 24 * 60 * 60 * 1000

describe('rinvio e salto', () => {
    it('UPD-SRV-07 copia saltata, rimandataFino, scaricaDaSola e la priorità di sicurezza delle note firmate', () => {
        talosApplicaStatoAggiornamenti({
            versione: '0.1.52', saltata: '0.1.51', rimandataFino: 5000, scaricaDaSola: false,
            note: { en: ['A'], it: ['B'], sicurezza: true },
        })
        expect(talosAggiornamenti.saltata).toBe('0.1.51')
        expect(talosAggiornamenti.rimandataFino).toBe(5000)
        expect(talosAggiornamenti.scaricaDaSola).toBe(false)
        expect(talosVersioneDiSicurezza()).toBe(true)
        talosApplicaStatoAggiornamenti({ note: { en: ['A'], it: ['B'], sicurezza: 'sì' as never } })
        expect(talosVersioneDiSicurezza()).toBe(false)
        talosApplicaStatoAggiornamenti({ saltata: null, rimandataFino: null })
        expect(talosAggiornamenti.saltata).toBeNull()
        expect(talosAggiornamenti.rimandataFino).toBeNull()
        // «Annulla» scrive '' nel nativo (UPD-SRV-09): tornato indietro, vale «nessuna saltata», non una stringa vuota
        talosApplicaStatoAggiornamenti({ saltata: '0.1.51' })
        talosApplicaStatoAggiornamenti({ saltata: '' })
        expect(talosAggiornamenti.saltata).toBeNull()
    })

    it('UPD-SRV-08 «Domani» = fra 24 ore esatte', async () => {
        await talosRimandaADomani(1_000)
        expect(nativo.rinvio).toHaveBeenCalledWith({ rimandataFino: 1_000 + UN_GIORNO })
        expect(talosAggiornamenti.rimandataFino).toBe(1_000 + UN_GIORNO)
    })

    it('UPD-SRV-09 «Salta» salta la versione trovata; «Annulla» la toglie', async () => {
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52' })
        expect(await talosSaltaVersione()).toBe(true)
        expect(nativo.rinvio).toHaveBeenLastCalledWith({ saltata: '0.1.52' })
        expect(talosAggiornamentoDaMostrare(talosAggiornamenti)).toBe(false)
        await talosAnnullaSalto()
        expect(nativo.rinvio).toHaveBeenLastCalledWith({ saltata: '' })
    })

    it('UPD-SRV-10 una versione di sicurezza NON si salta: nessuna chiamata al nativo, e un salto vecchio non la nasconde', async () => {
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52', note: { en: ['A'], it: ['B'], sicurezza: true } })
        expect(await talosSaltaVersione()).toBe(false)
        expect(nativo.rinvio).not.toHaveBeenCalled()
        talosApplicaStatoAggiornamenti({ saltata: '0.1.52' })
        expect(talosAggiornamentoDaMostrare(talosAggiornamenti)).toBe(true)
    })

    it('UPD-SRV-11 senza versione trovata non si salta niente', async () => {
        expect(await talosSaltaVersione()).toBe(false)
        expect(nativo.rinvio).not.toHaveBeenCalled()
    })

    it('UPD-SRV-12 trovata e non ancora scaricata ha qualcosa da dire; senza versione no', () => {
        expect(talosAggiornamentoDaMostrare({ fase: 'IN_SCARICAMENTO', appenaAggiornata: null, versione: '0.1.52' })).toBe(true)
        expect(talosAggiornamentoDaMostrare({ fase: 'IN_SCARICAMENTO', appenaAggiornata: null, versione: null })).toBe(false)
    })
})

describe('tre scelte per gli aggiornamenti automatici', () => {
    it('UPD-SRV-13 il modo si legge da automatici + scaricaDaSola', () => {
        talosApplicaStatoAggiornamenti({ automatici: true, scaricaDaSola: true })
        expect(talosModoAggiornamenti()).toBe('scarica')
        talosApplicaStatoAggiornamenti({ automatici: true, scaricaDaSola: false })
        expect(talosModoAggiornamenti()).toBe('avvisa')
        talosApplicaStatoAggiornamenti({ automatici: false, scaricaDaSola: true })
        expect(talosModoAggiornamenti()).toBe('spento')
        talosApplicaStatoAggiornamenti({ automatici: false, scaricaDaSola: false })
        expect(talosModoAggiornamenti()).toBe('spento')
    })

    it('UPD-SRV-14 il modo si scrive come una coppia sola', async () => {
        await talosImpostaModoAggiornamenti('avvisa')
        expect(nativo.impostazioni).toHaveBeenLastCalledWith({ automatici: true, scaricaDaSola: false })
        await talosImpostaModoAggiornamenti('scarica')
        expect(nativo.impostazioni).toHaveBeenLastCalledWith({ automatici: true, scaricaDaSola: true })
        await talosImpostaModoAggiornamenti('spento')
        expect(nativo.impostazioni).toHaveBeenLastCalledWith({ automatici: false })
    })
})
