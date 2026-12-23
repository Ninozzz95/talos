// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'

const ascolti: Record<string, () => void> = {}
vi.mock('@capacitor/app', () => ({
    App: { addListener: vi.fn(async (evento: string, cb: () => void) => { ascolti[evento] = cb; return { remove: async () => undefined } }) },
}))
const uscita = vi.fn(async () => undefined)
vi.mock('@/services/appUpdates', async (originale) => ({
    ...(await originale<typeof import('@/services/appUpdates')>()),
    talosUscitaPerAggiornamento: () => uscita(),
}))
const trasferimenti = vi.hoisted(() => ({ stato: null as unknown as { active: boolean } }))
vi.mock('@/stores/modelTransfers', async () => {
    const { reactive: r } = await import('vue')
    trasferimenti.stato = r({ active: false })
    return { talosModelTransfers: trasferimenti.stato }
})

import { talosApplicaStatoAggiornamenti, talosAzzeraAggiornamentiPerTest } from '@/services/appUpdates'
import { talosAvviaCablaggioAggiornamenti, talosLavoriInCorso, talosMomentoCalmo } from '@/lib/updates/avvioAggiornamenti'
import { talosSegnaleAggiornamento } from '@/lib/updates/segnaleAggiornamento'
import { talosSegnaVoce } from '@/lib/voce/voceInCorso'

/*
 * Owner 02/12/2026 (giudice v3053, variante B): il cassetto sale dal basso su QUALUNQUE schermata, anche dentro Codice, e aspetta
 * SEMPRE la fine di: turno (chat o Codice), carta dei permessi aperta, voce, trasferimento. Una volta sola per ciascuna cosa da dire;
 * chiuso, resta il segnale. «Domani» lo rimanda di 24 ore; «Salta» non vale per le versioni di sicurezza.
 * Owner 22/10 (3): «Al prossimo avvio» s'installa all'uscita da TALOS, solo se niente lavora.
 */
const chatScrive = ref(false)
const carta = ref(false)
const occupazione = { chatAlLavoro: () => chatScrive.value, cartaAperta: () => carta.value }
let stacca: (() => void) | null = null
const UN_GIORNO = 24 * 60 * 60 * 1000

beforeEach(() => {
    localStorage.clear()
    chatScrive.value = false
    carta.value = false
    trasferimenti.stato.active = false
    talosSegnaVoce('prova', false)
    Object.assign(talosSegnaleAggiornamento, { visibile: false, fallita: false, nuova: false, aperto: false, codiceAlLavoro: false })
})
afterEach(() => {
    stacca?.()
    stacca = null
    talosAzzeraAggiornamentiPerTest()
    uscita.mockClear()
    vi.useRealTimers()
})

describe('lavori che il cassetto aspetta', () => {
    it('UPD-BUSY-01 turno della chat, turno del Codice, carta, voce, trasferimento: si contano tutti', () => {
        expect(talosLavoriInCorso(occupazione)).toBe(0)
        chatScrive.value = true
        talosSegnaleAggiornamento.codiceAlLavoro = true
        carta.value = true
        talosSegnaVoce('prova', true)
        trasferimenti.stato.active = true
        expect(talosLavoriInCorso(occupazione)).toBe(5)
    })

    it('UPD-BUSY-02 calmo = visibile e senza lavori, su QUALUNQUE schermata (variante B)', () => {
        expect(talosMomentoCalmo(occupazione)).toBe(true)
        expect(talosMomentoCalmo(occupazione, false)).toBe(false)
        for (const accendi of [
            () => { chatScrive.value = true },
            () => { talosSegnaleAggiornamento.codiceAlLavoro = true },
            () => { carta.value = true },
            () => { talosSegnaVoce('prova', true) },
            () => { trasferimenti.stato.active = true },
        ]) {
            accendi()
            expect(talosMomentoCalmo(occupazione)).toBe(false)
            chatScrive.value = false
            talosSegnaleAggiornamento.codiceAlLavoro = false
            carta.value = false
            talosSegnaVoce('prova', false)
            trasferimenti.stato.active = false
            expect(talosMomentoCalmo(occupazione)).toBe(true)
        }
    })
})

/** Accende un lavoro, fa arrivare la versione, controlla che il cassetto aspetti e salga appena il lavoro finisce. */
async function aspettaLaFineDi(accendi: () => void, spegni: () => void): Promise<void> {
    stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
    accendi()
    talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52' })
    await nextTick()
    expect(talosSegnaleAggiornamento.visibile).toBe(true)
    expect(talosSegnaleAggiornamento.aperto).toBe(false)
    spegni()
    await nextTick()
    expect(talosSegnaleAggiornamento.aperto).toBe(true)
}

describe('il cassetto sale da solo, ma aspetta la fine del lavoro', () => {
    it('UPD-WAIT-01 turno della chat', async () => {
        await aspettaLaFineDi(() => { chatScrive.value = true }, () => { chatScrive.value = false })
    })

    it('UPD-WAIT-02 turno del Codice', async () => {
        await aspettaLaFineDi(() => { talosSegnaleAggiornamento.codiceAlLavoro = true }, () => { talosSegnaleAggiornamento.codiceAlLavoro = false })
    })

    it('UPD-WAIT-03 carta dei permessi aperta (anche a turno finito)', async () => {
        await aspettaLaFineDi(() => { carta.value = true }, () => { carta.value = false })
    })

    it('UPD-WAIT-04 voce (microfono aperto o lettura ad alta voce)', async () => {
        await aspettaLaFineDi(() => { talosSegnaVoce('prova', true) }, () => { talosSegnaVoce('prova', false) })
    })

    it('UPD-WAIT-05 trasferimento di un modello', async () => {
        await aspettaLaFineDi(() => { trasferimenti.stato.active = true }, () => { trasferimenti.stato.active = false })
    })

    it('UPD-WAIT-06 chiuso dalla persona non risale per la stessa versione; resta il segnale', async () => {
        await aspettaLaFineDi(() => { chatScrive.value = true }, () => { chatScrive.value = false })
        talosSegnaleAggiornamento.aperto = false
        chatScrive.value = true
        await nextTick()
        chatScrive.value = false
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        expect(talosSegnaleAggiornamento.visibile).toBe(true)
    })

    it('UPD-WAIT-08 già aperto dalla persona quando arriva la versione: l\'ha vista, chiuso non risale', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosSegnaleAggiornamento.aperto = true
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52' })
        await nextTick()
        talosSegnaleAggiornamento.aperto = false
        chatScrive.value = true
        await nextTick()
        chatScrive.value = false
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        expect(talosSegnaleAggiornamento.visibile).toBe(true)
    })

    it('UPD-WAIT-07 all\'uscita da TALOS si chiede l\'installazione solo se niente lavora, carta compresa', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        carta.value = true
        ascolti.pause?.()
        expect(uscita).not.toHaveBeenCalled()
        carta.value = false
        ascolti.pause?.()
        expect(uscita).toHaveBeenCalledTimes(1)
    })

    it('UPD-BUSY-05 la scartata ha il segnale «fallita» e sale una volta per il suo motivo', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({ fase: 'FALLITA', versione: '0.1.44', motivo: 'firma' })
        await nextTick()
        expect(talosSegnaleAggiornamento.fallita).toBe(true)
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })
})

describe('versione uscita, non ancora scaricata', () => {
    it('UPD-FOUND-01 trovata e verificata: il segnale dice «nuova» e il cassetto sale; scaricata, risale per «pronta»', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({ fase: 'IN_SCARICAMENTO', versione: '0.1.52' })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(true)
        expect(talosSegnaleAggiornamento.nuova).toBe(true)
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
        talosSegnaleAggiornamento.aperto = false
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA' })
        await nextTick()
        expect(talosSegnaleAggiornamento.nuova).toBe(false)
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })

    it('UPD-FOUND-02 in scaricamento senza versione nota: niente da dire', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({ fase: 'IN_SCARICAMENTO' })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(false)
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
    })
})

describe('già aggiornata: niente da dire (riga 280)', () => {
    it('UPD-UPTODATE-01 il controllo dice «sei all\'ultima»: né segnale né cassetto, neanche a fase AGGIORNATA già vista', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        // «Controlla ora» → aggiornata: il nativo lascia NESSUNA, senza versione trovata
        talosApplicaStatoAggiornamenti({ fase: 'NESSUNA', installata: '0.1.54', versione: null, ultimoControllo: Date.now() })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(false)
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        talosApplicaStatoAggiornamenti({ fase: 'AGGIORNATA', appenaAggiornata: null })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(false)
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
    })

    it('UPD-UPTODATE-02 «Aggiornata» si dice una volta; vista, non risale più, neanche dopo un turno', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({ fase: 'AGGIORNATA', installata: '0.1.54', appenaAggiornata: '0.1.54' })
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
        talosSegnaleAggiornamento.aperto = false
        talosApplicaStatoAggiornamenti({ fase: 'NESSUNA', appenaAggiornata: null })
        chatScrive.value = true
        await nextTick()
        chatScrive.value = false
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(false)
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
    })
})

describe('«Domani» e «Salta»', () => {
    it('UPD-LATER-01 rimandata a domani: non sale prima, sale una volta dopo le 24 ore; il segnale resta', async () => {
        vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
        vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52', rimandataFino: Date.now() + UN_GIORNO })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(true)
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        vi.advanceTimersByTime(UN_GIORNO - 60_000)
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        vi.advanceTimersByTime(2 * 60_000)
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })

    it('UPD-LATER-03 già salito e chiuso con «Domani»: scaduto il rinvio risale una volta', async () => {
        vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
        vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52' })
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
        talosSegnaleAggiornamento.aperto = false
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52', rimandataFino: Date.now() + UN_GIORNO })
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        vi.advanceTimersByTime(UN_GIORNO + 60_000)
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })

    it('UPD-LATER-02 scaduto il rinvio ma con un turno in corso: aspetta anche lì', async () => {
        vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52', rimandataFino: Date.now() + 1000 })
        chatScrive.value = true
        vi.advanceTimersByTime(5000)
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        chatScrive.value = false
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })

    it('UPD-SKIP-01 versione saltata: né cassetto né segnale; la versione dopo sì', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({ fase: 'PRONTA', versione: '0.1.52', saltata: '0.1.52' })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(false)
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        talosApplicaStatoAggiornamenti({ fase: 'IN_SCARICAMENTO', versione: '0.1.53' })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(true)
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })

    it('UPD-SKIP-02 versione di sicurezza: un salto non vale, il cassetto sale lo stesso', async () => {
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({
            fase: 'PRONTA', versione: '0.1.52', saltata: '0.1.52',
            note: { en: ['Fixes a hole.'], it: ['Chiude un buco.'], sicurezza: true },
        })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(true)
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })

    it('UPD-SKIP-03 versione di sicurezza rimandata a domani: tace 24 ore, poi risale anche se saltata', async () => {
        vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
        vi.setSystemTime(new Date('2026-12-10T10:00:00Z'))
        stacca = await talosAvviaCablaggioAggiornamenti(occupazione)
        talosApplicaStatoAggiornamenti({
            fase: 'IN_SCARICAMENTO', versione: '0.1.54', saltata: '0.1.54', rimandataFino: Date.now() + UN_GIORNO,
            note: { en: ['Fixes a hole.'], it: ['Chiude un buco.'], sicurezza: true },
        })
        await nextTick()
        expect(talosSegnaleAggiornamento.visibile).toBe(true)
        expect(talosSegnaleAggiornamento.aperto).toBe(false)
        vi.advanceTimersByTime(UN_GIORNO + 60_000)
        await nextTick()
        expect(talosSegnaleAggiornamento.aperto).toBe(true)
    })
})
