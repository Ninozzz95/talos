import { describe, expect, it, vi } from 'vitest'
import { createTalosPrivilegedTools } from '@/lib/tools/privilegedTools'
import { createTalosDeviceTools } from '@/lib/tools/deviceTools'
import { createTalosSchermoTools } from '@/lib/tools/schermoTools'
import { talosPrivilegedReason } from '@/lib/device/privilegedShell'
import { buildTalosSystemPrompt } from '@/lib/tone'

/**
 * ⛔⛔ Pilota sul Pad, giro 7 (19/12/2026, `talos-pilota-lfm24b` via Ollama), tre bugie degli esiti misurate:
 *
 * - r32, T1 «attiva il Bluetooth»: Shizuku spento, `device_bluetooth` apre la pagina e torna «Bluetooth on. — but it is NOT
 *   done yet…». Il modello ha letto le prime due parole e ha detto «ho attivato il Bluetooth»; `bluetooth_on` è rimasto 0.
 * - C1: «la Calcolatrice non è installata» in 8 corse su 10: `device_open_app` voleva solo il pacchetto, il modello ne ha
 *   inventati (com.android.calculator2), sul Pad c'era com.oneplus.calculator.
 * - 34 corse, `device_screen_drive` mai scelto: la descrizione non diceva che è l'attrezzo per i compiti DENTRO le app.
 */

type Esito = { done: boolean, via: 'shell' | 'native' | 'panel' | 'none', reason?: string }
type Risposta = { ok: boolean, content: string, code?: string, scheda?: unknown }

function privilegiati(esito: Esito, stato: boolean | null | undefined) {
    const sources = {
        wifi: vi.fn(async () => esito),
        bluetooth: vi.fn(async () => esito),
        doNotDisturb: vi.fn(async () => esito),
        airplane: vi.fn(async () => esito),
        powerSaving: vi.fn(async () => esito),
        systemSetting: vi.fn(async () => esito),
        appUsage: vi.fn(async () => esito),
        listApps: vi.fn(async () => esito),
        ready: vi.fn(async () => true),
        reasonOf: talosPrivilegedReason,
        ...(stato === undefined ? {} : { stateOf: vi.fn(async () => stato) }),
    }
    return { tools: createTalosPrivilegedTools(sources as never), sources }
}

async function esegui(tools: { name: string, run: unknown }[], nome: string, input: unknown): Promise<Risposta> {
    const t = tools.find((x) => x.name === nome)
    expect(t, `${nome} deve esistere`).toBeDefined()
    return await (t!.run as (i: unknown) => Promise<Risposta>)(input)
}

const PANNELLO: Esito = { done: true, via: 'panel', reason: 'not-authorized' }

describe('Cura 1 — onestà: «ho solo aperto le Impostazioni»', () => {
    it('ONESTA-01 «attiva il Bluetooth» con l\'interruttore spento: serve il tocco e lo stato vero è OFF', async () => {
        const { tools, sources } = privilegiati(PANNELLO, false)
        const r = await esegui(tools, 'device_bluetooth', { on: true })
        expect(r.content.startsWith('NOT done yet: TALOS only opened the Bluetooth settings — the person\'s tap is needed')).toBe(true)
        expect(r.content).toMatch(/Bluetooth is still OFF/)
        expect(r.content).not.toMatch(/^Bluetooth on/)
        expect(r.content).not.toMatch(/\bDone\b/)
        expect(r.scheda).toBeUndefined()
        expect(sources.stateOf).toHaveBeenCalledWith('bluetooth')
    })

    it('ONESTA-02 se lo stato non si legge lo dice, senza inventarlo', async () => {
        const { tools } = privilegiati(PANNELLO, null)
        const r = await esegui(tools, 'device_bluetooth', { on: true })
        expect(r.content).toContain('the person\'s tap is needed')
        expect(r.content).toContain('could not read')
        expect(r.content).not.toMatch(/still (ON|OFF)|right now/)
    })

    it('ONESTA-03 già nello stato chiesto: lo dice com\'è, senza «still»', async () => {
        const { tools } = privilegiati(PANNELLO, true)
        const r = await esegui(tools, 'device_bluetooth', { on: true })
        expect(r.content).toMatch(/Bluetooth is ON right now/)
        expect(r.content).not.toMatch(/still/)
    })

    it('ONESTA-04 vale per gli altri interruttori: Wi-Fi spento chiesto acceso, lettore che lancia', async () => {
        const { tools, sources } = privilegiati(PANNELLO, false)
        const r = await esegui(tools, 'device_wifi', { on: true })
        expect(r.content).toContain('TALOS only opened the Wi-Fi settings')
        expect(r.content).toMatch(/Wi-Fi is still OFF/)
        expect(sources.stateOf).toHaveBeenCalledWith('wifi')
        const rotto = privilegiati(PANNELLO, false)
        rotto.sources.stateOf!.mockRejectedValueOnce(new Error('bridge down'))
        const r2 = await esegui(rotto.tools, 'device_airplane', { on: true })
        expect(r2.content).toContain('TALOS only opened the Airplane mode settings')
        expect(r2.content).toContain('could not read')
    })

    it('ONESTA-05 fatto davvero dal ponte: niente tocco, niente lettura; senza lettore lo dice', async () => {
        const { tools, sources } = privilegiati({ done: true, via: 'shell' }, false)
        const r = await esegui(tools, 'device_bluetooth', { on: true })
        expect(r.content).not.toContain('tap is needed')
        expect(sources.stateOf).not.toHaveBeenCalled()
        const senza = privilegiati(PANNELLO, undefined)
        const r2 = await esegui(senza.tools, 'device_power_saving', { on: true })
        expect(r2.content).toContain('TALOS only opened the Battery saver settings')
        expect(r2.content).toContain('could not read')
    })

    it('ONESTA-06 non disturbare dal pannello e device_open_settings: mai «Done.», solo «aperto»', async () => {
        const { tools } = privilegiati(PANNELLO, false)
        const dnd = await esegui(tools, 'device_do_not_disturb', { mode: 'none' })
        expect(dnd.content.startsWith('NOT done yet: TALOS only opened')).toBe(true)
        expect(dnd.content).toContain('the person\'s tap is needed')
        const device = createTalosDeviceTools({
            openSettings: vi.fn(async () => ({ done: true, scope: 'app' })),
        } as never)
        const r = await esegui(device, 'device_open_settings', { action: 'android.settings.DISPLAY_SETTINGS' })
        expect(r.ok).toBe(true)
        expect(r.content).not.toMatch(/\bDone\b/)
        expect(r.content.startsWith('NOT done yet: TALOS only opened')).toBe(true)
        expect(r.content).toContain('the person\'s tap is needed')
    })

    it('ONESTA-07 il dettato del sistema: «fatto» solo con una verifica positiva nell\'esito', () => {
        const p = buildTalosSystemPrompt('balanced', null, 'it')
        expect(p).toContain('Say something is done ONLY when a tool result positively confirms it')
        expect(p).toContain('only opened a screen')
    })
})

describe('Cura 2 — device_screen_drive è l\'attrezzo dei compiti DENTRO le app', () => {
    it('GUIDA-01 la descrizione lo dice, con esempi veri e senza pacchetti inventati', () => {
        const [t] = createTalosSchermoTools({ guida: vi.fn(), occhioAperto: async () => true } as never)
        const d = t!.description
        expect(d).toContain('INSIDE an app')
        expect(d).toContain('when no direct tool')
        expect(d).toContain('Calculator')
        expect(d).toContain('delete an alarm')
        expect(d).not.toMatch(/com\.[a-z]+\./)
    })
})

const APP_DEL_PAD = [
    'Calcolatrice\tcom.oneplus.calculator',
    'Orologio\tcom.oneplus.deskclock',
    'Chrome\tcom.android.chrome',
    'Impostazioni\tcom.android.settings',
    'Calendario\tcom.oneplus.calendar',
].join('\n')

function dispositivo(installati: string[], elenco: string | null = APP_DEL_PAD) {
    const openApp = vi.fn(async (pkg: string) => (installati.includes(pkg) ? { done: true } : { done: false, reason: 'not-installed' }))
    const listApps = vi.fn(async () => ({ done: true, output: elenco ?? '' }))
    const sources = { openApp, ...(elenco === null ? {} : { listApps }) }
    return { tools: createTalosDeviceTools(sources as never), openApp, listApps }
}

describe('Cura 3 — device_open_app trova l\'app dal NOME VISIBILE', () => {
    const installati = ['com.oneplus.calculator', 'com.oneplus.deskclock', 'com.android.chrome']

    it('APRI-01 «Calcolatrice» apre com.oneplus.calculator', async () => {
        const { tools, openApp } = dispositivo(installati)
        const r = await esegui(tools, 'device_open_app', { package: 'Calcolatrice' })
        expect(r.ok).toBe(true)
        expect(openApp).toHaveBeenLastCalledWith('com.oneplus.calculator')
        expect(r.content).toContain('Calcolatrice (com.oneplus.calculator)')
    })

    it('APRI-02 «Calculator» (inglese) trova la stessa app dall\'etichetta italiana', async () => {
        const { tools, openApp } = dispositivo(installati)
        const r = await esegui(tools, 'device_open_app', { package: 'Calculator' })
        expect(r.ok).toBe(true)
        expect(openApp).toHaveBeenLastCalledWith('com.oneplus.calculator')
    })

    it('APRI-03 «orologio» apre com.oneplus.deskclock', async () => {
        const { tools, openApp } = dispositivo(installati)
        await esegui(tools, 'device_open_app', { package: 'orologio' })
        expect(openApp).toHaveBeenLastCalledWith('com.oneplus.deskclock')
    })

    it('APRI-04 il pacchetto inventato dal pilota (com.android.calculator2) ripiega sulla Calcolatrice vera', async () => {
        const { tools, openApp } = dispositivo(installati)
        const r = await esegui(tools, 'device_open_app', { package: 'com.android.calculator2' })
        expect(r.ok).toBe(true)
        expect(openApp).toHaveBeenLastCalledWith('com.oneplus.calculator')
    })

    it('APRI-05 un\'app che non c\'è: propone i nomi vicini invece di «non installata»', async () => {
        const { tools } = dispositivo(installati)
        const r = await esegui(tools, 'device_open_app', { package: 'Calcolatore scientifico' })
        expect(r.ok).toBe(false)
        expect(r.content).not.toMatch(/not installed/i)
        expect(r.content).toContain('Calcolatrice')
        expect(r.content).not.toContain('Calendario')
        expect(r.content).toContain('device_list_apps')
    })

    it('APRI-06 il pacchetto giusto si apre al primo colpo, senza leggere l\'elenco', async () => {
        const { tools, openApp, listApps } = dispositivo(installati)
        await esegui(tools, 'device_open_app', { package: 'com.android.chrome' })
        expect(openApp).toHaveBeenCalledTimes(1)
        expect(openApp).toHaveBeenCalledWith('com.android.chrome')
        expect(listApps).not.toHaveBeenCalled()
    })

    it('APRI-07 senza elenco delle app resta il vecchio esito del pacchetto', async () => {
        const { tools, openApp } = dispositivo(installati, null)
        const r = await esegui(tools, 'device_open_app', { package: 'com.android.calculator2' })
        expect(r.ok).toBe(false)
        expect(openApp).toHaveBeenCalledTimes(1)
    })

    it('APRI-08 «Calc» trova la Calcolatrice SOLO dal nome che la contiene: nessuna parola del pacchetto è «calc»', async () => {
        const { tools, openApp } = dispositivo(installati)
        const r = await esegui(tools, 'device_open_app', { package: 'Calc' })
        expect(r.ok).toBe(true)
        expect(openApp).toHaveBeenLastCalledWith('com.oneplus.calculator')
        expect(r.content).toContain('Calcolatrice (com.oneplus.calculator)')
    })
})
