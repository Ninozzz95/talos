// @vitest-environment jsdom
/** La carta di `talos_action` come la legge la persona: il plugin dei testi vero, in italiano, e nessuna parola di macchina. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

vi.mock('@capacitor/preferences', () => ({ Preferences: { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} } }))

import { __resetTalosI18nForTests, createTalosI18n, useTalosLocalization } from '@/i18n'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { createTalosAzioniTools } from '@/lib/tools/azioniTalos/attrezzi'
import type { TalosFontiAzioni, TalosImpostazione, TalosScaricamentoVista } from '@/lib/tools/azioniTalos/azioni'

const TITOLO = `L'IVA di marzo 3/4 & co`
let voce: TalosImpostazione
let scaricamento: TalosScaricamentoVista

const fonti = {
    chatInCorso: () => 'qui',
    chat: () => [{ id: 'qui', titolo: TITOLO, archiviata: false, aggiornata: '' }],
    impostazione: () => voce,
    scaricamenti: async () => [scaricamento],
} as unknown as TalosFontiAzioni
const attrezzo = createTalosAzioniTools(async () => fonti)[0]!
const carta = async (name: string, altro: object = {}) =>
    (await attrezzo.perLaScheda!({ op: 'run', name, ...altro } as never, { sessionId: 'qui' }))?.azione

beforeAll(async () => {
    await createTalosI18n()
    await useTalosLocalization().setMode('it')
})
afterAll(() => { __resetTalosI18nForTests() })
beforeEach(() => {
    voce = { leggi: () => 'system', valori: () => ['system', 'on', 'off', 'light', 'dark', 'forge'], scrivi: async () => {} }
    scaricamento = { id: 'd1', nome: 'Gemma', fase: 'paused', percento: 40, fermabile: false, riprendibile: true, mancano: 1.5e9 }
})

it('⛔ un titolo con apostrofo, barra o «&» si legge com’è, senza codici', async () => {
    expect(await carta('chat.rename', { value: `D'estate` })).toBe(`Rinomina la chat «${TITOLO}» in «D'estate».`)
})

it('⛔ i valori della macchina arrivano nella lingua della persona; un nome proprio resta com’è', async () => {
    expect(await carta('set.mode', { value: 'dark' })).toBe('Cambia il modo chiaro o scuro da «come il dispositivo» a «scuro».')
    voce = { ...voce, leggi: () => 'on' }
    expect(await carta('set.immersive_header', { value: 'off' })).toBe('Cambia l’intestazione immersiva da «acceso» a «spento».')
    expect(await carta('set.theme', { value: 'forge' })).toContain('a «forge»')
})

it('le due lingue traducono gli stessi valori', () => {
    expect(Object.keys(TALOS_IT_MESSAGES.azioniTalos.valori)).toEqual(Object.keys(TALOS_EN_MESSAGES.azioniTalos.valori))
})

it('⛔ una preferenza a numeri interi si arrotonda prima della carta: si conferma ciò che si scrive', async () => {
    voce = { leggi: () => '100', valori: () => ({ min: 25, max: 200, intero: true }), scrivi: async () => {} }
    expect(await carta('set.motion_speed', { value: '120.6' })).toContain('a «121»')
    voce = { ...voce, valori: () => ({ min: 0.5, max: 2 }) }
    expect(await carta('set.voice_speed', { value: '1.25' })).toContain('a «1.25»')
})

it('la carta di chi riprende uno scaricamento dice quanto manca, se si sa', async () => {
    expect(await carta('download.resume', { target: 'd1' })).toBe('Riprende lo scaricamento di «Gemma». Mancano da scaricare: 1.5 GB.')
    scaricamento = { ...scaricamento, mancano: null }
    expect(await carta('download.resume', { target: 'd1' })).toBe('Riprende lo scaricamento di «Gemma». Quanto manca non si sa ancora.')
})
