// @vitest-environment jsdom
/** Secondo blocco, voce, accessi e icona. Registrare una voce, dettare e accedere resta alla persona. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const finti = vi.hoisted(() => ({
    voci: [] as { id: string, name: string, compatible: boolean }[],
    installata: false,
    peso: 9e7,
    scarica: (async () => ({ ok: true })) as () => Promise<unknown>,
    parla: { value: null as string | null },
    muta: false,
    chatgpt: { collegato: true, email: 'io@example.com', pianoAbilitato: true, accessoInCorso: false },
    revoca: true,
    icona: null as { target: string } | null,
    chiamate: [] as string[],
}))
vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }))
vi.mock('@/services/personalVoice', () => ({
    talosPersonalVoiceProfiles: async () => finti.voci.map((voce) => ({ ...voce })),
    talosPersonalVoiceStatus: async () => ({ supported: true, installed: finti.installata }),
    talosVoiceModelInstallManifest: async () => ({ engineBuild: 'b1', artifacts: [{ modelName: 'pocket', files: [{ path: 'a', bytes: finti.peso, sha256: '' }] }] }),
    talosRenamePersonalVoiceProfile: async (id: string, nome: string) => {
        finti.chiamate.push(`rinomina ${id}`)
        finti.voci.find((voce) => voce.id === id)!.name = nome
    },
    talosDeletePersonalVoiceProfile: async (id: string) => {
        finti.chiamate.push(`elimina ${id}`)
        finti.voci = finti.voci.filter((voce) => voce.id !== id)
    },
}))
vi.mock('@/services/voiceModelInstall', () => ({ talosInstallPersonalVoiceModel: () => { finti.chiamate.push('scarica'); return finti.scarica() } }))
vi.mock('@/composables/useTalosSpeech', () => ({
    useTalosSpeech: () => ({
        speakingId: finti.parla,
        toggle: async (id: string, testo: string) => { finti.chiamate.push(`legge ${id}: ${testo}`); finti.parla.value = finti.muta ? null : id },
        stop: async () => { finti.chiamate.push('ferma'); finti.parla.value = null },
    }),
}))
vi.mock('@/services/chatgptAccesso', () => ({
    talosChatgpt: () => ({
        stato: async () => ({ ...finti.chatgpt }),
        annulla: async () => { finti.chatgpt.accessoInCorso = false },
        esci: async () => { finti.chiamate.push('esci'); finti.chatgpt.collegato = false; return { revocaConfermata: finti.revoca } },
    }),
}))
vi.mock('@/services/chatgptConsumi', () => ({ talosConsumiChatgpt: () => ({ azzera: () => { finti.chiamate.push('azzera') } }) }))
vi.mock('@/lib/harness/terminalePonte', () => ({ talosR4Acceso: () => true }))
vi.mock('@/lib/harness/r4/clienteR4', () => ({ talosClienteR4: () => null }))
vi.mock('@/lib/harness/r4/modelloR4', () => ({ dimenticaAccessoChatgptR4: async () => { finti.chiamate.push('codice') } }))
vi.mock('@/services/openRouterLogin', () => ({ talosCancelOpenRouterLogin: async () => { finti.chiamate.push('openrouter') } }))
vi.mock('@/services/launcherIcon', () => ({
    useLauncherIconController: () => ({
        state: { get pending() { return finti.icona } },
        later: () => { finti.chiamate.push('dopo'); finti.icona = null },
        dismiss: () => { finti.chiamate.push('tieni'); finti.icona = null },
    }),
}))

import { __resetTalosI18nForTests } from '@/i18n'
import { banco, inItaliano } from './azioniTalosBanco'

const messaggi = [
    { id: 'u1', role: 'user', content: 'Ciao' }, { id: 'a1', role: 'assistant', content: 'Ciao a te.' },
    { id: 'u2', role: 'user', content: 'Leggila' }, { id: 'a2', role: 'assistant', content: 'La leggo.' },
]
let aSchermo = true
const { carta, fai, scrive, chiedeSempre } = banco({ prestito: { sessione: 'qui', controllore: { chat: { messages: messaggi } } }, aSchermo: () => aSchermo })
const NONNA = { target: 'v1' }

beforeAll(inItaliano)
afterAll(() => { __resetTalosI18nForTests() })
beforeEach(() => {
    aSchermo = true
    finti.parla.value = null
    Object.assign(finti, {
        voci: [{ id: 'v1', name: 'Nonna', compatible: true }], installata: false, peso: 9e7, scarica: async () => ({ ok: true }), muta: false,
        chatgpt: { collegato: true, email: 'io@example.com', pianoAbilitato: true, accessoInCorso: false }, revoca: true, icona: null, chiamate: [],
    })
})

it('una voce personale si rinomina, col nome di prima e quello nuovo sulla carta', async () => {
    const nuovo = { ...NONNA, value: 'Nonna Rosa' }
    expect(scrive('voice.rename')).toBe(true)
    expect(await carta('voice.rename', nuovo)).toBe('Rinomina la voce personale «Nonna» in «Nonna Rosa».')
    expect(await fai('voice.rename', nuovo)).toMatchObject({ ok: true })
    expect(finti.voci[0]!.name).toBe('Nonna Rosa')
    expect((await fai('voice.rename', NONNA)).ok).toBe(false)
})

it('⛔ eliminare una voce chiede ogni volta; se è cambiata dopo la carta non si tocca niente', async () => {
    expect(await chiedeSempre('voice.delete')).toBe(true)
    expect(await carta('voice.delete', NONNA)).toBe('Elimina la voce personale «Nonna». Non si può annullare.')
    finti.voci[0]!.name = 'Nonno'
    expect(await fai('voice.delete', NONNA)).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    expect(finti.chiamate).toEqual([])
    await carta('voice.delete', NONNA)
    expect(await fai('voice.delete', NONNA)).toMatchObject({ ok: true })
    expect(finti.voci).toEqual([])
})

it('⛔ scaricare il modello di voce chiede ogni volta col peso; un peso diverso, o un guasto, si dice', async () => {
    expect(await chiedeSempre('voice.download')).toBe(true)
    expect(await carta('voice.download')).toBe('Scarica dalla rete il modello per le voci personali: 90 MB. Parte con la rete che c’è, anche quella a consumo.')
    finti.peso = 9e8
    expect(await fai('voice.download')).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    expect(finti.chiamate).toEqual([])
    finti.scarica = async () => { throw new Error('no network') }
    await carta('voice.download')
    expect(await fai('voice.download')).toMatchObject({ ok: false, content: expect.stringContaining('no network') })
    finti.installata = true
    expect(await carta('voice.download')).toBeNull()
})

it('⛔ due richieste uguali nello stesso giro: ognuna confronta con la SUA carta', async () => {
    expect(await carta('voice.download', {}, 'uno')).toContain('90 MB')
    finti.peso = 9e8
    expect(await carta('voice.download', {}, 'due')).toContain('900 MB')
    // la prima carta diceva 90 MB: il suo sì non vale per 900
    expect(await fai('voice.download', {}, 'uno')).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    finti.peso = 95e7
    // e la seconda resta ricontrollata anche dopo che la prima ha consumato il suo segno
    expect(await fai('voice.download', {}, 'due')).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    expect(finti.chiamate).toEqual([])
})

it('la carta dello scaricamento dice se si è sulla rete a consumo adesso', async () => {
    const linea = (valore: unknown) => Object.defineProperty(navigator, 'connection', { value: valore, configurable: true })
    try {
        linea({ type: 'cellular' })
        expect(await carta('voice.download')).toContain('Adesso sei sulla rete a consumo')
        linea({ type: 'wifi', saveData: true })
        expect(await carta('voice.download')).toContain('Adesso sei sulla rete a consumo')
        linea({ type: 'wifi' })
        expect(await carta('voice.download')).not.toContain('Adesso')
    } finally { linea(undefined) }
})

it('uno scaricamento lungo non tiene ferma la risposta, e non parte due volte', async () => {
    let finito = (_: unknown) => {}
    finti.scarica = () => new Promise((avanti) => { finito = avanti })
    expect((await fai('voice.download')).content).toContain('not finished')
    expect((await fai('voice.download')).ok).toBe(false)
    finito({ ok: true })
    expect(finti.chiamate).toEqual(['scarica'])
})

it('legge l’ultima risposta già data, non quella che si sta scrivendo, e smette', async () => {
    expect(await carta('voice.read')).toBe('Legge ad alta voce l’ultima risposta di questa chat.')
    expect((await fai('voice.read')).ok).toBe(true)
    expect(await fai('voice.read')).toMatchObject({ senzaEffetto: true })
    expect(finti.chiamate).toEqual(['legge a1: Ciao a te.'])
    expect(scrive('voice.stop')).toBe(false)
    expect((await fai('voice.stop')).ok).toBe(true)
    expect(finti.parla.value).toBeNull()
    expect(await fai('voice.stop')).toMatchObject({ senzaEffetto: true })
    finti.muta = true
    expect((await fai('voice.read')).ok).toBe(false)
    aSchermo = false
    expect(await carta('voice.read')).toBeNull()
})

it('⛔ uscire da ChatGPT chiede ogni volta, fa gli stessi passi del bottone e non nomina l’account', async () => {
    expect(await chiedeSempre('chatgpt.sign_out')).toBe(true)
    expect(await carta('chatgpt.sign_out')).toBe('Scollega ChatGPT da TALOS, anche nel Codice. Per usarlo di nuovo dovrai rifare l’accesso.')
    finti.revoca = false
    const esito = await fai('chatgpt.sign_out')
    expect(esito).toMatchObject({ ok: true, content: expect.stringContaining('did not confirm') })
    expect(JSON.stringify(esito)).not.toContain('example.com')
    await vi.waitFor(() => { expect(finti.chiamate).toEqual(['esci', 'azzera', 'codice']) })
    expect((await fai('chatgpt.sign_out')).ok).toBe(false)
})

it('⛔ se dopo la carta l’account è un altro, non si esce', async () => {
    await carta('chatgpt.sign_out')
    finti.chatgpt.email = 'altro@example.com'
    expect(await fai('chatgpt.sign_out')).toMatchObject({ ok: false, content: expect.stringContaining('changed') })
    expect(finti.chiamate).toEqual([])
})

it('un accesso a metà si annulla; l’icona si rimanda o si tiene', async () => {
    expect(await carta('chatgpt.cancel_sign_in')).toBeNull()
    finti.chatgpt.accessoInCorso = true
    expect(await carta('chatgpt.cancel_sign_in')).toBe('Annulla l’accesso a ChatGPT rimasto a metà.')
    expect((await fai('chatgpt.cancel_sign_in')).ok).toBe(true)
    expect((await fai('openrouter.cancel_sign_in')).ok).toBe(true)
    expect((await fai('icon.later')).ok).toBe(false)
    for (const name of ['icon.later', 'icon.keep']) {
        finti.icona = { target: 'forest' }
        expect(await carta(name)).toMatch(/icona/u)
        expect((await fai(name)).ok).toBe(true)
    }
    expect(finti.chiamate).toEqual(['openrouter', 'dopo', 'tieni'])
})
