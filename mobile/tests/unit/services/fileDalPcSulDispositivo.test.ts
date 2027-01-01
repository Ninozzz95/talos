import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * Owner 30/12/2026 («Sì, salva e condividi»): the copy of a computer's file goes to Android's "Save to…" or to the share sheet. The
 * bytes stay on disk: the page never reads them. The staged copy in `talos-export/` never outlives the action.
 */
const io = vi.hoisted(() => ({
    file: new Map<string, number>(),
    salvati: [] as Array<Record<string, unknown>>,
    condivisi: [] as Array<{ title?: string, files?: string[] }>,
    esito: { saved: true, bytesWritten: 7, displayName: 'ordini.csv' } as { saved: boolean, bytesWritten?: number, displayName?: string },
    guastoCondividi: null as Error | null,
}))

vi.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', isPluginAvailable: () => true },
    registerPlugin: (nome: string) => (nome === 'TalosFileExport'
        ? { saveFile: async (o: Record<string, unknown>) => { io.salvati.push(o); return io.esito } }
        : {
            perSalvare: async ({ nome: n }: { nome: string }) => {
                io.file.set(`talos-export/${n}`, 7)
                return { percorso: `/data/user/0/ai.talos/cache/talos-export/${n}`, byte: 7 }
            },
        }),
}))
vi.mock('@capacitor/filesystem', () => ({
    Directory: { Cache: 'CACHE' },
    Filesystem: {
        deleteFile: async ({ path }: { path: string }) => { if (!io.file.delete(path)) throw new Error('no file') },
        readdir: async () => { throw new Error('no folder') },
        mkdir: async () => undefined,
        rename: async ({ from, to }: { from: string, to: string }) => {
            const byte = io.file.get(from)
            if (byte === undefined) throw new Error('no file')
            io.file.delete(from); io.file.set(to, byte)
        },
        getUri: async ({ path }: { path: string }) => ({ uri: `file:///cache/${path}` }),
    },
}))
vi.mock('@capacitor/share', () => ({
    Share: { share: async (o: { title?: string, files?: string[] }) => { if (io.guastoCondividi) throw io.guastoCondividi; io.condivisi.push(o) } },
}))

import { saveTalosRemoteFileToDevice } from '@/services/saveVaultFileToDevice'
import { shareTalosRemoteFile } from '@/services/openVaultFile'

const FILE = { percorsoLocale: '/cache/remoto-file/k1.bin', nome: 'ordini 50%.csv', mime: 'text/plain', eseguibile: false }

beforeEach(() => {
    io.file.clear(); io.salvati.length = 0; io.condivisi.length = 0; io.guastoCondividi = null
    io.esito = { saved: true, bytesWritten: 7, displayName: 'ordini 50%.csv' }
})

describe('saveTalosRemoteFileToDevice', () => {
    it('SALVA-S1 opens "Save to…" with the real name and removes the staged copy', async () => {
        await expect(saveTalosRemoteFileToDevice(FILE)).resolves.toMatchObject({ status: 'saved', displayName: 'ordini 50%.csv' })
        // octet-stream: with the type sniffed by the PC Android would append its own extension («ordini.csv.txt»)
        expect(io.salvati).toEqual([{
            sourceUri: 'file:///data/user/0/ai.talos/cache/talos-export/ordini%2050%25.csv',
            displayName: 'ordini 50%.csv', mediaType: 'application/octet-stream', expectedBytes: 7,
        }])
        expect([...io.file.keys()]).toEqual([])
    })

    it('SALVA-S2 cancelling in the Android window is not an error; a short copy is', async () => {
        io.esito = { saved: false }
        await expect(saveTalosRemoteFileToDevice(FILE)).resolves.toMatchObject({ status: 'cancelled' })
        io.esito = { saved: true, bytesWritten: 3, displayName: 'x' }
        await expect(saveTalosRemoteFileToDevice(FILE)).rejects.toThrow('TALOS_FILE_EXPORT_SIZE_MISMATCH')
        expect([...io.file.keys()]).toEqual([])
    })
})

describe('shareTalosRemoteFile', () => {
    it('SALVA-S3 shares the file under its own name, from its own talos-open folder', async () => {
        await expect(shareTalosRemoteFile(FILE)).resolves.toBe('shared')
        expect(io.condivisi).toHaveLength(1)
        expect(io.condivisi[0].files![0]).toMatch(/^file:\/\/\/cache\/talos-open\/[^/]+\/ordini 50%\.csv$/u)
        expect([...io.file.keys()].every((k) => k.startsWith('talos-open/'))).toBe(true)
    })

    it('SALVA-S4 closing the share sheet is not an error, a real failure is', async () => {
        io.guastoCondividi = new Error('Share canceled')
        await expect(shareTalosRemoteFile(FILE)).resolves.toBe('cancelled')
        io.guastoCondividi = new Error('Error sharing item')
        await expect(shareTalosRemoteFile(FILE)).rejects.toThrow('Error sharing item')
    })

    it('SALVA-S5 a package or an executable is never shared, whatever its name says', async () => {
        for (const f of [{ ...FILE, nome: 'app.apk' }, { ...FILE, eseguibile: true }]) {
            await expect(shareTalosRemoteFile(f)).rejects.toMatchObject({ code: 'FILE_PACKAGE_REFUSED' })
        }
        expect(io.condivisi).toEqual([])
        expect([...io.file.keys()]).toEqual([])
    })
})
