// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'

const prefs = new Map<string, string>()
const rotto = { set: false, get: false }
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: async ({ key }: { key: string }) => {
            if (rotto.get) throw new Error('preferenze illeggibili')
            return { value: prefs.get(key) ?? null }
        },
        set: async ({ key, value }: { key: string; value: string }) => {
            // L'app che si chiude a metà: la scrittura non arriva al disco
            if (rotto.set) throw new Error('chiusa a metà')
            prefs.set(key, value)
        },
    },
}))

import {
    TALOS_MOBILE_SETTINGS_KEY,
    TALOS_RIPULITURA_INCLUSIONI_KEY,
    TALOS_RIPULITURA_POLICY_V2_KEY,
    useSettingsStore,
    __resetSettingsStoreForTests,
} from '@/stores/settings'

/*
 * ⛔⛔ Ottava revisione privacy 0.1.54, B3 (owner 11/12 10:31): la ripulitura delle inclusioni globali del modello gira UNA volta,
 * e la policy e il segno si scrivono insieme. Dati finti.
 */
const salvata = (inclusi: string[], revisione = 4) => JSON.stringify({
    presentation_v2: true, defaults_v3: true, library_defaults_v1: true, library_autosave_defaults_v2: true,
    type_defaults_v1: true, font_v2: true, composer_split_v1: true,
    shell: {
        library_context_enabled: true,
        library_context_policy: { schema_version: 1, revision: revisione, enabled: true, mode: 'broad_compat_v1',
            included_file_ids: inclusi, excluded_file_ids: ['escluso'], updated_at: '2026-12-01T10:00:00.000Z' },
    },
})
const togliModello = (inclusi: readonly string[]) => inclusi.filter((id) => id.startsWith('modello-'))
const apri = async () => {
    __resetSettingsStoreForTests()
    const store = useSettingsStore()
    await store.hydrate()
    return store
}
const salvato = () => JSON.parse(prefs.get(TALOS_MOBILE_SETTINGS_KEY)!) as Record<string, any>

beforeEach(() => {
    prefs.clear()
    rotto.set = false
    rotto.get = false
    __resetSettingsStoreForTests()
})

describe('R3 dal Codice: le impostazioni lette davvero', () => {
    it('R3-CODICE-03 impostazioniLette è vero solo dopo una lettura riuscita, e torna falso se la lettura dopo fallisce', async () => {
        prefs.set(TALOS_MOBILE_SETTINGS_KEY, salvata(['persona-a']))
        const store = useSettingsStore()
        expect(store.impostazioniLette()).toBe(false)
        await store.hydrate()
        expect(store.impostazioniLette()).toBe(true)
        rotto.get = true
        await expect(store.hydrate()).rejects.toThrow()
        expect(store.impostazioniLette()).toBe(false)
        rotto.get = false
        await store.hydrate()
        expect(store.impostazioniLette()).toBe(true)
    })
})

describe('B3: la ripulitura una tantum delle inclusioni globali', () => {
    it('REV8-B3-07 toglie gli id indicati, tiene gli altri, sale la revisione di uno e scrive un segno senza nomi', async () => {
        prefs.set(TALOS_MOBILE_SETTINGS_KEY, salvata(['persona-a', 'modello-x', 'persona-b', 'modello-y']))
        const store = await apri()
        expect(store.inclusioniGlobaliDelModelloTolte()).toBe(false)
        expect(await store.togliInclusioniGlobaliDelModelloUnaVolta(togliModello)).toEqual({ tolti: 2, revisione: 5 })
        const policy = store.state.shell.library_context_policy!
        expect(policy).toMatchObject({ revision: 5, enabled: true, mode: 'broad_compat_v1',
            included_file_ids: ['persona-a', 'persona-b'], excluded_file_ids: ['escluso'] })
        const scritto = salvato()
        expect(scritto.shell.library_context_policy.included_file_ids).toEqual(['persona-a', 'persona-b'])
        expect(scritto.shell.library_context_policy.revision).toBe(5)
        expect(scritto[TALOS_RIPULITURA_INCLUSIONI_KEY]).toEqual({ tolti: 2, at: expect.any(String) })
        expect(JSON.stringify(scritto[TALOS_RIPULITURA_INCLUSIONI_KEY])).not.toMatch(/modello-|persona-/)
    })

    it('REV8-B3-08 gira una volta sola: alla riapertura e dopo una scelta nuova della persona non tocca più niente', async () => {
        prefs.set(TALOS_MOBILE_SETTINGS_KEY, salvata(['persona-a', 'modello-x']))
        const store = await apri()
        await store.togliInclusioniGlobaliDelModelloUnaVolta(togliModello)
        expect(await store.togliInclusioniGlobaliDelModelloUnaVolta(togliModello)).toBeNull()
        // la persona rimette il file dalla Library, poi riapre l'app
        await store.setLibraryContextPolicy({ included_file_ids: ['persona-a', 'modello-x'] }, 5)
        const riaperto = await apri()
        expect(riaperto.inclusioniGlobaliDelModelloTolte()).toBe(true)
        const daTogliere = vi.fn(togliModello)
        expect(await riaperto.togliInclusioniGlobaliDelModelloUnaVolta(daTogliere)).toBeNull()
        expect(daTogliere).not.toHaveBeenCalled()
        expect(riaperto.state.shell.library_context_policy).toMatchObject({ revision: 6, included_file_ids: ['persona-a', 'modello-x'] })
        // il segno resta anche nelle scritture successive di altre impostazioni
        await riaperto.setTone('concise')
        expect(salvato()[TALOS_RIPULITURA_INCLUSIONI_KEY]).toMatchObject({ tolti: 1 })
    })

    it('REV8-B3-09 senza niente da togliere: il segno si scrive, la policy e la sua revisione no', async () => {
        prefs.set(TALOS_MOBILE_SETTINGS_KEY, salvata(['persona-a']))
        const store = await apri()
        expect(await store.togliInclusioniGlobaliDelModelloUnaVolta(togliModello)).toEqual({ tolti: 0, revisione: 4 })
        expect(salvato().shell.library_context_policy.revision).toBe(4)
        expect(salvato()[TALOS_RIPULITURA_INCLUSIONI_KEY]).toMatchObject({ tolti: 0 })
    })

    it('REV8-B3-10 chiusa a metà: niente mezzo stato, né in memoria né sul disco; alla riapertura gira e finisce', async () => {
        const prima = salvata(['persona-a', 'modello-x'])
        prefs.set(TALOS_MOBILE_SETTINGS_KEY, prima)
        const store = await apri()
        rotto.set = true
        await expect(store.togliInclusioniGlobaliDelModelloUnaVolta(togliModello)).rejects.toThrow('chiusa a metà')
        // sul disco tutto com'era: la policy vecchia e nessun segno
        expect(prefs.get(TALOS_MOBILE_SETTINGS_KEY)).toBe(prima)
        // in memoria lo stesso: il segno non è rimasto acceso, la policy non è cambiata
        expect(store.inclusioniGlobaliDelModelloTolte()).toBe(false)
        expect(store.state.shell.library_context_policy).toMatchObject({ revision: 4, included_file_ids: ['persona-a', 'modello-x'] })
        rotto.set = false
        // una scrittura qualunque dopo il guasto non porta un segno falso sul disco
        await store.setTone('concise')
        expect(salvato()[TALOS_RIPULITURA_INCLUSIONI_KEY]).toBeUndefined()
        expect(salvato().shell.library_context_policy.included_file_ids).toEqual(['persona-a', 'modello-x'])
        const riaperto = await apri()
        expect(await riaperto.togliInclusioniGlobaliDelModelloUnaVolta(togliModello)).toEqual({ tolti: 1, revisione: 5 })
        expect(salvato().shell.library_context_policy.included_file_ids).toEqual(['persona-a'])
        expect(salvato()[TALOS_RIPULITURA_INCLUSIONI_KEY]).toMatchObject({ tolti: 1 })
    })
})

/*
 * ⛔⛔ Telefono 0.1.55, R1 e R2 della revisione avversaria della cura 8: un secondo passo una tantum, anche per chi ha già fatto la
 * ripulitura della 0.1.54. La revisione sale SEMPRE (le ricevute di prima non valgono più per «undo»), e l'«Escludi sempre» della
 * persona tolto dal modello torna, se oggi il file non è né incluso né escluso. Dati finti.
 */
describe('0.1.55: il secondo passo una tantum (R1, R2)', () => {
    it('R1-01 la revisione sale anche senza niente da cambiare, e il segno non porta nomi', async () => {
        prefs.set(TALOS_MOBILE_SETTINGS_KEY, salvata(['persona-a']))
        const store = await apri()
        expect(store.ripulituraPolicyV2Fatta()).toBe(false)
        expect(await store.alzaRevisioneERiescludiUnaVolta([])).toEqual({ riesclusi: 0, revisione: 5 })
        expect(salvato().shell.library_context_policy).toMatchObject({ revision: 5, included_file_ids: ['persona-a'], excluded_file_ids: ['escluso'] })
        expect(salvato()[TALOS_RIPULITURA_POLICY_V2_KEY]).toEqual({ riesclusi: 0, at: expect.any(String) })
        expect(store.ripulituraPolicyV2Fatta()).toBe(true)
    })

    it('R2-02 rimette fra gli esclusi solo chi oggi non è né incluso né escluso, una volta sola', async () => {
        prefs.set(TALOS_MOBILE_SETTINGS_KEY, salvata(['persona-a', 'rimesso-da-me']))
        const store = await apri()
        expect(await store.alzaRevisioneERiescludiUnaVolta(['tornato', 'rimesso-da-me', 'escluso', 'tornato'])).toEqual({ riesclusi: 1, revisione: 5 })
        const policy = salvato().shell.library_context_policy
        expect(policy.excluded_file_ids).toEqual(['escluso', 'tornato'])
        expect(policy.included_file_ids).toEqual(['persona-a', 'rimesso-da-me'])
        expect(JSON.stringify(salvato()[TALOS_RIPULITURA_POLICY_V2_KEY])).not.toMatch(/tornato|persona-|escluso/)
        // una volta sola, anche dopo la riapertura; e il segno della 0.1.54 resta indipendente
        expect(await store.alzaRevisioneERiescludiUnaVolta(['altro'])).toBeNull()
        const riaperto = await apri()
        expect(riaperto.ripulituraPolicyV2Fatta()).toBe(true)
        expect(riaperto.inclusioniGlobaliDelModelloTolte()).toBe(false)
        expect(await riaperto.alzaRevisioneERiescludiUnaVolta(['altro'])).toBeNull()
        await riaperto.setTone('concise')
        expect(salvato()[TALOS_RIPULITURA_POLICY_V2_KEY]).toMatchObject({ riesclusi: 1 })
        expect(salvato().shell.library_context_policy.revision).toBe(5)
    })

    it('R1-02 chiusa a metà: niente segno e niente revisione nuova; senza policy salvata si segna e basta', async () => {
        const prima = salvata(['persona-a'])
        prefs.set(TALOS_MOBILE_SETTINGS_KEY, prima)
        const store = await apri()
        rotto.set = true
        await expect(store.alzaRevisioneERiescludiUnaVolta(['tornato'])).rejects.toThrow('chiusa a metà')
        expect(prefs.get(TALOS_MOBILE_SETTINGS_KEY)).toBe(prima)
        expect(store.ripulituraPolicyV2Fatta()).toBe(false)
        expect(store.state.shell.library_context_policy).toMatchObject({ revision: 4, excluded_file_ids: ['escluso'] })
        rotto.set = false
        await store.setTone('concise')
        expect(salvato()[TALOS_RIPULITURA_POLICY_V2_KEY]).toBeUndefined()
        // nessuna policy: niente da alzare
        prefs.clear()
        const vuoto = await apri()
        expect(await vuoto.alzaRevisioneERiescludiUnaVolta(['tornato'])).toEqual({ riesclusi: 0, revisione: 0 })
        expect(vuoto.state.shell.library_context_policy).toBeNull()
    })
})
