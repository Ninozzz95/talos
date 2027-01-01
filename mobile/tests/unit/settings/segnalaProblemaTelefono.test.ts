// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { anteprimaDaIndirizzo } from '@/lib/report/segnalazione-comune.mjs'
import {
    TALOS_TETTO_INDIRIZZO_TELEFONO,
    talosApriSegnalazioneSuGitHub,
    talosChiaviDelPortachiavi,
    talosDiagnosticaTelefono,
    talosPreparaSegnalazione,
    talosSalvaSegnalazioneComeFile,
    talosSegretiNotiDelTelefono,
    talosVersioneAndroid,
} from '@/lib/report/segnalazioneTelefono'
import { normalizeTalosBrowserUrl } from '@/lib/browser/browserEvidence'
import ReportSheet from '@/components/talos/settings/TalosMobileReportProblemSheet.vue'
import SettingsCenter from '@/components/talos/settings/TalosMobileSettingsCenter.vue'
import { TALOS_MOBILE_SETTINGS_GROUPS } from '@/components/talos/settings/settingsTabs'

/*
 * «Segnala un problema» sul telefono (riga 86, L7). Il nucleo è lo stesso del PC; qui si prova ciò che il telefono aggiunge:
 * il browser di sistema, l anteprima uguale al corpo dell indirizzo, il blocco sui segreti noti, la diagnostica senza modello
 * del dispositivo, i testi in inglese e in italiano, e il foglio vero aperto dalla riga del gruppo Privacy nella schermata vera delle Impostazioni.
 */

const CHIAVE_NOTA = 'sk-' + 'or-v1-0f3a9c7d2b8e4f1a6c5d9e2b7a4f8c1d3e6b9a2c5f8d1e4b7a0c3f6d9e2b5a8c'
const AGENTE = 'Mozilla/5.0 (Linux; Android 15; PJZ110 Build/AP3A.240617.008; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'

const apri = vi.hoisted(() => vi.fn(async () => true))
const consegna = vi.hoisted(() => vi.fn(async () => 'shared' as const))
vi.mock('@/services/inAppBrowserService', () => ({ openTalosLinkOnce: apri }))
vi.mock('@/services/sessionExportDelivery', () => ({ deliverTalosSessionExport: consegna }))
/* Chiavi di forma Brave e Tavily, salvate dove le scrive il pannello delle fonti di ricerca (`search.<id>`). */
const CHIAVE_BRAVE = 'BSAk3f9Qx7Lm2Np8Rt4Vw6Yz1Ab5Cd0Ef'
const CHIAVE_TAVILY = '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'
const portachiavi = vi.hoisted(() => ({ guasto: false, guastoElenco: false, attesa: null as Promise<void> | null, chiavi: {} as Record<string, string> }))
/* La schermata vera delle Impostazioni importa anche le altre funzioni del portachiavi: restano quelle vere, si finge solo la lettura. */
vi.mock('@/services/secureKeyStore', async (originale) => ({
    ...(await originale<typeof import('@/services/secureKeyStore')>()),
    getProviderKey: vi.fn(async (fornitore: string) => {
        if (portachiavi.attesa) await portachiavi.attesa
        if (portachiavi.guasto) throw new Error('TALOS_KEYSTORE_GET')
        return portachiavi.chiavi[fornitore] ?? null
    }),
    /* giro 3: le voci che il portachiavi tiene davvero (`keys()` del plugin), anche un fornitore ripristinato che nessuna lista conosce */
    listProviderKeyIds: vi.fn(async () => {
        if (portachiavi.guastoElenco) throw new Error('TALOS_KEYSTORE_KEYS')
        return Object.keys(portachiavi.chiavi)
    }),
}))
const CHIAVI_DI_SERIE = { openrouter: CHIAVE_NOTA, 'search.brave': CHIAVE_BRAVE, 'search.tavily': CHIAVE_TAVILY }
portachiavi.chiavi = { ...CHIAVI_DI_SERIE }
/* La stessa fonte di Impostazioni › Aggiornamenti (`talosAggiornamenti.installata`); poi Android (`App.getInfo`), che sul web manca. */
const aggiornamenti = vi.hoisted(() => ({ installata: '0.2.9' }))
vi.mock('@/services/appUpdates', () => ({ talosAggiornamenti: aggiornamenti }))
const infoApp = vi.hoisted(() => ({ versione: null as string | null }))
vi.mock('@capacitor/app', () => ({ App: {
    getInfo: vi.fn(async () => { if (infoApp.versione === null) throw new Error('not implemented on web'); return { version: infoApp.versione } }),
    addListener: vi.fn(async () => ({ remove: async () => {} })),
} }))

const montati: VueWrapper[] = []
afterEach(() => {
    while (montati.length) montati.pop()?.unmount()
    apri.mockClear()
    consegna.mockClear()
    portachiavi.guasto = false
    portachiavi.attesa = null
    portachiavi.chiavi = { ...CHIAVI_DI_SERIE }
    aggiornamenti.installata = '0.2.9'
    infoApp.versione = null
    document.body.innerHTML = ''
})

describe('report a problem on the phone: the shared core', () => {
    it('opens GitHub in the system browser, never the isolated in-app view', async () => {
        const esito = talosPreparaSegnalazione({ tipo: 'bug', titolo: 'Voice stops', descrizione: 'It stops after 3 s', diagnostica: null, segretiNoti: [] })
        expect(esito.stato).toBe('pronta')
        const usa = vi.fn(async () => true)
        expect(await talosApriSegnalazioneSuGitHub(esito.url!, usa)).toBe(true)
        expect(usa).toHaveBeenCalledTimes(1)
        expect(usa).toHaveBeenCalledWith(esito.url, 'system_browser')
        expect(usa.mock.calls.flat()).not.toContain('isolated_webview')
        // un indirizzo fuori dal repo non si apre affatto
        expect(await talosApriSegnalazioneSuGitHub('https://evil.example/issues/new', usa)).toBe(false)
        expect(usa).toHaveBeenCalledTimes(1)
    })

    it('the preview is byte-identical to the body carried by the address', () => {
        const esito = talosPreparaSegnalazione({
            tipo: 'wrong_answer', titolo: 'Wrong sum', descrizione: 'Asked 2+2, got 5.\n\nExpected 4.',
            diagnostica: talosDiagnosticaTelefono({ versioneApp: '0.2.9', userAgent: AGENTE }), segretiNoti: [],
        })
        expect(esito.anteprima).toBeTruthy()
        expect(anteprimaDaIndirizzo(esito.url!)).toBe(esito.anteprima)
        expect(esito.url).toContain('template=mobile.yml')
    })

    it('a known secret blocks the report and names only the field', () => {
        const esito = talosPreparaSegnalazione({ tipo: 'bug', titolo: 'Key problem', descrizione: `my key is ${CHIAVE_NOTA}`, diagnostica: null, segretiNoti: [CHIAVE_NOTA] })
        expect(esito.stato).toBe('bloccata')
        expect(esito.bloccoIn).toEqual(['descrizione'])
        expect(esito.url).toBeNull()
        expect(esito.anteprima).toBeNull()
        expect(esito.file).toBeNull()
        expect(JSON.stringify(esito)).not.toContain(CHIAVE_NOTA)
    })

    it('a saved key with no recognisable shape is still blocked, because the known keys reach the core', () => {
        const senzaForma = 'quercia2209rosmarinoTramonto'
        const ingresso = { tipo: 'bug' as const, titolo: 'Odd', descrizione: `value ${senzaForma}`, diagnostica: null }
        expect(talosPreparaSegnalazione({ ...ingresso, segretiNoti: [] }).stato).not.toBe('bloccata')
        const esito = talosPreparaSegnalazione({ ...ingresso, segretiNoti: [senzaForma] })
        expect(esito.stato).toBe('bloccata')
        expect(esito.bloccoIn).toEqual(['descrizione'])
    })

    it('diagnostics carry the app and Android versions, never the device model', () => {
        expect(talosVersioneAndroid(AGENTE)).toBe('Android 15')
        const diag = talosDiagnosticaTelefono({ versioneApp: '0.2.9', userAgent: AGENTE })
        expect(diag).toEqual({ versione: '0.2.9', sistema: { piattaforma: 'android', nome: 'Android 15' } })
        expect(JSON.stringify(diag)).not.toMatch(/PJZ110|AP3A|Build|Chrome|Mozilla/)
        const esito = talosPreparaSegnalazione({ tipo: 'bug', titolo: 't', descrizione: '', diagnostica: diag, segretiNoti: [] })
        expect(esito.anteprima).toContain('Version: 0.2.9')
        expect(esito.anteprima).not.toMatch(/PJZ110|AP3A|Build/)
        expect(talosDiagnosticaTelefono({ versioneApp: 'PJZ110', userAgent: 'Linux; PJZ110' })).toEqual({ versione: '0.0.0', sistema: {} })
    })

    it('G6-01 the side-by-side build (0.1.53-dev) still reports its app version', () => {
        expect(talosDiagnosticaTelefono({ versioneApp: '0.1.53-dev', userAgent: AGENTE }).versione).toBe('0.1.53')
        const diag = talosDiagnosticaTelefono({ versioneApp: '0.1.53-dev', userAgent: AGENTE })
        const esito = talosPreparaSegnalazione({ tipo: 'bug', titolo: 't', descrizione: '', diagnostica: diag, segretiNoti: [] })
        expect(esito.anteprima).toContain('Version: 0.1.53')
        expect(esito.anteprima).toContain('OS name: Android 15')
    })

    it('G6-02 the version line is never missing: no version, or one that is not a version, reads 0.0.0', () => {
        for (const versioneApp of [null, undefined, '', '   ', 'PJZ110', '0.1', '0.1.53-beta']) {
            const diag = talosDiagnosticaTelefono({ versioneApp, userAgent: AGENTE })
            expect(diag.versione).toBe('0.0.0')
            const esito = talosPreparaSegnalazione({ tipo: 'bug', titolo: 't', descrizione: '', diagnostica: diag, segretiNoti: [] })
            expect(esito.anteprima).toMatch(/^Version: 0\.0\.0$/mu)
        }
    })

    it('the report body carries the Android version and no device model text', () => {
        const esito = talosPreparaSegnalazione({
            tipo: 'bug', titolo: 't', descrizione: '', segretiNoti: [],
            diagnostica: talosDiagnosticaTelefono({ versioneApp: '0.2.9', userAgent: AGENTE }),
        })
        expect(esito.anteprima).toContain('OS: android')
        expect(esito.anteprima).toContain('OS name: Android 15')
        expect(anteprimaDaIndirizzo(esito.url!)).toContain('OS name: Android 15')
        expect(esito.anteprima).not.toMatch(/PJZ110|AP3A|Build|Mozilla|Chrome|wv/)
        const fuga = talosPreparaSegnalazione({
            tipo: 'bug', titolo: 't', descrizione: '', segretiNoti: [],
            diagnostica: { versione: '0.2.9', sistema: { piattaforma: 'android', nome: 'Android 15; PJZ110 Build/AP3A' } },
        })
        expect(fuga.anteprima).not.toMatch(/OS name|PJZ110|AP3A|Build/)
    })

    it('the keystore list covers the provider keys AND the search keys; a failed read rejects instead of returning less', async () => {
        const chiavi = talosChiaviDelPortachiavi()
        for (const k of ['openai', 'anthropic', 'openrouter', 'huggingface', 'search.tavily', 'search.brave', 'search.custom']) {
            expect(chiavi).toContain(k)
        }
        const leggi = vi.fn(async (k: string) => (k === 'search.brave' ? CHIAVE_BRAVE : k === 'search.tavily' ? CHIAVE_TAVILY : null))
        expect((await talosSegretiNotiDelTelefono(leggi)).sort()).toEqual([CHIAVE_BRAVE, CHIAVE_TAVILY].sort())
        const guasta = vi.fn(async (k: string) => { if (k === 'search.brave') throw new Error('bridge'); return null })
        await expect(talosSegretiNotiDelTelefono(guasta)).rejects.toThrow()
    })

    it('round 3: a key restored under an unknown provider id is compared too; a failed list rejects', async () => {
        const RIPRISTINATA = 'chiave-ripristinata-di-un-fornitore-ignoto-77'
        const leggi = vi.fn(async (k: string) => (k === 'fornitore-ignoto' ? RIPRISTINATA : null))
        expect(await talosSegretiNotiDelTelefono(leggi, undefined, async () => ['fornitore-ignoto'])).toEqual([RIPRISTINATA])
        await expect(talosSegretiNotiDelTelefono(leggi, undefined, async () => { throw new Error('bridge') })).rejects.toThrow()
        await expect(talosSegretiNotiDelTelefono(leggi, undefined, async () => 'no' as never)).rejects.toThrow()
        const reale = await vi.importActual<typeof import('@/services/secureKeyStore')>('@/services/secureKeyStore')
        const backend = { get: async () => null, set: async () => {}, remove: async () => true, keys: async () => ['talos.provider.key.fornitore-ignoto', 'altro.valore', 'talos.provider.key.search.brave'] }
        expect(await reale.listProviderKeyIds(backend)).toEqual(['fornitore-ignoto', 'search.brave'])
        await expect(reale.listProviderKeyIds({ ...backend, keys: async () => 'no' as never })).rejects.toThrow()
    })

    it('a long description gives a link of 2000 characters or less, and the phone opener accepts it', () => {
        const esito = talosPreparaSegnalazione({
            tipo: 'bug', titolo: 'Long', descrizione: 'è una prova lunga '.repeat(400),
            diagnostica: talosDiagnosticaTelefono({ versioneApp: '0.2.9', userAgent: AGENTE }), segretiNoti: [],
        })
        expect(esito.stato).toBe('pronta')
        expect(esito.url!.length).toBeLessThanOrEqual(TALOS_TETTO_INDIRIZZO_TELEFONO)
        expect(TALOS_TETTO_INDIRIZZO_TELEFONO).toBe(2000)
        expect(normalizeTalosBrowserUrl(esito.url!)).toBe(esito.url)
    })

    it('"Save as file" hands the .md to the share sheet', async () => {
        const usa = vi.fn(async () => 'shared' as const)
        await talosSalvaSegnalazioneComeFile({ nome: 'talos-report-2026-12-17-1200.md', testo: 'body' }, usa)
        expect(usa).toHaveBeenCalledWith({ fileName: 'talos-report-2026-12-17-1200.md', content: 'body', contentType: 'text/markdown' })
    })

    it('every report text exists in English and Italian', () => {
        const en = (TALOS_EN_MESSAGES as unknown as { settingsCenter: { report: Record<string, unknown> } }).settingsCenter.report
        const it = (TALOS_IT_MESSAGES as unknown as { settingsCenter: { report: Record<string, unknown> } }).settingsCenter.report
        expect(en).toBeTruthy()
        expect(it).toBeTruthy()
        const piatte = (o: Record<string, unknown>, p = ''): string[] => Object.entries(o).flatMap(([k, v]) =>
            v && typeof v === 'object' ? piatte(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`])
        expect(piatte(it).sort()).toEqual(piatte(en).sort())
        for (const chiave of piatte(en)) expect(chiave).not.toContain('-')
        for (const k of ['row', 'sheetTitle', 'publicWarning', 'preview', 'openOnGitHub', 'saveAsFile', 'blocked']) {
            expect(typeof en[k]).toBe('string')
            expect(typeof it[k]).toBe('string')
            expect(en[k]).not.toBe(it[k])
        }
        expect(en.openOnGitHub).toBe('Open on GitHub')
        expect(it.openOnGitHub).toBe('Apri su GitHub')
        expect(en.saveAsFile).toBe('Save as file')
        expect(it.saveAsFile).toBe('Salva come file')
        expect(en.row).toBe('Report a problem')
        expect(it.row).toBe('Segnala un problema')
    })
})

describe('report a problem on the phone: Settings › Privacy', () => {
    async function montaImpostazioni() {
        const router = createRouter({ history: createMemoryHistory(), routes: [
            { path: '/', component: { template: '<div />' } },
            { path: '/settings/privilege', name: 'settings-privilege', component: { template: '<div />' } },
            { path: '/settings/models', name: 'settings-models', component: { template: '<div />' } },
        ] })
        await router.push('/')
        const wrapper = mount(SettingsCenter, { attachTo: document.body, global: { plugins: [router] } })
        montati.push(wrapper)
        return wrapper
    }
    async function apriFoglio() {
        const wrapper = await montaImpostazioni()
        expect(document.querySelector('[data-testid="talos-report-sheet"]')).toBeNull()
        await wrapper.get('[data-testid="settings-system-report"]').trigger('click')
        await flushPromises()
        await vi.dynamicImportSettled()
        await flushPromises()
        const foglio = document.querySelector('[data-testid="talos-report-sheet"]')
        expect(foglio).not.toBeNull()
        return wrapper
    }
    const qui = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
    async function scrivi(id: string, valore: string) {
        const el = qui(id) as HTMLInputElement | HTMLTextAreaElement
        el.value = valore
        el.dispatchEvent(new Event('input'))
        await flushPromises()
    }

    it('the row closes the list, right after the Privacy group, and is not a settings tab', async () => {
        const wrapper = await montaImpostazioni()
        const gruppo = wrapper.findAll('section.settings-group').find((g) => g.find('[data-settings-tab="legal"]').exists())
        expect(gruppo!.findAll('.settings-row').map((r) => r.attributes('data-settings-tab')))
            .toEqual(['privacy', 'backup', 'updates', 'legal'])
        expect(wrapper.findAll('[data-testid="settings-system-report"]')).toHaveLength(1)
        const riga = wrapper.findAll('.settings-row').at(-1)!
        expect(riga.attributes('data-testid')).toBe('settings-system-report')
        expect(riga.element.tagName).toBe('BUTTON')
        expect(riga.attributes('type')).toBe('button')
        expect(riga.classes()).toContain('talos-pressable')
        expect(riga.get('strong').text()).toBe('Report a problem')
        expect(riga.findAll('svg')).toHaveLength(2)
        expect(TALOS_MOBILE_SETTINGS_GROUPS.flatMap((g) => [...g.tabIds])).not.toContain('report')
    })

    it('the touch opens the sheet over the list without opening a category; closed, it opens again', async () => {
        const wrapper = await apriFoglio()
        expect(wrapper.get('[data-testid="settings-list-detail"]').classes()).toContain('settings-home')
        expect(wrapper.emitted('update:openTab')).toBeUndefined()
        wrapper.getComponent(ReportSheet).vm.$emit('close')
        await flushPromises()
        expect(wrapper.findComponent(ReportSheet).exists()).toBe(false)
        await wrapper.get('[data-testid="settings-system-report"]').trigger('click')
        await flushPromises()
        expect(wrapper.findComponent(ReportSheet).exists()).toBe(true)
    })

    it('the row opens the sheet; the preview equals the address body; Open uses the system browser', async () => {
        await apriFoglio()
        expect(qui('talos-report-public-warning')?.textContent).toContain('public')
        expect(qui('talos-report-open')?.hasAttribute('disabled')).toBe(true)
        await scrivi('talos-report-title', 'Voice stops')
        await scrivi('talos-report-description', 'After three seconds')
        const anteprima = qui('talos-report-preview')?.textContent ?? ''
        expect(anteprima).toContain('[Bug] Voice stops')
        expect(anteprima).toContain('Version: 0.2.9')
        expect(anteprima).not.toMatch(/PJZ110|Build\//)
        qui('talos-report-open')?.click()
        await flushPromises()
        expect(apri).toHaveBeenCalledTimes(1)
        const [url, presentazione] = apri.mock.calls[0] as unknown as [string, string]
        expect(presentazione).toBe('system_browser')
        expect(anteprimaDaIndirizzo(url)).toBe(anteprima)
        expect(document.body.textContent).not.toMatch(/last 6 messages|ultimi 6 messaggi|excerpt/i)
    })

    it('G6-01 the sheet reads the version Settings › Updates shows, even with the -dev suffix of the side-by-side build', async () => {
        aggiornamenti.installata = '0.1.53-dev'
        await apriFoglio()
        expect(qui('talos-report-preview')?.textContent ?? '').toMatch(/^Version: 0\.1\.53$/mu)
    })

    it('G6-02 the sheet never drops the version line: empty Updates source and no Android answer read 0.0.0', async () => {
        aggiornamenti.installata = ''
        infoApp.versione = null
        await apriFoglio()
        expect(qui('talos-report-preview')?.textContent ?? '').toMatch(/^Version: 0\.0\.0$/mu)
    })

    it('G6-02 with the Updates source empty, the version comes from Android', async () => {
        aggiornamenti.installata = ''
        infoApp.versione = '0.1.53-dev'
        await apriFoglio()
        expect(qui('talos-report-preview')?.textContent ?? '').toMatch(/^Version: 0\.1\.53$/mu)
    })

    it('a saved provider key in the text blocks Open and names the field only', async () => {
        await apriFoglio()
        await scrivi('talos-report-title', 'Key')
        await scrivi('talos-report-description', `pasted ${CHIAVE_NOTA}`)
        const avviso = qui('talos-report-blocked')?.textContent ?? ''
        expect(avviso).toContain('description')
        expect(avviso).not.toContain(CHIAVE_NOTA)
        expect(qui('talos-report-preview')).toBeNull()
        expect(qui('talos-report-open')?.hasAttribute('disabled')).toBe(true)
        qui('talos-report-open')?.click()
        await flushPromises()
        expect(apri).not.toHaveBeenCalled()
    })

    it('a saved Brave or Tavily search key in the text blocks both actions and names the field only', async () => {
        await apriFoglio()
        await scrivi('talos-report-title', 'Search')
        for (const chiave of [CHIAVE_BRAVE, CHIAVE_TAVILY]) {
            await scrivi('talos-report-description', `my search key ${chiave}`)
            const avviso = qui('talos-report-blocked')?.textContent ?? ''
            expect(avviso).toContain('description')
            expect(avviso).not.toContain(chiave)
            expect(document.body.textContent).not.toContain(`key ${chiave}`)
            expect(qui('talos-report-open')?.hasAttribute('disabled')).toBe(true)
            expect(qui('talos-report-save')?.hasAttribute('disabled')).toBe(true)
        }
        qui('talos-report-open')?.click()
        qui('talos-report-save')?.click()
        await flushPromises()
        expect(apri).not.toHaveBeenCalled()
        expect(consegna).not.toHaveBeenCalled()
    })

    it('round 3: the sheet blocks a key restored under an unknown provider id, and a failed keystore list keeps both actions off', async () => {
        const RIPRISTINATA = 'chiave-ripristinata-di-un-fornitore-ignoto-77'
        portachiavi.chiavi = { ...CHIAVI_DI_SERIE, 'fornitore-ignoto': RIPRISTINATA }
        try {
            await apriFoglio()
            await scrivi('talos-report-title', 'Restored')
            await scrivi('talos-report-description', `pasted ${RIPRISTINATA}`)
            expect(qui('talos-report-blocked')?.textContent ?? '').toContain('description')
            expect(qui('talos-report-open')?.hasAttribute('disabled')).toBe(true)
            portachiavi.guastoElenco = true
            for (const w of montati.splice(0)) w.unmount()
            await apriFoglio()
            await flushPromises()
            expect(qui('talos-report-check-failed')?.textContent).toContain('could not')
            expect(qui('talos-report-save')?.hasAttribute('disabled')).toBe(true)
        } finally { portachiavi.chiavi = { ...CHIAVI_DI_SERIE }; portachiavi.guastoElenco = false }
    })

    it('fail closed: both actions stay disabled while the keystore loads, and after a failed read with a plain message', async () => {
        let libera: () => void = () => {}
        portachiavi.attesa = new Promise<void>((r) => { libera = r })
        await apriFoglio()
        await scrivi('talos-report-title', 'Waiting')
        expect(qui('talos-report-open')?.hasAttribute('disabled')).toBe(true)
        expect(qui('talos-report-save')?.hasAttribute('disabled')).toBe(true)
        qui('talos-report-open')?.click()
        await flushPromises()
        expect(apri).not.toHaveBeenCalled()
        portachiavi.guasto = true
        libera()
        await flushPromises()
        await flushPromises()
        expect(qui('talos-report-check-failed')?.textContent).toContain('could not')
        expect(qui('talos-report-open')?.hasAttribute('disabled')).toBe(true)
        expect(qui('talos-report-save')?.hasAttribute('disabled')).toBe(true)
        qui('talos-report-open')?.click()
        qui('talos-report-save')?.click()
        await flushPromises()
        expect(apri).not.toHaveBeenCalled()
        expect(consegna).not.toHaveBeenCalled()
    })

    it('a long description opens with a link of 2000 characters or less', async () => {
        await apriFoglio()
        await scrivi('talos-report-title', 'Long')
        await scrivi('talos-report-description', 'Ogni volta la voce si ferma. '.repeat(200))
        qui('talos-report-open')?.click()
        await flushPromises()
        expect(apri).toHaveBeenCalledTimes(1)
        const [url] = apri.mock.calls[0] as unknown as [string]
        expect(url.length).toBeLessThanOrEqual(2000)
        expect(normalizeTalosBrowserUrl(url)).toBe(url)
    })

    it('Save as file sends the .md to the share sheet', async () => {
        await apriFoglio()
        await scrivi('talos-report-title', 'Idea')
        qui('talos-report-save')?.click()
        await flushPromises()
        expect(consegna).toHaveBeenCalledTimes(1)
        const [artefatto] = consegna.mock.calls[0] as unknown as [{ fileName: string; content: string; contentType: string }]
        expect(artefatto.fileName).toMatch(/^talos-report-\d{4}-\d{2}-\d{2}-\d{4}\.md$/)
        expect(artefatto.content).toBe(qui('talos-report-preview')?.textContent)
    })
})
