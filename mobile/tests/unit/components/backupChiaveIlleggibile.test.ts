// @vitest-environment jsdom

/**
 * ⛔ Lista 0.1.52 voce a (giudice v3103): quando una chiave salvata non si legge, il backup si ferma (cura e, BKF-03). Prima della
 * cura il pannello mostrava il testo grezzo dell'errore: solo inglese e col nome tecnico «providerKeys». Ora la frase sta nel
 * catalogo, in parole semplici, in inglese e in italiano; e una sezione qualsiasi che non si legge ha anche lei la sua frase.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { config, flushPromises, mount } from '@vue/test-utils'
import { TALOS_EN_MESSAGES } from '@/i18n/locales/en'
import { TALOS_IT_MESSAGES } from '@/i18n/locales/it'

const sorgente = vi.hoisted(() => ({ chiaviRotte: true, noteRotte: false }))
vi.mock('@/services/backupDeps', () => ({ talosBackupDeps: async () => ({}) }))
vi.mock('@/services/backupWiring', () => ({
    talosBackupSourcesFrom: () => ({
        repository: {
            listSessions: async () => [],
            listMessages: async () => [],
            listSessionAttachmentFileIds: async () => [],
            listVaultFiles: async () => [],
            listNotes: async () => { if (sorgente.noteRotte) throw new Error('db'); return [] },
            listTasks: async () => [],
            listMemories: async () => [],
            listResearchRuns: async () => [],
        },
        readVaultBytes: async () => null,
        readProviderKeys: async () => { if (sorgente.chiaviRotte) throw new Error('archivio'); return {} },
        readSettings: async () => ({}),
        deviceModel: async () => null,
        appBuild: 'prova',
        now: () => '2026-12-03T10:00:00.000Z',
    }),
}))

import TalosMobileSettingsBackupPanel from '@/components/talos/settings/TalosMobileSettingsBackupPanel.vue'

const i18n = config.global.plugins[0] as unknown as {
    global: { locale: { value: string }, setLocaleMessage(locale: string, messages: typeof TALOS_IT_MESSAGES): void }
}
i18n.global.setLocaleMessage('it', TALOS_IT_MESSAGES)
afterEach(() => { i18n.global.locale.value = 'en'; sorgente.chiaviRotte = true; sorgente.noteRotte = false })

async function esportaConLeChiavi(): Promise<string> {
    const w = mount(TalosMobileSettingsBackupPanel)
    await w.get('[data-testid="talos-backup-passphrase"]').setValue('una frase lunga')
    await w.get('[data-testid="talos-backup-include-keys"]').trigger('click')
    await w.get('[data-testid="talos-backup-export"]').trigger('click')
    // il pannello carica i servizi del backup con import dinamici: si aspetta che l'errore compaia
    return vi.waitFor(async () => {
        await flushPromises()
        return w.get('[data-testid="talos-backup-error"]').text()
    }, { timeout: 3000 })
}

describe('backup fermato da una chiave che non si legge (lista 0.1.52 voce a)', () => {
    it('BKU-01 inglese: la frase del catalogo, senza nomi tecnici', async () => {
        const testo = await esportaConLeChiavi()
        expect(testo).toBe(TALOS_EN_MESSAGES.backup.errorKeyUnreadable)
        expect(testo).toContain('key')
        expect(testo).not.toMatch(/providerKeys|section|TALOS_/u)
    })

    it('BKU-02 italiano: la stessa frase in italiano, diversa da quella inglese', async () => {
        i18n.global.locale.value = 'it'
        const testo = await esportaConLeChiavi()
        expect(testo).toBe(TALOS_IT_MESSAGES.backup.errorKeyUnreadable)
        expect(testo).not.toBe(TALOS_EN_MESSAGES.backup.errorKeyUnreadable)
        expect(testo).toContain('chiave')
        expect(testo).not.toMatch(/providerKeys|section|TALOS_/u)
    })

    it('BKU-03 AL CONTRARIO: se a non leggersi sono le note, la frase non parla di chiavi ma di dati', async () => {
        sorgente.chiaviRotte = false
        sorgente.noteRotte = true
        const testo = await esportaConLeChiavi()
        expect(testo).toBe(TALOS_EN_MESSAGES.backup.errorSectionUnreadable)
        expect(testo).not.toMatch(/notes|section|TALOS_/u)
    })
})
