// @vitest-environment jsdom
/**
 * L'app e la barra sono due pagine dello stesso processo, ognuna con il suo store, sullo stesso disco. Qui gli store sono due e
 * veri; di finto c'è solo il ponte di Preferences.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const disco = vi.hoisted(() => ({
    voci: new Map<string, string>(),
    lettureRotte: false,
    scrittureRotte: false,
    letture: 0,
    scritture: 0,
    /** Il numero della lettura che resta in sospeso, e che cosa la fa ripartire. */
    fermaAlla: 0,
    fermo: Promise.resolve(),
}))
vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: async ({ key }: { key: string }) => {
            disco.letture += 1
            if (disco.lettureRotte) throw new Error('LETTURA_ROTTA')
            const value = disco.voci.get(key) ?? null
            // La pagina si ferma con la risposta già in viaggio: quando riparte ha in mano il testo vecchio.
            if (disco.letture === disco.fermaAlla) await disco.fermo
            return { value }
        },
        set: async ({ key, value }: { key: string; value: string }) => {
            // Una scrittura vera attraversa il ponte: l'altra pagina ha il tempo di mettersi in mezzo.
            await new Promise((resolve) => setTimeout(resolve, 0))
            if (disco.scrittureRotte) throw new Error('SCRITTURA_ROTTA')
            disco.scritture += 1
            disco.voci.set(key, value)
        },
    },
}))

/** Il PIN del blocco sta nel portachiavi, non fra le scelte. */
const pin = vi.hoisted(() => ({ leggi: async () => false as boolean }))
vi.mock('@/services/appLock', () => ({ hasAppLockPin: () => pin.leggi() }))

import {
    TALOS_MOBILE_SETTINGS_KEY,
    TALOS_RIPULITURA_POLICY_V2_KEY,
    useSettingsStore,
    __resetSettingsStoreForTests,
    type SettingsStore,
} from '@/stores/settings'
import type { TalosMobileModelLabPreferences } from '@/lib/modelLabContracts'
import { TALOS_TOOL_ACTIONS } from '@/lib/tools/permissionTypes'

function pagina(): SettingsStore {
    __resetSettingsStoreForTests()
    return useSettingsStore()
}

async function duePagine(): Promise<{ app: SettingsStore; barra: SettingsStore }> {
    const app = pagina()
    const barra = pagina()
    await app.hydrate()
    await barra.hydrate()
    return { app, barra }
}

const salvato = () => JSON.parse(disco.voci.get(TALOS_MOBILE_SETTINGS_KEY)!) as Record<string, any>

/** Web Locks come li dà il browser: uno per nome, in ordine d'arrivo, comuni a tutte le pagine della stessa origine. */
function lucchettiFinti() {
    let coda: Promise<unknown> = Promise.resolve()
    return {
        request: (_nome: string, _opzioni: unknown, opera: () => Promise<unknown>) => {
            const esito = coda.then(opera)
            coda = esito.catch(() => undefined)
            return esito
        },
    }
}

function metti(locks: unknown) {
    Object.defineProperty(globalThis.navigator, 'locks', { value: locks, configurable: true })
}

beforeEach(() => {
    pin.leggi = async () => false
    disco.voci.clear()
    Object.assign(disco, { lettureRotte: false, scrittureRotte: false, letture: 0, scritture: 0, fermaAlla: 0 })
    __resetSettingsStoreForTests()
})
afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(globalThis.navigator, 'locks')
})

const modello = (id: string) => ({
    id: `openai:${id}`, provider: 'openai' as const, model: id, display_name: id,
    input_modalities: ['text'], output_modalities: ['text'], supported_parameters: [],
})
const conModelli = (store: SettingsStore, cambia: (lab: TalosMobileModelLabPreferences) => void) => {
    const lab = JSON.parse(JSON.stringify(store.state.model_lab)) as TalosMobileModelLabPreferences
    cambia(lab)
    return store.setModelLabPreferences(lab)
}

describe('due pagine, un disco: chi salva dopo non cancella le scelte dell’altra', () => {
    const scelte: Record<string, [(s: SettingsStore) => Promise<unknown>, () => unknown, unknown]> = {
        'permesso di scrittura': [(s) => s.setToolPermissions({ write: 'deny' }), () => salvato().tools.write, 'deny'],
        'strumento spento': [(s) => s.setAgentToolEnabled('notes_find', false), () => salvato().agent_tools.notes_find, false],
        'permesso permanente': [
            (s) => s.grantToolAuthorization('notes_find', ['read']),
            () => Object.keys(salvato().tool_authorizations.grants), ['notes_find'],
        ],
        'blocco dell’app': [(s) => s.setSecurity({ app_lock_enabled: true }), () => salvato().security.app_lock_enabled, true],
        'browser in sola lettura': [(s) => s.setBrowserPreferences({ hmi_mode: 'read_only' }), () => salvato().browser.hmi_mode, 'read_only'],
        'attesa di un fornitore': [
            (s) => conModelli(s, (lab) => { lab.provider_runtime.openai = { timeout_seconds: 240 } }),
            () => salvato().model_lab.provider_runtime.openai, { timeout_seconds: 240 },
        ],
        'modello aggiunto a mano': [
            (s) => conModelli(s, (lab) => { lab.manual_models.push(modello('mio')) }),
            () => salvato().model_lab.manual_models.map((m: { id: string }) => m.id), ['openai:mio'],
        ],
        'aspetto della Libreria': [(s) => s.setShell({ library_view: 'list' }), () => salvato().shell.library_view, 'list'],
    }
    const nomi = Object.keys(scelte)
    it.each(nomi.flatMap((prima) => nomi.filter((dopo) => dopo !== prima).map((dopo) => [prima, dopo])))(
        '%s, poi %s dall’altra pagina: restano tutte e due', async (prima, dopo) => {
            const { app, barra } = await duePagine()
            await scelte[prima]![0](app)
            await scelte[dopo]![0](barra)
            for (const nome of [prima, dopo]) expect(scelte[nome]![1]()).toEqual(scelte[nome]![2])
        },
    )

    it('dentro la stessa sezione si fonde voce per voce', async () => {
        const { app, barra } = await duePagine()
        await app.setToolPermissions({ write: 'deny' })
        await barra.setToolPermissions({ outbound: 'allow' })
        expect(salvato().tools).toMatchObject({ write: 'deny', outbound: 'allow', read: 'ask' })
        expect(salvato().tools_chosen.sort()).toEqual(['outbound', 'write'])

        await app.setAgentToolEnabled('notes_find', false)
        await barra.setAgentToolEnabled('tasks_find', false)
        expect(salvato().agent_tools).toMatchObject({ notes_find: false, tasks_find: false })

        await app.grantToolAuthorization('notes_find', ['read'])
        await barra.grantToolAuthorization('tasks_find', ['read'])
        expect(Object.keys(salvato().tool_authorizations.grants).sort()).toEqual(['notes_find', 'tasks_find'])

        await app.setBrowserPreferences({ hmi_mode: 'read_only' })
        await barra.setBrowserPreferences({ suggest_for_urls: false })
        expect(salvato().browser).toMatchObject({ hmi_mode: 'read_only', suggest_for_urls: false })

        await conModelli(app, (lab) => {
            lab.manual_models.push(modello('uno'))
            lab.model_overrides['openai:uno'] = { display_name: 'Uno' }
            lab.provider_runtime.openai = { timeout_seconds: 240 }
        })
        await conModelli(barra, (lab) => {
            lab.manual_models.push(modello('due'))
            lab.model_overrides['openai:uno'] = { show_in_composer: false }
            lab.provider_runtime.anthropic = { timeout_seconds: 90 }
        })
        expect(salvato().model_lab.manual_models.map((m: { id: string }) => m.id)).toEqual(['openai:uno', 'openai:due'])
        expect(salvato().model_lab.model_overrides['openai:uno']).toEqual({ display_name: 'Uno', show_in_composer: false })
        expect(salvato().model_lab.provider_runtime).toEqual({ openai: { timeout_seconds: 240 }, anthropic: { timeout_seconds: 90 } })
    })

    it('una riga tolta qui resta tolta, e una tolta di là non torna', async () => {
        const app = pagina()
        await app.hydrate()
        await conModelli(app, (lab) => { lab.manual_models.push(modello('uno'), modello('due'), modello('tre')) })
        const barra = pagina()
        await barra.hydrate()
        await conModelli(app, (lab) => { lab.manual_models = lab.manual_models.filter((m) => m.model !== 'uno') })
        await conModelli(barra, (lab) => { lab.manual_models = lab.manual_models.filter((m) => m.model !== 'due') })
        expect(salvato().model_lab.manual_models.map((m: { id: string }) => m.id)).toEqual(['openai:tre'])
    })

    it('un permesso revocato non torna quando salva la pagina che lo ricordava', async () => {
        const app = pagina()
        await app.grantToolAuthorization('notes_find', ['read'])
        const barra = pagina()
        await barra.hydrate()
        await app.revokeToolAuthorization('notes_find')
        await barra.setTone('friendly')
        await barra.grantToolAuthorization('tasks_find', ['read'])
        expect(Object.keys(salvato().tool_authorizations.grants)).toEqual(['tasks_find'])
    })

    it('il record intero dei permessi (prima configurazione) cambia solo le voci toccate', async () => {
        const { app, barra } = await duePagine()
        await app.setToolPermissions({ write: 'deny' })
        await barra.setToolPermissions({ ...barra.state.tools, read: 'allow' })
        expect(salvato().tools).toMatchObject({ read: 'allow', write: 'deny' })
    })
})

describe('la stessa voce cambiata da tutte e due: vince la più prudente', () => {
    it.each([['app', 'barra'], ['barra', 'app']] as const)('permessi e browser, prima %s poi %s', async (prima, dopo) => {
        const pagine = await duePagine()
        await pagine[prima].setToolPermissions({ write: 'deny', outbound: 'allow' })
        await pagine[dopo].setToolPermissions({ write: 'allow', outbound: 'deny' })
        expect(salvato().tools).toMatchObject({ write: 'deny', outbound: 'deny' })
        expect(pagine[dopo].state.tools.write).toBe('deny')

        await pagine[prima].setBrowserPreferences({ hmi_mode: 'read_only' })
        await pagine[dopo].setBrowserPreferences({ hmi_mode: 'confirm_every_interaction' })
        expect(salvato().browser.hmi_mode).toBe('read_only')

        await pagine[prima].setShell({ image_attachment_consent: 'deny' })
        await pagine[dopo].setShell({ image_attachment_consent: 'allow' })
        expect(salvato().shell.image_attachment_consent).toBe('deny')
    })

    it('una scelta meno prudente fatta guardando il valore vero passa', async () => {
        const { app, barra } = await duePagine()
        await app.setToolPermissions({ write: 'deny' })
        await barra.rileggi()
        await barra.setToolPermissions({ write: 'allow' })
        expect(salvato().tools.write).toBe('allow')
    })

    it('due tocchi svelti sulla stessa pagina: vale il secondo', async () => {
        const { app } = await duePagine()
        await Promise.all([app.setToolPermissions({ write: 'deny' }), app.setToolPermissions({ write: 'ask' })])
        expect(salvato().tools.write).toBe('ask')
        await Promise.all([app.setShell({ library_view: 'list' }), app.setShell({ library_view: 'grid' })])
        expect(salvato().shell.library_view).toBe('grid')
        expect(app.state.shell.library_view).toBe('grid')
    })
})

describe('una revoca vale anche nell’altra pagina, senza riavvio', () => {
    it('rileggi porta permessi, strumenti e permessi permanenti', async () => {
        const { app, barra } = await duePagine()
        await app.setToolPermissions({ write: 'allow' })
        await app.grantToolAuthorization('notes_find', ['read'])
        await barra.rileggi()
        expect(barra.effectiveToolPermissions().write).toBe('allow')
        await app.setToolPermissions({ write: 'deny' })
        await app.setAgentToolEnabled('notes_find', false)
        await app.revokeToolAuthorization('notes_find')
        await barra.rileggi()
        expect(barra.effectiveToolPermissions().write).toBe('deny')
        expect(barra.state.agent_tools.notes_find).toBe(false)
        expect(barra.state.tool_authorizations.grants).toEqual({})
    })

    it.each([
        ['quando torna visibile', () => document.dispatchEvent(new Event('visibilitychange'))],
        ['quando riprende il fuoco sotto la barra trasparente', () => window.dispatchEvent(new Event('focus'))],
    ])('la pagina rilegge %s', async (_nome, torna) => {
        const { app, barra } = await duePagine()
        await app.setToolPermissions({ write: 'deny' })
        expect(barra.state.tools.write).toBe('ask')
        torna()
        await vi.waitFor(() => expect(barra.state.tools.write).toBe('deny'))
    })
})

describe('due scritture intrecciate', () => {
    it('col lucchetto comune nessuna delle due si perde', async () => {
        metti(lucchettiFinti())
        const { app, barra } = await duePagine()
        await Promise.all([
            app.setToolPermissions({ write: 'deny' }),
            barra.setSecurity({ app_lock_enabled: true }),
            app.setAgentToolEnabled('notes_find', false),
            barra.setBrowserPreferences({ hmi_mode: 'read_only' }),
        ])
        expect(salvato()).toMatchObject({
            tools: { write: 'deny' }, security: { app_lock_enabled: true },
            agent_tools: { notes_find: false }, browser: { hmi_mode: 'read_only' },
        })
    })

    it('un lucchetto che non arriva non blocca il salvataggio, e un errore del disco non lo fa riprovare', async () => {
        metti({
            request: (_nome: string, { signal }: { signal: AbortSignal }) => new Promise((_, no) => {
                signal.addEventListener('abort', () => no(new DOMException('fermo', 'AbortError')))
            }),
        })
        vi.useFakeTimers()
        const app = pagina()
        const salva = app.setToolPermissions({ write: 'deny' })
        await vi.advanceTimersByTimeAsync(3_100)
        await salva
        expect(salvato().tools.write).toBe('deny')

        vi.useRealTimers()
        metti(lucchettiFinti())
        disco.lettureRotte = true
        disco.letture = 0
        await expect(app.setToolPermissions({ write: 'allow' })).rejects.toThrow('LETTURA_ROTTA')
        expect(disco.letture).toBe(1)
    })
})

describe('il disco che non risponde', () => {
    it('in lettura: non scrive mai i valori di serie sopra le scelte', async () => {
        const app = pagina()
        await app.setToolPermissions({ write: 'deny' })
        const prima = disco.voci.get(TALOS_MOBILE_SETTINGS_KEY)

        const barra = pagina()
        disco.lettureRotte = true
        await expect(barra.hydrate()).rejects.toThrow('LETTURA_ROTTA')
        expect(barra.impostazioniLette()).toBe(false)
        await expect(barra.setTone('friendly')).rejects.toThrow('LETTURA_ROTTA')
        await expect(barra.setSecurity({ screen_secure: true })).rejects.toThrow('LETTURA_ROTTA')
        expect(disco.voci.get(TALOS_MOBILE_SETTINGS_KEY)).toBe(prima)
        expect(barra.state.tone.preset).not.toBe('friendly')

        disco.lettureRotte = false
        await barra.setTone('friendly')
        expect(salvato()).toMatchObject({ tools: { write: 'deny' }, tone: { preset: 'friendly' } })
        expect(barra.state.tools.write).toBe('deny')
        expect(barra.impostazioniLette()).toBe(true)
    })

    it('in scrittura: rifiuta, mostra ciò che c’è sul disco e la volta dopo salva', async () => {
        const { app, barra } = await duePagine()
        await app.setToolPermissions({ write: 'deny' })
        disco.scrittureRotte = true
        await expect(barra.setToolPermissions({ outbound: 'allow' })).rejects.toThrow('SCRITTURA_ROTTA')
        const tono = barra.setTone('friendly')
        expect(barra.state.tone.preset).toBe('friendly')
        await expect(tono).rejects.toThrow('SCRITTURA_ROTTA')
        expect(barra.state.tone.preset).not.toBe('friendly')
        expect(barra.state.tools).toMatchObject({ write: 'deny', outbound: 'ask' })

        disco.scrittureRotte = false
        await barra.setToolPermissions({ outbound: 'allow' })
        expect(salvato().tools).toMatchObject({ write: 'deny', outbound: 'allow' })
    })

    it('un testo rovinato: chi aveva letto tiene le scelte e lo ripara, chi non aveva letto ne tiene una copia', async () => {
        const app = pagina()
        await app.setToolPermissions({ write: 'deny' })
        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, '{"tools":')
        await app.rileggi()
        expect(app.state.tools.write).toBe('deny')
        await app.setTone('friendly')
        expect(salvato()).toMatchObject({ tools: { write: 'deny' }, tone: { preset: 'friendly' } })

        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, '{"tools":')
        const barra = pagina()
        await expect(barra.hydrate()).rejects.toThrow('TALOS_SETTINGS_DAMAGED')
        expect(barra.impostazioniLette()).toBe(false)
        await barra.setTone('friendly')
        expect(disco.voci.get(`${TALOS_MOBILE_SETTINGS_KEY}.rovinato`)).toBe('{"tools":')
    })

    it('un testo rovinato mai letto è una rilettura non riuscita, e una scelta nuova ne fa uscire', async () => {
        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, '{"tools":')
        const app = pagina()
        await expect(app.rileggi()).rejects.toThrow('TALOS_SETTINGS_DAMAGED')
        await app.setToolPermissions({ write: 'deny' })
        await app.rileggi()
        expect(app.impostazioniLette()).toBe(true)
        expect(app.state.tools.write).toBe('deny')
        expect(salvato().tools.write).toBe('deny')
    })

    const CHIUSO = {
        tools: Object.fromEntries(TALOS_TOOL_ACTIONS.map((azione) => [azione, 'deny'])),
        shell: { image_attachment_consent: 'deny', library_access: 'deny', memory_write_access: 'deny', library_context_enabled: false },
        browser: { hmi_mode: 'read_only' },
    }

    it('rovinato all’avvio: un ritocco d’aspetto scrive le scelte prudenti, mai quelle di serie', async () => {
        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, '{"tools":')
        const app = pagina()
        await expect(app.hydrate()).rejects.toThrow('TALOS_SETTINGS_DAMAGED')
        // Già a schermo, prima di scrivere: nessuna porta di questa pagina legge un «chiedi» di serie.
        expect(app.state).toMatchObject(CHIUSO)
        await app.setTone('friendly')
        expect(salvato()).toMatchObject({ ...CHIUSO, tone: { preset: 'friendly' } })
        expect(Object.values(salvato().agent_tools)).not.toContain(true)

        // E dopo il riavvio restano chiuse; ciò che la persona riapre si riapre, il resto no.
        const dopo = pagina()
        await dopo.hydrate()
        expect(dopo.state).toMatchObject(CHIUSO)
        expect(Object.values(dopo.effectiveToolPermissions())).toEqual(TALOS_TOOL_ACTIONS.map(() => 'deny'))
        await dopo.setShell({ image_attachment_consent: 'ask' })
        expect(salvato()).toMatchObject({ ...CHIUSO, shell: { ...CHIUSO.shell, image_attachment_consent: 'ask' } })
    })

    it('rovinato all’avvio: lo si dice una volta sola, anche con due pagine e dopo il riavvio', async () => {
        metti(lucchettiFinti())
        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, '{"tools":')
        const app = pagina()
        const barra = pagina()
        await expect(app.hydrate()).rejects.toThrow()
        await expect(barra.hydrate()).rejects.toThrow()
        const dice = vi.fn()
        await Promise.all([app.avvisaScelteDaRifare(dice), barra.avvisaScelteDaRifare(dice)])
        expect(dice).toHaveBeenCalledTimes(1)
        expect(salvato()).toMatchObject(CHIUSO)
        const dopo = pagina()
        await dopo.hydrate()
        await dopo.avvisaScelteDaRifare(dice)
        expect(dice).toHaveBeenCalledTimes(1)
    })

    it('rovinato all’avvio e ritoccato prima dell’avviso: l’avviso arriva alla prossima apertura', async () => {
        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, '{"tools":')
        await pagina().setTone('friendly')
        const dopo = pagina()
        await dopo.hydrate()
        const dice = vi.fn()
        await dopo.avvisaScelteDaRifare(dice)
        expect(dice).toHaveBeenCalledTimes(1)
    })

    it.each([
        ['un PIN salvato', async () => true, true],
        ['un PIN che non si riesce a leggere', async () => { throw new Error('KEYSTORE_ROTTO') }, true],
        ['nessun PIN', async () => false, false],
    ] as const)('rovinato all’avvio con %s: il blocco dell’app riparte di conseguenza', async (_nome, leggi, acceso) => {
        pin.leggi = leggi
        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, '{"tools":')
        const app = pagina()
        await expect(app.hydrate()).rejects.toThrow('TALOS_SETTINGS_DAMAGED')
        expect(app.state).toMatchObject({ ...CHIUSO, security: { app_lock_enabled: acceso, screen_secure: acceso } })
        await app.setTone('friendly')
        expect(salvato()).toMatchObject({ ...CHIUSO, security: { app_lock_enabled: acceso, screen_secure: acceso } })
    })

    it('al contrario: un PIN salvato con un disco sano non accende niente da solo', async () => {
        pin.leggi = async () => true
        const app = pagina()
        await app.hydrate()
        await app.setTone('friendly')
        expect(salvato().security.app_lock_enabled).toBe(false)
    })

    it('un avviso non mostrato resta da dire: si toglie dal disco solo dopo', async () => {
        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, '{"tools":')
        await pagina().setTone('friendly')
        const chiusa = pagina()
        await chiusa.hydrate()
        await expect(chiusa.avvisaScelteDaRifare(() => { throw new Error('PAGINA_CHIUSA') })).rejects.toThrow('PAGINA_CHIUSA')
        const dopo = pagina()
        await dopo.hydrate()
        // Mentre l'avviso compare, il disco dice ancora «da rifare».
        const dice = vi.fn(() => { expect(salvato().scelte_da_rifare).toBe(true) })
        await dopo.avvisaScelteDaRifare(dice)
        expect(dice).toHaveBeenCalledTimes(1)
        expect(salvato().scelte_da_rifare).toBe(false)
    })

    it('al contrario: un disco sano o vuoto tiene i valori di serie e non avvisa', async () => {
        const app = pagina()
        await app.hydrate()
        const dice = vi.fn()
        await app.avvisaScelteDaRifare(dice)
        expect(dice).not.toHaveBeenCalled()
        expect(app.state.shell.image_attachment_consent).toBe('ask')
        await app.setTone('friendly')
        expect(salvato().shell.image_attachment_consent).toBe('ask')
        expect(Object.values(salvato().agent_tools)).toContain(true)
    })

    it('una seconda rovina non copre la copia della prima', async () => {
        const copia = `${TALOS_MOBILE_SETTINGS_KEY}.rovinato`
        for (const testo of ['{"prima":', '{"seconda":', '{"seconda":']) {
            disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, testo)
            await pagina().setTone('friendly')
        }
        expect(disco.voci.get(copia)).toBe('{"prima":')
        expect(disco.voci.get(`${copia}-ultimo`)).toBe('{"seconda":')
    })
})

describe('un «mai» toccato vale anche se la pagina mostrava già «mai»', () => {
    /** La barra mostra ancora il «mai» di prima; intanto l'app ha riaperto. */
    async function barraRimastaIndietro() {
        const app = pagina()
        await app.setToolPermissions({ write: 'deny' })
        await app.setShell({ image_attachment_consent: 'deny' })
        await app.setBrowserPreferences({ hmi_mode: 'read_only' })
        const barra = pagina()
        await barra.hydrate()
        await app.setToolPermissions({ write: 'allow' })
        await app.setShell({ image_attachment_consent: 'allow' })
        await app.setBrowserPreferences({ hmi_mode: 'confirm_sensitive' })
        return { app, barra }
    }

    it('permessi, foto e browser: il «mai» ritoccato arriva sul disco', async () => {
        const { barra } = await barraRimastaIndietro()
        await barra.setToolPermissions({ write: 'deny' })
        await barra.setShell({ image_attachment_consent: 'deny' })
        await barra.setBrowserPreferences({ hmi_mode: 'read_only' })
        expect(salvato()).toMatchObject({
            tools: { write: 'deny' }, shell: { image_attachment_consent: 'deny' }, browser: { hmi_mode: 'read_only' },
        })
    })

    it('al contrario: ciò che non è stato toccato non si chiude, nemmeno passando il record intero', async () => {
        const { barra } = await barraRimastaIndietro()
        await barra.setToolPermissions({ ...barra.state.tools, read: 'allow' })
        await barra.setShell({ show_reasoning: true })
        await barra.setBrowserPreferences({ presentation: 'system_browser' })
        expect(salvato()).toMatchObject({
            tools: { read: 'allow', write: 'allow' }, shell: { image_attachment_consent: 'allow' },
            browser: { hmi_mode: 'confirm_sensitive' },
        })
    })

    it('al contrario: un «sempre» ritoccato non riapre un «mai», ma dopo averlo visto sì', async () => {
        const { app, barra } = await duePagine()
        await app.setToolPermissions({ write: 'allow' })
        await barra.rileggi()
        await app.setToolPermissions({ write: 'deny' })
        await barra.setToolPermissions({ write: 'allow' })
        expect(salvato().tools.write).toBe('deny')
        expect(barra.state.tools.write).toBe('deny')
        await barra.setToolPermissions({ write: 'allow' })
        expect(salvato().tools.write).toBe('allow')
    })
})

describe('una pagina che si ferma oltre i 3 secondi col lucchetto in mano', () => {
    /** Come `lucchettiFinti`, ma chi aspetta può rinunciare: è ciò che fa la pagina dopo 3 secondi. */
    function lucchettiConRinuncia() {
        let coda: Promise<unknown> = Promise.resolve()
        return {
            request: (_nome: string, { signal }: { signal: AbortSignal }, opera: () => Promise<unknown>) => new Promise((si, no) => {
                signal.addEventListener('abort', () => no(new DOMException('fermo', 'AbortError')))
                coda = coda.then(async () => {
                    if (!signal.aborted) await opera().then(si, no)
                })
            }),
        }
    }

    it.each([1, 2])('ferma alla lettura %i: il «mai» salvato intanto dall’altra resta', async (lettura) => {
        const { app, barra } = await duePagine()
        metti(lucchettiConRinuncia())
        vi.useFakeTimers()
        let riparti!: () => void
        disco.letture = 0
        disco.fermaAlla = lettura
        disco.fermo = new Promise<void>((resolve) => { riparti = resolve })
        const lenta = barra.setTone('friendly')
        await vi.advanceTimersByTimeAsync(50)
        expect(disco.letture, 'la pagina è ferma con in mano ciò che ha appena letto').toBe(lettura)
        const altra = app.setToolPermissions({ write: 'deny' })
        await vi.advanceTimersByTimeAsync(3_100)
        await altra
        expect(salvato().tools.write).toBe('deny')
        riparti()
        await vi.advanceTimersByTimeAsync(100)
        await lenta
        expect(salvato()).toMatchObject({ tools: { write: 'deny' }, tone: { preset: 'friendly' } })
        expect(barra.state.tools.write).toBe('deny')
    })

    it('al contrario: se il disco non è cambiato si scrive una volta sola', async () => {
        const { app } = await duePagine()
        disco.scritture = 0
        await app.setToolPermissions({ write: 'deny' })
        expect(disco.scritture).toBe(1)
    })
})

describe('le altre scritture', () => {
    it('una sezione che questa versione non capisce e le chiavi sconosciute restano sul disco', async () => {
        const { app } = await duePagine()
        await app.setToolPermissions({ write: 'deny' })
        const documento = { ...salvato(), futuro: { x: 1 }, browser: { schema_version: 9, hmi_mode: 'read_only' } }
        disco.voci.set(TALOS_MOBILE_SETTINGS_KEY, JSON.stringify(documento))
        await app.setTone('friendly')
        expect(salvato()).toMatchObject({ futuro: { x: 1 }, browser: { schema_version: 9, hmi_mode: 'read_only' } })
    })

    it('la ripulitura una tantum fatta da una pagina non si rifà nell’altra', async () => {
        const { app, barra } = await duePagine()
        await app.setLibraryContextPolicy({ enabled: true }, 0)
        await barra.rileggi()
        expect(await app.alzaRevisioneERiescludiUnaVolta(['a'])).toEqual({ riesclusi: 1, revisione: 2 })
        expect(await barra.alzaRevisioneERiescludiUnaVolta(['a'])).toBeNull()
        expect(barra.ripulituraPolicyV2Fatta()).toBe(true)
        await barra.setTone('friendly')
        expect(salvato()[TALOS_RIPULITURA_POLICY_V2_KEY]).toMatchObject({ riesclusi: 1 })
        expect(salvato().shell.library_context_policy).toMatchObject({ revision: 2, excluded_file_ids: ['a'] })
    })
})
