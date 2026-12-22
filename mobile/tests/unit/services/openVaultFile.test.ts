import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Phone 0.1.56 — «open with» for a Library file.
 *
 * The copy is written under `Cache/talos-open/` (the folder
 * `res/xml/file_paths.xml` exposes for it) and handed to the native
 * `apriCon`: `ACTION_VIEW` on its own, Android's «Open with», never the share
 * sheet (verdict v3571: Direct Share contacts sat one tap away from a person
 * who only wanted to open a file). The share sheet comes back only when no
 * app opens the file (`FILE_NOT_OPENABLE`), and only on a tap. Each
 * opening gets its own subfolder, so two files with the same title do not
 * overwrite each other, and the copies of the previous openings are removed
 * at the next one (never the one just made). Before, `talos-open/<name>`
 * piled up and was never cleaned.
 *
 * All data is fake.
 */

const fs = vi.hoisted(() => ({ files: new Map<string, string>(), shared: [] as string[], opened: [] as Array<{ percorso: string, mime: string }> }))
const nativo = vi.hoisted(() => ({
    presente: true as boolean,
    apriCon: vi.fn(async (o: { percorso: string, mime: string }) => {
        fs.opened.push(o)
    }),
}))

vi.mock('@capacitor/filesystem', () => {
    const childrenOf = (path: string) => {
        const names = new Map<string, 'file' | 'directory'>()
        for (const key of fs.files.keys()) {
            if (!key.startsWith(`${path}/`)) continue
            const rest = key.slice(path.length + 1)
            const slash = rest.indexOf('/')
            names.set(slash < 0 ? rest : rest.slice(0, slash), slash < 0 ? 'file' : 'directory')
        }
        return [...names].map(([name, type]) => ({ name, type }))
    }
    return {
        Directory: { Cache: 'CACHE' },
        Filesystem: {
            writeFile: vi.fn(async ({ path, data }: { path: string, data: string }) => {
                fs.files.set(path, data)
                return { uri: `file:///cache/${path}` }
            }),
            getUri: vi.fn(async ({ path }: { path: string }) => ({ uri: `file:///cache/${path}` })),
            readdir: vi.fn(async ({ path }: { path: string }) => {
                const files = childrenOf(path)
                if (files.length === 0) throw new Error('Folder does not exist.')
                return { files }
            }),
            deleteFile: vi.fn(async ({ path }: { path: string }) => {
                fs.files.delete(path)
            }),
            rmdir: vi.fn(async ({ path, recursive }: { path: string, recursive?: boolean }) => {
                const inside = [...fs.files.keys()].filter((key) => key.startsWith(`${path}/`))
                if (inside.length > 0 && recursive !== true) throw new Error('Folder is not empty')
                for (const key of inside) fs.files.delete(key)
            }),
        },
    }
})
vi.mock('@capacitor/share', () => ({
    Share: {
        share: vi.fn(async ({ files }: { files: string[] }) => {
            fs.shared.push(...files)
        }),
    },
}))

vi.mock('@/services/nativeFileRemoti', () => ({
    nativoFileRemoti: () => (nativo.presente ? { apriCon: nativo.apriCon } : null),
}))

import { openTalosVaultFileExternally } from '@/services/openVaultFile'

const fileNamed = (displayName: string, text: string) => ({
    displayName,
    mediaType: 'application/pdf',
    bytes: new TextEncoder().encode(text),
})

function stagedPathOf(uri: string | undefined): string {
    return String(uri).replace('file:///cache/', '')
}

beforeEach(() => {
    fs.files.clear()
    fs.shared.length = 0
    fs.opened.length = 0
    nativo.presente = true
    nativo.apriCon.mockClear()
})

const notOpenable = () => Object.assign(new Error('No app on this device opens this file.'), { code: 'FILE_NOT_OPENABLE' })

describe('openTalosVaultFileExternally', () => {
    it('writes each opening in its own subfolder of talos-open', async () => {
        await openTalosVaultFileExternally(fileNamed('referto.pdf', 'uno'))
        const staged = fs.opened[0]?.percorso
        expect(staged).toMatch(/^talos-open\/[^/]+\/referto\.pdf$/)
        expect(fs.files.has(staged)).toBe(true)
    })

    it('the next opening removes the previous copies but keeps the new one', async () => {
        fs.files.set('talos-open/vecchio.pdf', 'copia piatta di una versione vecchia')
        await openTalosVaultFileExternally(fileNamed('referto.pdf', 'uno'))
        const first = String(fs.opened[0]?.percorso)
        await openTalosVaultFileExternally(fileNamed('referto.pdf', 'due'))
        const second = String(fs.opened[1]?.percorso)

        expect(second).not.toBe(first)
        expect(fs.files.get(second)).toBe(btoa('due'))
        expect(fs.files.has(first)).toBe(false)
        expect(fs.files.has('talos-open/vecchio.pdf')).toBe(false)
        expect([...fs.files.keys()]).toEqual([second])
    })

    it('a failing cleanup does not stop the opening', async () => {
        const { Filesystem } = await import('@capacitor/filesystem')
        vi.mocked(Filesystem.readdir).mockRejectedValueOnce(new Error('boom'))
        await openTalosVaultFileExternally(fileNamed('nota.txt', 'x'))
        expect(fs.opened).toHaveLength(1)
    })

    it('opens with ACTION_VIEW through apriCon and never touches the share sheet', async () => {
        const outcome = await openTalosVaultFileExternally({ ...fileNamed('Bilancio.xlsx', 'x'), mediaType: 'application/vnd.ms-excel' })
        expect(outcome).toEqual({ opened: true })
        expect(fs.opened).toEqual([{ percorso: expect.stringMatching(/^talos-open\/[^/]+\/Bilancio\.xlsx$/), mime: 'application/vnd.ms-excel' }])
        expect(fs.shared).toEqual([])
    })

    it('no app opens it: the share sheet waits for an explicit tap, with the same copy', async () => {
        nativo.apriCon.mockRejectedValueOnce(notOpenable())
        const outcome = await openTalosVaultFileExternally(fileNamed('archivio.zip', 'x'))
        expect(outcome.opened).toBe(false)
        expect(fs.shared).toEqual([])
        if (outcome.opened) throw new Error('unreachable')
        await outcome.share()
        expect(fs.shared).toHaveLength(1)
        expect(stagedPathOf(fs.shared[0])).toBe(nativo.apriCon.mock.calls[0]?.[0]?.percorso)
    })

    it('any other native failure is an error, not a share offer', async () => {
        nativo.apriCon.mockRejectedValueOnce(Object.assign(new Error('Not a transfer file name.'), { code: 'BAD_MESSAGE' }))
        await expect(openTalosVaultFileExternally(fileNamed('a.docx', 'x'))).rejects.toThrow('Not a transfer file name.')
        nativo.apriCon.mockRejectedValueOnce(new Error('boom'))
        await expect(openTalosVaultFileExternally(fileNamed('a.docx', 'x'))).rejects.toThrow('boom')
        nativo.apriCon.mockRejectedValueOnce(Object.assign(new Error('The copy could not be read.'), { code: 'FILE_OPEN_FAILED' }))
        await expect(openTalosVaultFileExternally(fileNamed('a.docx', 'x'))).rejects.toMatchObject({ code: 'FILE_OPEN_FAILED' })
        expect(fs.shared).toEqual([])
    })

    it('a package is refused with its own code, never opened and never offered for sharing', async () => {
        const { isTalosPackageRefused } = await import('@/services/openVaultFile')
        for (const [presente, file] of [
            [true, { ...fileNamed('Gioco.APK', 'x'), mediaType: 'application/zip' }],
            [true, { ...fileNamed('lettera.docx', 'x'), mediaType: 'application/vnd.android.package-archive' }],
            [false, { ...fileNamed('gioco.xapk', 'x'), mediaType: 'application/octet-stream' }],
        ] as const) {
            nativo.presente = presente
            const error = await openTalosVaultFileExternally(file).then(() => null, (e: unknown) => e)
            expect(error, file.displayName).toMatchObject({ code: 'FILE_PACKAGE_REFUSED' })
            expect(isTalosPackageRefused(error)).toBe(true)
        }
        expect(nativo.apriCon).not.toHaveBeenCalled()
        expect(fs.files.size).toBe(0)
        expect(fs.shared).toEqual([])
    })

    it('the native package refusal stays an error: Share is offered only for FILE_NOT_OPENABLE', async () => {
        const { isTalosPackageRefused } = await import('@/services/openVaultFile')
        nativo.apriCon.mockRejectedValueOnce(Object.assign(new Error('Packages and executables are only saved, never opened.'), { code: 'FILE_PACKAGE_REFUSED' }))
        const error = await openTalosVaultFileExternally(fileNamed('archivio.zip', 'x')).then(() => null, (e: unknown) => e)
        expect(isTalosPackageRefused(error)).toBe(true)
        expect(isTalosPackageRefused(notOpenable())).toBe(false)
        expect(fs.shared).toEqual([])
    })

    it('outside the Android app there is no «open with»: only the explicit share', async () => {
        nativo.presente = false
        const outcome = await openTalosVaultFileExternally(fileNamed('a.docx', 'x'))
        expect(outcome.opened).toBe(false)
        expect(fs.shared).toEqual([])
    })
})
