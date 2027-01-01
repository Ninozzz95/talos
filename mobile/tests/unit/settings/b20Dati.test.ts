// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import Backup from '@/components/talos/settings/TalosMobileSettingsBackupPanel.vue'
import Legal from '@/components/talos/settings/TalosMobileSettingsLegalPanel.vue'
import Npu from '@/components/talos/models/TalosNpuTermsSheet.vue'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'
import { talosPlanRestore, type TalosBackupStrategy } from '@/lib/backup/bundle'

const api = vi.hoisted(() => ({
    pick: vi.fn(), save: vi.fn(), planning: vi.fn(), write: vi.fn(), accept: vi.fn(), header: vi.fn(), reload: vi.fn(),
}))
vi.mock('@/stores/chatController', () => ({ useChatController: () => ({ chat: { reloadFromDisk: api.reload } }) }))
vi.mock('@/services/backupDeps', () => ({ talosBackupDeps: async () => ({}) }))
vi.mock('@/services/backupWiring', () => ({ talosBackupSourcesFrom: () => ({}), talosBackupSinksFrom: () => ({}) }))
vi.mock('@/services/backupFile', () => ({
    talosPickBackupFile: api.pick, talosSaveBackupFile: api.save, talosReadBackupHeader: api.header,
    talosBackupFileName: () => 'copy.talosbak', talosBackupFileText: async () => 'test',
    talosOpenBackupFile: async () => ({}),
}))
vi.mock('@/services/backupExport', () => ({
    talosCreateBackupBundle: async () => ({ manifest: { sections: { notes: { count: 8 } } } }),
    talosVerifyBackupBundle: async () => ({ ok: true }),
}))
vi.mock('@/services/backupImport', () => ({
    talosOpenBackup: async () => ({}),
    talosPlanBackupRestore: async (_file: unknown, _sinks: unknown, strategy: TalosBackupStrategy) =>
        api.planning(talosPlanRestore({
            format: 1, appBuild: 'test', createdAt: '2026-12-01T10:12:00Z', deviceModel: 'Tablet',
            containsSecrets: false,
            sections: { notes: { count: 8, digest: '' }, tasks: { count: 2, digest: '' } },
        }, { notes: 3 }, { notes: 3 }, strategy)),
    talosApplyBackupRestore: api.write,
}))
vi.mock('@/services/localEngine', () => ({ talosAcceptNpuTerms: api.accept }))

const i18n = config.global.plugins[0] as unknown as {
    global: { locale: { value: string }, setLocaleMessage(locale: string, messages: typeof TALOS_IT_MESSAGES): void }
}
i18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
enableAutoUnmount(afterEach)
beforeEach(() => {
    vi.resetAllMocks()
    api.planning.mockImplementation(plan => plan)
    api.pick.mockResolvedValue({ name: 'copy.talosbak', text: 'test' })
    api.save.mockResolvedValue({ saved: true, bytes: 5120 })
    api.write.mockResolvedValue({ notes: 8, tasks: 2 })
})
afterEach(() => { i18n.global.locale.value = 'en' })

const id = (name: string) => `[data-testid="talos-${name}"]`
async function choose() {
    const view = mount(Backup)
    await view.get(id('backup-pick')).trigger('click')
    await vi.waitFor(() => expect(view.find(id('backup-import-passphrase')).exists()).toBe(true))
    await view.get(id('backup-import-passphrase')).setValue('test')
    return view
}
async function preview(view: Awaited<ReturnType<typeof choose>>, strategy: TalosBackupStrategy) {
    await view.get(id('backup-strategy-' + strategy)).trigger('click')
    await view.get(id('backup-plan')).trigger('click')
    await vi.waitFor(() => expect(view.find(id('backup-plan-result')).exists()).toBe(true))
}

describe('B20 · backup e ripristino', () => {
    it.each(['en', 'it'])('20 · segnala la scelta delle chiavi prima del salvataggio in %s', async locale => {
        i18n.global.locale.value = locale
        const view = mount(Backup)
        const box = view.get(id('backup-include-keys'))
        expect(box.attributes('aria-checked')).toBe('false')
        expect(view.get(id('backup-export')).attributes('disabled')).toBeDefined()
        expect(view.text()).toMatch(/Escluse dal backup|Excluded from the backup/)
        await box.trigger('click')
        expect(view.text()).toMatch(/Proteggi questo file|Protect this file/)
        await view.get(id('backup-passphrase')).setValue('test')
        await view.get(id('backup-export')).trigger('click')
        await vi.waitFor(() => expect(view.get(id('backup-done')).text()).toMatch(/copy.talosbak.*8.*5 KB/))
        expect(view.get(id('backup-done')).attributes('role')).toBe('status')
    })
    it('20 · rinunciare alla destinazione non equivale a salvare e non genera un errore', async () => {
        api.save.mockResolvedValueOnce({ saved: false, bytes: 0 })
        const view = mount(Backup)
        await view.get(id('backup-passphrase')).setValue('test')
        await view.get(id('backup-export')).trigger('click')
        await vi.waitFor(() => expect(api.save).toHaveBeenCalledOnce())
        await flushPromises()
        expect(view.find('[role="alert"]').exists()).toBe(false)
        expect(view.find(id('backup-done')).exists()).toBe(false)
        expect(view.get(id('backup-export')).attributes('disabled')).toBeUndefined()
    })
    it('21 · annullare il cambio mantiene il file ma invalida il piano', async () => {
        const view = await choose()
        await preview(view, 'merge')
        api.pick.mockResolvedValueOnce(null)
        await view.get(id('backup-pick')).trigger('click')
        await vi.waitFor(() => expect(api.pick).toHaveBeenCalledTimes(2))
        await flushPromises()
        expect(view.get(id('backup-pick')).text()).toMatch(/copy.talosbak.*Change file/)
        expect(view.find(id('backup-confirm')).exists()).toBe(false)
        expect(view.get('[role="status"]').text()).toContain('previous file')
        expect(api.write).not.toHaveBeenCalled()
    })
    it('21 · se la nuova copia è illeggibile mostra la precedente e non il vecchio piano', async () => {
        const view = await choose()
        await preview(view, 'replace')
        api.pick.mockResolvedValueOnce({ name: 'broken.talosbak', text: 'broken' })
        api.header.mockImplementationOnce(() => { throw Object.assign(new Error('Invalid'), { code: 'TALOS_BACKUP_FILE_INVALID' }) })
        await view.get(id('backup-pick')).trigger('click')
        await vi.waitFor(() => expect(view.get('[role="alert"]').text()).toContain('previous file'))
        expect(view.get(id('backup-pick')).text()).toContain('copy.talosbak')
        expect(view.find(id('backup-confirm')).exists()).toBe(false)
    })
    it.each([
        ['en', 'TALOS_BACKUP_OPEN_FAILED', 'Check the passphrase'],
        ['it', 'TALOS_BACKUP_OPEN_FAILED', 'Controlla la frase di protezione'],
        ['it', 'TALOS_BACKUP_SECTION_CORRUPT', 'Impossibile leggere il contenuto del backup'],
        ['it', 'TALOS_BACKUP_ALGORITHM_UNKNOWN', 'Aggiorna TALOS'],
        ['en', 'TALOS_BACKUP_KDF_PARAMS_REFUSED', 'more memory or processing'],
        ['it', 'TALOS_BACKUP_KDF_UNAVAILABLE', 'Riavvia TALOS'],
        ['it', 'QUALCOSA_DI_NUOVO', 'Operazione non riuscita'],
    ])('21 · in %s spiega %s senza mostrare il messaggio tecnico', async (locale, code, expected) => {
        i18n.global.locale.value = locale
        const view = await choose()
        api.planning.mockImplementationOnce(() => { throw Object.assign(new Error('raw technical text'), { code }) })
        await view.get(id('backup-plan')).trigger('click')
        await vi.waitFor(() => expect(view.get(id('backup-error')).text()).toContain(expected))
        expect(view.text()).not.toContain('raw technical text')
        expect(view.find(id('backup-confirm')).exists()).toBe(false)
        expect(api.write).not.toHaveBeenCalled()
    })
    it.each(['merge', 'replace', 'skip'] as const)('22 · presenta il piano %s e lo invalida al cambio di strategia', async strategy => {
        const view = await choose()
        await preview(view, strategy)
        const plan = view.get(id('backup-plan-result'))
        expect(plan.text()).toContain('Tablet')
        expect(plan.text()).toContain('2026-12-01')
        expect(plan.get('caption').text()).toContain(view.get(id('backup-strategy-' + strategy)).text())
        expect(plan.findAll('th[scope="col"]')).toHaveLength(3)
        expect(plan.findAll('tbody th[scope="row"]')).toHaveLength(2)
        expect(plan.findAll('tfoot td').map(cell => cell.text())).toEqual(strategy === 'replace' ? ['10', '3'] : ['7', '0'])
        expect(plan.get('[role="status"]').text()).toMatch(strategy === 'replace' ? /3.*replace/ : /No existing rows/)
        await view.get(id(strategy === 'skip' ? 'backup-strategy-merge' : 'backup-strategy-skip')).trigger('click')
        expect(view.find(id('backup-confirm')).exists()).toBe(false)
        expect(api.write).not.toHaveBeenCalled()
    })
    it.each(['en', 'it'] as const)('22 · %s: dice che cosa la copia non riporta, prima di scrivere', async locale => {
        i18n.global.locale.value = locale
        api.planning.mockImplementationOnce(plan => ({ ...plan, steps: [
            { section: 'attachments', incoming: 2, alreadyPresent: 0, willWrite: 0, willOverwrite: 0, notRestored: 2 },
            { section: 'vaultFiles', incoming: 3, alreadyPresent: 0, willWrite: 2, willOverwrite: 0, notRestored: 1, pathRefused: 2 },
            { section: 'notes', incoming: 8, alreadyPresent: 0, willWrite: 8, willOverwrite: 0, notRestored: 0 },
            { section: 'researchRuns', incoming: 1, alreadyPresent: 0, willWrite: 0, willOverwrite: 0, notRestored: 1 },
            { section: 'settings', incoming: 1, alreadyPresent: 0, willWrite: 0, willOverwrite: 0, notRestored: 1 },
        ] }))
        const view = await choose()
        await preview(view, 'merge')
        const righe = view.get(id('backup-not-restored')).findAll('li').map(riga => riga.text())
        expect(righe).toHaveLength(5)
        expect(righe[0]).toMatch(locale === 'it' ? /^2 collegamenti di allegati non vengono/ : /^2 attachment links are not/)
        expect(righe[1]).toMatch(locale === 'it' ? /^1 file della Libreria non viene.*contenuto/ : /^1 Library file is not.*content/)
        expect(righe[2]).toMatch(locale === 'it' ? /^2 file della Libreria non vengono.*altri file/ : /^2 Library files are not.*other files/)
        expect(righe[3]).toMatch(locale === 'it' ? /^1 ricerca non viene/ : /^1 research run is not/)
        expect(righe[4]).toMatch(locale === 'it' ? /^Le impostazioni non vengono/ : /^Settings are not/)
        expect(view.findAll('tfoot td')[0].text()).toBe('10')
    })

    it('22 · se la copia si riporta tutta non mostra avvisi in più', async () => {
        const view = await choose()
        await preview(view, 'merge')
        expect(view.find(id('backup-not-restored')).exists()).toBe(false)
    })

    it('22 · cambio durante l’anteprima differita non può inviare Sostituisci per un piano Unisci', async () => {
        const view = await choose()
        let finish!: () => void
        api.planning.mockImplementationOnce(plan => new Promise(resolve => { finish = () => resolve(plan) }))
        await view.get(id('backup-plan')).trigger('click')
        await vi.waitFor(() => expect(api.planning).toHaveBeenCalledOnce())
        const options = view.findAll<HTMLButtonElement>('fieldset button')
        const duringPlan = options.map(button => button.element.disabled)
        await view.get(id('backup-strategy-replace')).trigger('click')
        finish()
        await flushPromises()
        expect(view.get('tfoot').text()).toContain('7')
        expect(options.every(button => !button.element.disabled)).toBe(true)
        await view.get(id('backup-confirm')).trigger('click')
        await vi.waitFor(() => expect(api.write).toHaveBeenCalledOnce())
        expect(api.planning.mock.calls[0][0].strategy).toBe('merge')
        expect(api.write.mock.calls[0][2]).toBe('merge')
        expect(duringPlan).toEqual([true, true, true])
    })
    it('23 · blocca le strategie in scrittura, poi si può cambiare e preparare un altro piano', async () => {
        const view = await choose()
        await preview(view, 'replace')
        let fail!: () => void
        api.write.mockImplementationOnce(() => new Promise((_resolve, reject) => {
            fail = () => reject(Object.assign(new Error(), { code: 'TALOS_BACKUP_WRITE_FAILED' }))
        }))
        await view.get(id('backup-confirm')).trigger('click')
        await vi.waitFor(() => expect(api.write).toHaveBeenCalledOnce())
        const options = view.findAll<HTMLButtonElement>('fieldset button')
        const duringWrite = options.map(button => button.element.disabled)
        await view.get(id('backup-strategy-skip')).trigger('click')
        fail()
        await flushPromises()
        expect(api.write.mock.calls[0][2]).toBe('replace')
        expect(view.get(id('backup-strategy-replace')).attributes('aria-pressed')).toBe('true')
        expect(view.get(id('backup-error')).text()).toContain('Restore interrupted')
        expect(duringWrite).toEqual([true, true, true])
        expect(options.every(button => !button.element.disabled)).toBe(true)
        await view.get(id('backup-strategy-skip')).trigger('click')
        expect(view.find(id('backup-confirm')).exists()).toBe(false)
        await view.get(id('backup-plan')).trigger('click')
        await vi.waitFor(() => expect(view.get('caption').text()).toContain('Skip'))
    })
    it('21 · un file che Android non legge si spiega a parole', async () => {
        api.pick.mockRejectedValueOnce(new Error('EACCES raw technical text'))
        const view = mount(Backup)
        await view.get(id('backup-pick')).trigger('click')
        await vi.waitFor(() => expect(view.get(id('backup-error')).text()).toContain('Couldn’t read the selected file'))
        expect(view.text()).not.toContain('raw technical text')
    })
    it('23 · il ripristino interrotto dice in quale sezione', async () => {
        i18n.global.locale.value = 'it'
        const view = await choose()
        await preview(view, 'replace')
        api.write.mockRejectedValueOnce(Object.assign(new Error('raw technical text'), { code: 'TALOS_BACKUP_WRITE_FAILED', section: 'tasks' }))
        await view.get(id('backup-confirm')).trigger('click')
        await vi.waitFor(() => expect(view.get(id('backup-error')).text()).toContain('nella sezione «Attività»'))
        expect(view.get(id('backup-error')).text()).toContain('può essere entrata in parte')
        expect(view.text()).not.toContain('raw technical text')
        // Ciò che è già entrato si deve vedere, e la chat aperta non deve riscriverci sopra.
        expect(api.reload).toHaveBeenCalledOnce()
    })
    it.each([['it', 'Un altro ripristino sta ancora scrivendo'], ['en', 'Another restore is still writing']])('23 · un secondo ripristino mentre il primo scrive si spiega a parole (%s)', async (lingua, frase) => {
        i18n.global.locale.value = lingua as 'it' | 'en'
        const view = await choose()
        await preview(view, 'replace')
        api.write.mockRejectedValueOnce(Object.assign(new Error('raw technical text'), { code: 'TALOS_BACKUP_RESTORE_RUNNING', section: null }))
        await view.get(id('backup-confirm')).trigger('click')
        await vi.waitFor(() => expect(view.get(id('backup-error')).text()).toContain(frase))
        expect(view.text()).not.toContain('raw technical text')
    })
    it('23 · dopo il ripristino la chat si rilegge dal disco; se la rilettura si rompe il ripristino resta riuscito', async () => {
        const view = await choose()
        await preview(view, 'replace')
        expect(api.reload).not.toHaveBeenCalled()
        api.reload.mockRejectedValueOnce(new Error('raw technical text'))
        await view.get(id('backup-confirm')).trigger('click')
        await vi.waitFor(() => expect(view.find(id('backup-done')).exists()).toBe(true))
        expect(api.reload).toHaveBeenCalledOnce()
        expect(api.reload.mock.invocationCallOrder[0]).toBeGreaterThan(api.write.mock.invocationCallOrder[0]!)
        expect(view.find(id('backup-error')).exists()).toBe(false)
    })
    it('22 · mentre si esporta un’altra copia le strategie di ripristino restano disponibili', async () => {
        const view = await choose()
        let finish!: () => void
        api.save.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ saved: false }) }))
        await view.get(id('backup-passphrase')).setValue('test')
        await view.get(id('backup-export')).trigger('click')
        await vi.waitFor(() => expect(api.save).toHaveBeenCalledOnce())
        await view.get(id('backup-strategy-skip')).trigger('click')
        expect(view.get(id('backup-strategy-skip')).attributes('aria-pressed')).toBe('true')
        finish()
        await flushPromises()
    })
    it('23 · un’esportazione tra anteprima e conferma non anticipa l’esito del ripristino', async () => {
        const view = await choose()
        await preview(view, 'merge')
        await view.get(id('backup-passphrase')).setValue('test')
        await view.get(id('backup-export')).trigger('click')
        await vi.waitFor(() => expect(view.find(id('backup-done')).exists()).toBe(true))
        let finish!: () => void
        api.write.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ notes: 5, tasks: 2 }) }))
        await view.get(id('backup-confirm')).trigger('click')
        await vi.waitFor(() => expect(api.write).toHaveBeenCalledOnce())
        const premature = view.find(id('backup-done')).exists()
        finish()
        await flushPromises()
        expect(premature).toBe(false)
        expect(view.get(id('backup-done')).text()).toContain('7')
    })
    it('23 · scrive solo dopo conferma e annuncia quante righe ha ripristinato', async () => {
        const view = await choose()
        await preview(view, 'replace')
        expect(api.write).not.toHaveBeenCalled()
        await view.get(id('backup-confirm')).trigger('click')
        await vi.waitFor(() => expect(view.find(id('backup-done')).exists()).toBe(true))
        expect(api.write).toHaveBeenCalledExactlyOnceWith({}, {}, 'replace')
        expect(view.get('[role="status"]').text()).toContain('10')
        expect(view.find(id('backup-plan-result')).exists()).toBe(false)
    })
})

describe('B20 · leggere e accettare', () => {
    it('24 · numera i termini e dà un nome alle licenze scorribili senza accettare', async () => {
        const view = mount(Legal)
        expect(view.get(id('legal-qualcomm')).text()).toContain('Reading')
        await view.get(id('legal-qualcomm-terms-toggle')).trigger('click')
        expect(view.get(id('legal-qualcomm-terms')).findAll('ol li')).toHaveLength(8)
        await vi.waitFor(() => expect(view.find(id('legal-npm')).exists()).toBe(true), { timeout: 3000 })
        for (const kind of ['native', 'android', 'npm']) {
            const row = view.get(id('legal-' + kind)).get('li')
            const button = row.get('button')
            await button.trigger('click')
            const region = row.get('pre[role="region"][tabindex="0"]')
            expect(region.attributes('aria-label')).toContain(row.get('strong').text())
            expect(button.attributes('aria-label')).toContain(row.get('strong').text())
            expect(view.findAll('pre')).toHaveLength(1)
        }
        expect(api.accept).not.toHaveBeenCalled()
    })
    it('25 · Esc resta disponibile se Accetta perde il focus durante il salvataggio', async () => {
        const view = mount(Npu, { attachTo: document.body })
        await flushPromises()
        const find = (action: string) => document.querySelector<HTMLElement>(id('npu-terms-' + action))!
        let finish!: () => void
        api.accept.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ accepted: false }) }))
        find('checkbox').click()
        await flushPromises()
        find('accept').focus()
        find('accept').click()
        await vi.waitFor(() => expect(api.accept).toHaveBeenCalledOnce())
        // Chromium drops focus when the pending button becomes disabled.
        find('checkbox').focus()
        find('checkbox').blur()
        expect(document.activeElement).toBe(document.body)
        finish()
        await flushPromises()
        expect(document.activeElement).toBe(find('error'))
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
        expect(view.emitted('decide')).toEqual([['later']])
    })
    it('25 · il testo leggibile e il rinvio precedono l’accettazione esplicita', async () => {
        const view = mount(Npu, { attachTo: document.body })
        await flushPromises()
        const text = document.querySelector(id('npu-terms-text'))!
        expect(text.getAttribute('role')).toBe('region')
        expect(text.getAttribute('aria-label')).toBeTruthy()
        expect(document.body.textContent).toContain('without the NPU')
        const click = (action: string) => document.querySelector<HTMLButtonElement>(id('npu-terms-' + action))!.click()
        let finish!: () => void
        api.accept.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ accepted: false }) }))
        click('checkbox')
        await flushPromises()
        click('accept')
        await vi.waitFor(() => expect(api.accept).toHaveBeenCalledOnce())
        expect(document.querySelector('[role="status"]')?.textContent).toMatch(/Saving/)
        document.querySelector<HTMLElement>(id('npu-terms-later'))!.focus()
        finish()
        await flushPromises()
        expect(document.activeElement).toBe(document.querySelector(id('npu-terms-later')))
        expect(document.querySelector(id('npu-terms-error'))?.getAttribute('role')).toBe('alert')
        expect(view.emitted('decide')).toBeUndefined()
        click('later')
        expect(view.emitted('decide')).toEqual([['later']])
    })
})
