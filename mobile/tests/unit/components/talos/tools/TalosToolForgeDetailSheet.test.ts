// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { TalosLocalToolManifestV1 } from '@/lib/tools/dynamic/contracts'
import type { ForgeAuditEntry, ForgeInstalledRecord } from '@/lib/tools/dynamic/forgeRegistryRepository'

/**
 * ⛔ Owner 2026-08-27 — Tool Forge Fase 6. Stesso motivo del foglio
 * d'importazione: `TalosMobileComposerSheet` teletrasporta, quindi si legge
 * dal `document`, non dal wrapper montato.
 */

const listForgeAudit = vi.fn<(id: string) => Promise<ForgeAuditEntry[]>>(async () => [])
const rollbackForgeTool = vi.fn<(id: string) => Promise<void>>(async () => undefined)
const removeForgeTool = vi.fn<(id: string) => Promise<void>>(async () => undefined)
vi.mock('@/lib/tools/dynamic/forgeRegistryRepository', () => ({
    listForgeAudit: (id: string) => listForgeAudit(id),
    rollbackForgeTool: (id: string) => rollbackForgeTool(id),
    removeForgeTool: (id: string) => removeForgeTool(id),
}))

function manifest(overrides: Partial<TalosLocalToolManifestV1> = {}, version = 1): TalosLocalToolManifestV1 {
    return {
        schema: 'talos.local-tool.v1', id: 'weather-brief', version, title: 'Weather brief',
        description: 'test manifest', createdAt: new Date().toISOString(), parentVersion: version > 1 ? version - 1 : null,
        execution: 'declarative-flow', installScope: 'device',
        network: { mode: 'forbidden', domains: [] }, credentialRequirements: [],
        flow: { entry: 'ret', maxTransitions: 8, nodes: [{ id: 'ret', type: 'return', value: version }] },
        ...overrides,
    }
}

function button(testId: string): HTMLButtonElement {
    return document.querySelector(`[data-testid="${testId}"]`)!
}

beforeEach(() => {
    document.body.innerHTML = ''
    listForgeAudit.mockReset().mockResolvedValue([])
    rollbackForgeTool.mockClear()
    removeForgeTool.mockClear()
})

/*
 * Il foglio si importa nel test (dopo `vi.mock`): la prima importazione a freddo trasforma il componente e tutto ciò che tira
 * con sé, e sotto il carico della suite intera superava da sola i 5 s del primo test («mostra la frase di rischio», 5289 ms il
 * 09/12, candidata 0.1.53). Si carica qui, una volta, prima di tutti, come in `TalosMobileMessageList.test.ts`: ogni test misura
 * il foglio, non l'import. Un import rotto fa cadere questo `beforeAll` e quindi tutti i test del file: non si nasconde niente.
 */
beforeAll(async () => {
    await import('@/components/talos/tools/TalosToolForgeDetailSheet.vue')
}, 30_000)

async function mountSheet(record: ForgeInstalledRecord) {
    const Sheet = (await import('@/components/talos/tools/TalosToolForgeDetailSheet.vue')).default
    const wrapper = mount(Sheet, { props: { record }, attachTo: document.body })
    await flushPromises()
    return wrapper
}

describe('TalosToolForgeDetailSheet — rischio', () => {
    it('mostra la frase di rischio, non una sigla R0-R4 nuda', async () => {
        await mountSheet({ manifest: manifest(), enabled: false, installedAt: new Date().toISOString(), previousVersions: [] })
        const risk = document.querySelector('[data-testid="talos-tool-forge-detail-risk"]')?.textContent ?? ''
        expect(risk).not.toMatch(/^R[0-4]$/)
        expect(risk.length).toBeGreaterThan(0)
    })
})

describe('TalosToolForgeDetailSheet — rollback', () => {
    it('senza versioni precedenti non offre il ripristino', async () => {
        await mountSheet({ manifest: manifest(), enabled: false, installedAt: new Date().toISOString(), previousVersions: [] })
        expect(document.querySelector('[data-testid="talos-tool-forge-rollback-cta"]')).toBeNull()
        expect(document.querySelector('[data-testid="talos-tool-forge-no-rollback"]')).not.toBeNull()
    })

    it('con una versione precedente, conferma PRIMA di chiamare rollbackForgeTool, poi emette rolled-back con la versione giusta', async () => {
        const wrapper = await mountSheet({
            manifest: manifest({}, 2), enabled: true, installedAt: new Date().toISOString(),
            previousVersions: [manifest({}, 1)],
        })

        button('talos-tool-forge-rollback-cta').click()
        await flushPromises()
        expect(rollbackForgeTool).not.toHaveBeenCalled()
        expect(document.querySelector('[data-testid="talos-tool-forge-rollback-confirm"]')).not.toBeNull()

        button('talos-tool-forge-rollback-confirm').click()
        await flushPromises()

        expect(rollbackForgeTool).toHaveBeenCalledWith('weather-brief')
        expect(wrapper.emitted('rolled-back')).toEqual([[1]])
    })
})

describe('TalosToolForgeDetailSheet — registro', () => {
    it('senza eventi mostra il vuoto, non una lista vuota silenziosa', async () => {
        listForgeAudit.mockResolvedValue([])
        await mountSheet({ manifest: manifest(), enabled: false, installedAt: new Date().toISOString(), previousVersions: [] })
        expect(document.querySelector('[data-testid="talos-tool-forge-no-audit"]')).not.toBeNull()
    })

    it('mostra ogni evento nell\'ordine restituito dal repository (più recente prima)', async () => {
        listForgeAudit.mockResolvedValue([
            { kind: 'enable', detail: {}, at: '2026-08-27T10:00:00.000Z' },
            { kind: 'install', detail: { version: 1 }, at: '2026-08-27T09:00:00.000Z' },
        ])
        await mountSheet({ manifest: manifest(), enabled: true, installedAt: new Date().toISOString(), previousVersions: [] })

        const list = document.querySelector('[data-testid="talos-tool-forge-audit-list"]')
        const rows = [...(list?.querySelectorAll('li') ?? [])]
        expect(rows).toHaveLength(2)
        expect(rows[0]?.textContent).toContain('Enabled')
        expect(rows[1]?.textContent).toContain('Installed')
    })
})

describe('TalosToolForgeDetailSheet — eliminazione', () => {
    it('conferma PRIMA di chiamare removeForgeTool, poi emette deleted', async () => {
        const wrapper = await mountSheet({ manifest: manifest(), enabled: false, installedAt: new Date().toISOString(), previousVersions: [] })

        button('talos-tool-forge-detail-delete').click()
        await flushPromises()
        expect(removeForgeTool).not.toHaveBeenCalled()

        button('talos-tool-forge-detail-delete-confirm').click()
        await flushPromises()

        expect(removeForgeTool).toHaveBeenCalledWith('weather-brief')
        expect(wrapper.emitted('deleted')).toHaveLength(1)
    })
})

describe('B19-FORGE-HISTORY', () => {
    it('spiega quale versione sarà sostituita e che lo strumento tornerà disabilitato', async () => {
        const wrapper = await mountSheet({
            manifest: manifest({ title: "Today's A/B" }, 8), enabled: true,
            installedAt: new Date().toISOString(), previousVersions: [manifest({}, 1), manifest({}, 3)],
        })
        button('talos-tool-forge-rollback-cta').click()
        await flushPromises()
        const dialog = document.querySelector('[data-testid="talos-confirm-dialog"]')!
        expect(dialog.textContent).toContain("Today's A/B")
        expect(dialog.textContent).toContain('v3')
        expect(dialog.textContent).toContain('v8')
        expect(dialog.textContent).toContain('disabled')
        expect(document.activeElement?.textContent).toBe('Cancel')
        ;(document.activeElement as HTMLElement).click()
        await flushPromises()
        expect(rollbackForgeTool).not.toHaveBeenCalled()
        expect(document.activeElement).toBe(button('talos-tool-forge-rollback-cta'))
        wrapper.unmount()
    })

    it('distingue cronologia non leggibile da nessun evento', async () => {
        listForgeAudit.mockRejectedValueOnce(new Error('READ_FAILED'))
        const wrapper = await mountSheet({ manifest: manifest(), enabled: false, installedAt: new Date().toISOString(), previousVersions: [] })
        expect(document.querySelector('[role="alert"]')?.textContent).toContain('Could not load the history')
        expect(document.querySelector('[data-testid="talos-tool-forge-no-audit"]')).toBeNull()
        wrapper.unmount()
    })
})

describe('B19-FORGE-HISTORY · errore dopo la conferma', () => {
    it.each(['rollback', 'delete'] as const)('ritorna al comando %s senza annunciare successo', async (action) => {
        const rollback = action === 'rollback'
        const operation = rollback ? rollbackForgeTool : removeForgeTool
        operation.mockRejectedValueOnce(new Error('SAVE_FAILED'))
        const wrapper = await mountSheet({
            manifest: manifest({}, 3), enabled: true,
            installedAt: new Date().toISOString(), previousVersions: [manifest({}, 1)],
        })
        const opener = button(rollback ? 'talos-tool-forge-rollback-cta' : 'talos-tool-forge-detail-delete')
        opener.click()
        await flushPromises()
        button(rollback ? 'talos-tool-forge-rollback-confirm' : 'talos-tool-forge-detail-delete-confirm').click()
        await flushPromises()
        expect(wrapper.emitted('deleted')).toBeUndefined()
        expect(wrapper.emitted('rolled-back')).toBeUndefined()
        expect(document.querySelector('[role="alert"]')?.textContent).toContain(rollback ? 'Could not roll back' : 'Could not delete')
        expect(document.activeElement).toBe(opener)
        wrapper.unmount()
    })
})
