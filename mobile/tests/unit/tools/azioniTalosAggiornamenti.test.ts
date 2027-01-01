// @vitest-environment jsdom
/** Secondo blocco, gli aggiornamenti: rimandare, saltare, installare all'uscita. Riavviare ora e il permesso restano alla persona. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const finti = vi.hoisted(() => {
    const vuoto = () => ({
        fase: 'PRONTA', installata: '0.1.55', versione: '0.1.56' as string | null, permessoConcesso: true, soloWifi: true, avvisami: true,
        saltata: null as string | null, rimandataFino: null as number | null, allUscita: false, modo: 'scarica',
    })
    return { vuoto, stato: vuoto(), sicurezza: false, muto: false, chiamate: [] as string[] }
})
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }))
vi.mock('@/services/appUpdates', () => {
    const scrive = (nome: string, cambia: () => void) => async () => {
        finti.chiamate.push(nome)
        if (!finti.muto) cambia()
        return true
    }
    return {
        talosAggiornamenti: finti.stato,
        talosRileggiAggiornamenti: async () => {},
        talosVersioneDiSicurezza: () => finti.sicurezza,
        talosModoAggiornamenti: () => finti.stato.modo,
        talosRimandaADomani: scrive('rimanda', () => { finti.stato.rimandataFino = Date.now() + 1000 }),
        talosSaltaVersione: scrive('salta', () => { finti.stato.saltata = finti.stato.versione }),
        talosAnnullaSalto: scrive('annulla', () => { finti.stato.saltata = null }),
        talosAlProssimoAvvio: scrive('uscita', () => { finti.stato.allUscita = true }),
        talosImpostaAggiornamenti: async (scelte: object) => { Object.assign(finti.stato, scelte) },
        talosImpostaModoAggiornamenti: async (modo: string) => { finti.stato.modo = modo },
        talosControllaOra: async () => {},
    }
})

import { __resetTalosI18nForTests } from '@/i18n'
import { talosImpostazioniDelTelefono } from '@/lib/tools/azioniTalos/impostazioni'
import { valoreSullaScheda } from '@/lib/tools/azioniTalos/scheda'
import { banco, inItaliano } from './azioniTalosBanco'

const { carta, fai, scrive, chiedeSempre } = banco()

beforeAll(inItaliano)
afterAll(() => { __resetTalosI18nForTests() })
beforeEach(() => {
    Object.assign(finti.stato, finti.vuoto())
    Object.assign(finti, { sicurezza: false, muto: false, chiamate: [] })
})

it('rimandare a domani si può chiedere', async () => {
    expect(scrive('updates.postpone')).toBe(true)
    expect(await carta('updates.postpone')).toBe('Rimanda a domani l’avviso della versione 0.1.56.')
    expect(await fai('updates.postpone')).toMatchObject({ ok: true })
    finti.stato.versione = null
    expect(await carta('updates.postpone')).toBeNull()
})

it('⛔ saltare una versione chiede ogni volta, dice quale, e si annulla', async () => {
    expect(await chiedeSempre('updates.skip')).toBe(true)
    expect(await carta('updates.skip')).toBe('Salta la versione 0.1.56: TALOS non la proporrà più, finché non ne esce un’altra.')
    expect(await fai('updates.skip')).toMatchObject({ ok: true })
    expect(finti.stato.saltata).toBe('0.1.56')
    expect(await carta('updates.unskip')).toBe('Torna a proporre la versione 0.1.56.')
    expect(await fai('updates.unskip')).toMatchObject({ ok: true })
    expect((await fai('updates.unskip')).ok).toBe(false)
})

it('⛔ una versione che cura la sicurezza non si salta', async () => {
    finti.sicurezza = true
    expect(await carta('updates.skip')).toBeNull()
    expect((await fai('updates.skip')).content).toContain('security')
    expect(finti.chiamate).toEqual([])
})

it('⛔ installare all’uscita chiede ogni volta, e solo con la versione già scaricata e il permesso già dato', async () => {
    expect(await chiedeSempre('updates.next_start')).toBe(true)
    expect(await carta('updates.next_start')).toBe('Installa la versione 0.1.56 quando lasci TALOS: al prossimo avvio trovi quella nuova.')
    expect(await fai('updates.next_start')).toMatchObject({ ok: true })
    expect(finti.stato.allUscita).toBe(true)
    finti.stato.permessoConcesso = false
    expect((await fai('updates.next_start')).content).toContain('settings.updates')
    finti.stato.permessoConcesso = true
    finti.stato.fase = 'IN_SCARICAMENTO'
    expect((await fai('updates.next_start')).ok).toBe(false)
    expect(finti.chiamate).toEqual(['uscita'])
})

it.each(['updates.skip', 'updates.next_start'])('⛔ %s: se dopo la carta la versione è un’altra non si tocca niente', async (name) => {
    await carta(name)
    finti.stato.versione = '0.1.57'
    expect(await fai(name)).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    expect(finti.chiamate).toEqual([])
})

it.each(['updates.postpone', 'updates.skip', 'updates.next_start'])('⛔ %s: se Android non risponde non si dice fatto', async (name) => {
    finti.muto = true
    expect((await fai(name)).ok).toBe(false)
})

it('le preferenze si leggono e si cambiano; il modo e la rete a consumo chiedono ogni volta', async () => {
    const voci = talosImpostazioniDelTelefono({} as never)
    const modo = voci['set.updates_mode']
    expect([modo.leggi(), modo.valori()]).toEqual(['download', ['download', 'notify', 'off']])
    await modo.scrivi('notify')
    expect(finti.stato.modo).toBe('avvisa')
    // off toglie le cure di sicurezza, download può spendere rete; notify avvisa e basta
    expect(['off', 'download', 'notify'].map((valore) => modo.confermaSempre!(valore))).toEqual([true, true, false])
    expect(valoreSullaScheda('notify')).toBe('avvisa soltanto')
    const rete = voci['set.updates_wifi_only']
    expect([rete.confermaSempre!('off'), rete.confermaSempre!('on')]).toEqual([true, false])
    await rete.scrivi('off')
    expect(finti.stato.soloWifi).toBe(false)
    await voci['set.updates_notices'].scrivi('off')
    expect(finti.stato.avvisami).toBe(false)
})
