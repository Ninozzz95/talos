import { describe, expect, it, vi } from 'vitest'

/**
 * ⛔ Riga 281 (owner v3058): il backup esporta le chiavi dei fornitori che il telefono offre, presi dal registro di r4
 * (`fornitori-r4.json`), non da un elenco a mano di 6. Prima la chiave di Groq (o di qualunque fornitore nuovo) restava fuori dal
 * backup senza che nessuno lo vedesse.
 */
const chiavi: Record<string, string> = { groq: 'gsk-finta', anthropic: 'sk-ant-finta', 'zai-anthropic': 'zai-finta', ollama: 'ol-finta' }
const lette: string[] = []
const rifiutate = new Set<string>()
vi.mock('@/services/secureKeyStore', () => ({
    getProviderKey: vi.fn(async (provider: string) => {
        lette.push(provider)
        if (rifiutate.has(provider)) throw new Error('archivio')
        return chiavi[provider] ?? null
    }),
    hasProviderKey: async (provider: string) => provider in chiavi,
    setProviderKey: async (provider: string, chiave: string) => { chiavi[provider] = chiave },
}))

const { talosBackupSourcesFrom, talosBackupSinksFrom, FORNITORI_CON_CHIAVE_DEL_BACKUP } = await import('@/services/backupWiring')
const { talosApplyBackupRestore, talosPlanBackupRestore } = await import('@/services/backupImport')

describe('backup: le chiavi di tutti i fornitori del telefono (riga 281)', () => {
    it('BKF-01 esporta le chiavi dei fornitori nuovi del registro, non solo dei 6 di prima', async () => {
        const sorgenti = talosBackupSourcesFrom({} as Parameters<typeof talosBackupSourcesFrom>[0])
        expect(await sorgenti.readProviderKeys()).toEqual(chiavi)
    })

    it('BKF-02 l\'elenco è quello del registro: 24 fornitori con una chiave; il piano ChatGPT e il motore dell\'app no', () => {
        expect(FORNITORI_CON_CHIAVE_DEL_BACKUP).toHaveLength(24)
        for (const id of ['openai', 'anthropic', 'gemini', 'deepseek', 'openrouter', 'ollama', 'groq', 'lmstudio', 'zai-anthropic']) {
            expect(FORNITORI_CON_CHIAVE_DEL_BACKUP).toContain(id)
        }
        for (const id of ['chatgpt', 'local', 'locale-ospite', 'azure', 'bedrock', 'vertex']) expect(FORNITORI_CON_CHIAVE_DEL_BACKUP).not.toContain(id)
        expect(new Set(lette).size).toBeLessThanOrEqual(24)
    })
})

/**
 * REV-BKM (revisore 0.1.52): il ripristino «merge» (il default, «tiene ciò che c'è», bundle.ts) e «skip» sovrascrivevano le chiavi
 * già sul telefono con quelle più vecchie del backup, e il piano diceva 0 sovrascritture. Ora le chiavi presenti si saltano e si contano.
 */
describe('ripristino: le chiavi già sul telefono restano (REV-BKM)', () => {
    const aperto = () => ({
        manifest: { sections: { providerKeys: { count: 3 } } },
        sezioni: { providerKeys: [{ provider: 'groq', key: 'gsk-vecchia-del-backup' }, { provider: 'huggingface', key: 'hf_vecchio' }, { provider: 'mistral', key: 'mk-solo-nel-backup' }] },
    })
    const daCapo = (): void => {
        for (const id of Object.keys(chiavi)) delete chiavi[id]
        Object.assign(chiavi, { groq: 'gsk-nuova-di-oggi', huggingface: 'hf_download_nuovo' })
    }
    const sinks = () => talosBackupSinksFrom({ repository: {} } as never)

    for (const strategia of ['merge', 'skip'] as const) {
        it(`REV-BKM ${strategia}: entra solo la chiave che mancava, il piano conta le due già presenti`, async () => {
            daCapo()
            const piano = await talosPlanBackupRestore(aperto() as never, sinks(), strategia)
            expect(piano.steps.find((p) => p.section === 'providerKeys')).toMatchObject({ incoming: 3, willWrite: 1, willOverwrite: 0 })
            expect(await talosApplyBackupRestore(aperto() as never, sinks(), strategia)).toEqual({ providerKeys: 1 })
            expect(chiavi).toEqual({ groq: 'gsk-nuova-di-oggi', huggingface: 'hf_download_nuovo', mistral: 'mk-solo-nel-backup' })
        })
    }

    it('REV-BKM replace: sovrascrive, e il piano lo dice', async () => {
        daCapo()
        const piano = await talosPlanBackupRestore(aperto() as never, sinks(), 'replace')
        expect(piano.steps.find((p) => p.section === 'providerKeys')).toMatchObject({ willWrite: 3, willOverwrite: 2 })
        await talosApplyBackupRestore(aperto() as never, sinks(), 'replace')
        expect(chiavi).toEqual({ groq: 'gsk-vecchia-del-backup', huggingface: 'hf_vecchio', mistral: 'mk-solo-nel-backup' })
    })

    it('BKF-03 una chiave che non si legge ferma il backup, non esce in silenzio (backupExport.ts)', async () => {
        rifiutate.add('groq')
        try {
            await expect(talosBackupSourcesFrom({} as never).readProviderKeys()).rejects.toThrow('archivio')
        } finally {
            rifiutate.clear()
        }
    })

    /** Lista 0.1.52 voce c, M11: a findCollisions arrivano solo id di testo, mai una riga senza fornitore. */
    it('BKF-04 una riga di chiave senza fornitore (o con un fornitore non di testo) non arriva al pozzo come id', async () => {
        const visti: unknown[][] = []
        const pozzo = {
            countExisting: async () => 0,
            findCollisions: async (_sezione: string, ids: unknown[]) => { visti.push(ids); return [] },
            write: vi.fn(async () => {}),
        }
        const righe = [{ provider: 'groq', key: 'g' }, { key: 'senza-fornitore' }, { provider: 7, key: 'n' }]
        const file = { manifest: { sections: { providerKeys: { count: righe.length } } }, sezioni: { providerKeys: righe } }
        await talosPlanBackupRestore(file as never, pozzo as never, 'merge')
        await talosApplyBackupRestore(file as never, pozzo as never, 'merge')
        expect(visti).toEqual([['groq'], ['groq']])
    })
})
