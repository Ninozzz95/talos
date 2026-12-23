import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * OPTS-01..09 (audit 11/12, riga 42). Il ponte privilegiato non prende più un argv grezzo da JavaScript: si nomina
 * un'OPERAZIONE del catalogo chiuso (`TalosOperazioniPrivilegiate.kt`) coi suoi parametri, e l'argv lo costruisce il
 * nativo. Qui si prova il lato TypeScript del contratto: cosa parte verso `execute`, e che nessun file del telefono
 * mandi più un `command`.
 */

const finto = vi.hoisted(() => ({
    chiamate: [] as Record<string, unknown>[],
    esito: { ok: true, output: '' } as { ok: boolean, output?: string, reason?: string },
    nativo: true,
}))

vi.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => finto.nativo, getPlatform: () => 'android' },
    registerPlugin: () => ({
        execute: async (opzioni: Record<string, unknown>) => {
            finto.chiamate.push(opzioni)
            return finto.esito
        },
        exec: async () => {
            throw new Error('exec non esiste più')
        },
    }),
}))
vi.mock('@/lib/device/devicePlugin', () => ({
    TalosDeviceBridge: {
        openSettingsScreen: async () => ({ done: false }),
        listApps: async () => {
            throw new Error('nativo assente')
        },
    },
}))

import {
    TALOS_OPERAZIONI_PRIVILEGIATE,
    talosExecutePrivileged,
    talosPrivilegedReady,
} from '@/lib/device/privilegedShell'
import { createTalosPrivilegedSources } from '@/lib/device/privilegedSources'
import { talosNominaAssistenteColPonte } from '@/lib/device/ruoloAssistente'

beforeEach(() => {
    finto.chiamate = []
    finto.esito = { ok: true, output: '' }
    finto.nativo = true
})

const MOBILE = resolve(__dirname, '..', '..', '..')

describe('il contratto del ponte privilegiato è un catalogo di operazioni', () => {
    it('OPTS-01 un\'operazione parte com\'è, coi suoi parametri, e senza nessun «command»', async () => {
        const r = await talosExecutePrivileged({ op: 'wifi.set', enabled: true })
        expect(r).toEqual({ ok: true, output: '', reason: undefined })
        expect(finto.chiamate).toEqual([{ op: 'wifi.set', enabled: true, probe: false }])
        expect(finto.chiamate[0]).not.toHaveProperty('command')
    })

    it('OPTS-02 la domanda «c\'è il ponte?» è una lettura con probe, che non riaggancia', async () => {
        await talosPrivilegedReady()
        expect(finto.chiamate).toEqual([{ op: 'setting.read', key: 'screen_brightness', probe: true }])
    })

    it('OPTS-03 fuori da Android non parte niente', async () => {
        finto.nativo = false
        const r = await talosExecutePrivileged({ op: 'apps.list' })
        expect(r).toEqual({ ok: false, output: '', reason: 'not-on-this-platform' })
        expect(finto.chiamate).toEqual([])
    })

    it('OPTS-04 gli interruttori e il non disturbare mandano booleano e modo, non parole', async () => {
        const fonti = createTalosPrivilegedSources()!
        await fonti.wifi(false)
        await fonti.bluetooth(true)
        await fonti.airplane(true)
        await fonti.doNotDisturb('priority')
        expect(finto.chiamate).toEqual([
            { op: 'wifi.set', enabled: false, probe: false },
            { op: 'bluetooth.set', enabled: true, probe: false },
            { op: 'airplane.set', enabled: true, probe: false },
            { op: 'dnd.set', mode: 'priority', probe: false },
        ])
    })

    it('OPTS-05 la rotazione si scrive come chiave e valore, e le app come costante', async () => {
        const fonti = createTalosPrivilegedSources()!
        await fonti.systemSetting('auto_rotate', '1')
        await fonti.listApps!()
        expect(finto.chiamate).toEqual([
            { op: 'setting.write', key: 'accelerometer_rotation', value: '1', probe: false },
            { op: 'apps.list', probe: false },
        ])
    })

    it('OPTS-06 il ruolo assistente non porta il pacchetto: lo decide il nativo', async () => {
        await talosNominaAssistenteColPonte('com.qualcun.altro')
        const tre = finto.chiamate.slice(0, 3)
        expect(tre).toEqual([
            { op: 'assistant.setRole', probe: false },
            { op: 'assistant.setVoiceInteraction', probe: false },
            { op: 'assistant.setAssistant', probe: false },
        ])
        expect(JSON.stringify(finto.chiamate)).not.toContain('com.qualcun.altro')
    })

    it('OPTS-07 un rifiuto del nativo arriva com\'è, col suo motivo', async () => {
        finto.esito = { ok: false, reason: 'invalid-parameter' }
        const r = await talosExecutePrivileged({ op: 'state.read', service: 'power' })
        expect(r).toEqual({ ok: false, output: '', reason: 'invalid-parameter' })
    })

    it('OPTS-08 le operazioni del TypeScript sono ESATTAMENTE quelle del catalogo Kotlin', () => {
        const kotlin = readFileSync(
            join(MOBILE, 'android/app/src/main/java/ai/talos/agent/ponte/TalosOperazioniPrivilegiate.kt'), 'utf8')
        const blocco = /val OPERAZIONI: Set<String> = setOf\(([\s\S]*?)\)/u.exec(kotlin)?.[1] ?? ''
        const nomi = [...blocco.matchAll(/"([^"]+)"/gu)].map((m) => m[1]).sort()
        expect(nomi.length).toBeGreaterThan(0)
        expect([...TALOS_OPERAZIONI_PRIVILEGIATE].sort()).toEqual(nomi)
    })

    it('OPTS-09 nessun file del telefono manda più un argv grezzo al ponte privilegiato', () => {
        const file: string[] = []
        const visita = (cartella: string) => {
            for (const nome of readdirSync(cartella)) {
                const percorso = join(cartella, nome)
                if (statSync(percorso).isDirectory()) visita(percorso)
                else if (/\.(ts|vue)$/u.test(nome)) file.push(percorso)
            }
        }
        visita(join(MOBILE, 'src'))
        const colpevoli = file.filter((f) => {
            const testo = readFileSync(f, 'utf8')
            return /talosRunAsShell|TalosPrivilegeBridge\.exec\b|\bexec\(options: \{ command/u.test(testo)
        })
        expect(colpevoli).toEqual([])
        // Legge tutto `src`: sotto carico (suite intera, Gradle accanto) supera i 5 s di serie.
    }, 30_000)
})
