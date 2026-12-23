import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Phone 0.1.56 — the session export staged for the share sheet.
 *
 * The plaintext transcript is written under `Cache/talos-sessione/` (the only
 * part of the cache `res/xml/file_paths.xml` exposes for it), handed to
 * `Share.share`, then removed. Two exports can be in flight at once (the share
 * sheet waits on the user), so each one gets its OWN subfolder: with a shared
 * `talos-sessione/<name>` the second write overwrote the first, and the
 * second `finally` deleted the file the first target app was still reading.
 *
 * The staged name comes from the session title, so it is cleaned with
 * `nomeSicuro` plus the URI-meaningful `#` and `%`, and kept short.
 *
 * All data is fake.
 */

const fs = vi.hoisted(() => {
    const files = new Map<string, string>()
    const shares: Array<{ url?: string, title?: string, release: () => void }> = []
    return { files, shares }
})

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }))
vi.mock('@capacitor/filesystem', () => ({
    Directory: { Cache: 'CACHE' },
    Encoding: { UTF8: 'utf8' },
    Filesystem: {
        writeFile: vi.fn(async ({ path, data }: { path: string, data: string }) => {
            fs.files.set(path, data)
            return { uri: `file:///cache/${path}` }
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
}))
vi.mock('@capacitor/share', () => ({
    Share: {
        share: vi.fn((options: { url?: string, title?: string }) => new Promise<void>((resolve) => {
            fs.shares.push({ ...options, release: resolve })
        })),
    },
}))

import { deliverTalosSessionExport } from '@/services/sessionExportDelivery'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function stagedPathOf(url: string | undefined): string {
    return String(url).replace('file:///cache/', '')
}

beforeEach(() => {
    fs.files.clear()
    fs.shares.length = 0
})

describe('deliverTalosSessionExport (native)', () => {
    it('two exports with the same name do not overwrite or delete each other', async () => {
        const artifact = (content: string) => ({ fileName: 'talos-sessione.md', content, contentType: 'text/markdown' })
        const first = deliverTalosSessionExport(artifact('prima'))
        await flush()
        const second = deliverTalosSessionExport(artifact('seconda'))
        await flush()
        expect(fs.shares).toHaveLength(2)

        const firstPath = stagedPathOf(fs.shares[0]?.url)
        const secondPath = stagedPathOf(fs.shares[1]?.url)
        expect(firstPath).not.toBe(secondPath)
        expect(firstPath).toMatch(/^talos-sessione\/[^/]+\/talos-sessione\.md$/)
        expect(secondPath).toMatch(/^talos-sessione\/[^/]+\/talos-sessione\.md$/)

        // The second share ends first: its cleanup must leave the first file intact.
        fs.shares[1]?.release()
        await second
        await flush()
        expect(fs.files.get(firstPath)).toBe('prima')
        expect(fs.files.has(secondPath)).toBe(false)

        fs.shares[0]?.release()
        await first
        await flush()
        expect([...fs.files.keys()]).toEqual([])
    })

    it('removes its own subfolder after the share', async () => {
        const { Filesystem } = await import('@capacitor/filesystem')
        const done = deliverTalosSessionExport({ fileName: 'nota.md', content: 'x', contentType: 'text/markdown' })
        await flush()
        const staged = stagedPathOf(fs.shares[0]?.url)
        fs.shares[0]?.release()
        await done
        await flush()
        const folder = staged.slice(0, staged.lastIndexOf('/'))
        expect(folder).toMatch(/^talos-sessione\/[^/]+$/)
        expect(Filesystem.rmdir).toHaveBeenCalledWith({ path: folder, directory: 'CACHE', recursive: true })
    })

    it('cleans the staged name of path and URI characters', async () => {
        const done = deliverTalosSessionExport({ fileName: 'a#b?c%d:e/f\\g.md', content: 'x', contentType: 'text/markdown' })
        await flush()
        const staged = stagedPathOf(fs.shares[0]?.url)
        const name = staged.split('/').pop() ?? ''
        expect(staged.split('/')).toHaveLength(3)
        expect(name).not.toMatch(/[#?%:/\\]/)
        expect(name.endsWith('.md')).toBe(true)
        expect(name).toContain('a')
        fs.shares[0]?.release()
        await done
    })

    it('cuts a 300-character name and keeps the extension', async () => {
        const done = deliverTalosSessionExport({ fileName: `${'x'.repeat(297)}.md`, content: 'x', contentType: 'text/markdown' })
        await flush()
        const staged = stagedPathOf(fs.shares[0]?.url)
        const name = staged.split('/').pop() ?? ''
        expect(Array.from(name).length).toBeLessThanOrEqual(120)
        expect(name.endsWith('.md')).toBe(true)
        fs.shares[0]?.release()
        await done
    })

    it('a name that cleans to nothing still gets a file name', async () => {
        const done = deliverTalosSessionExport({ fileName: '???', content: 'x', contentType: 'text/markdown' })
        await flush()
        const staged = stagedPathOf(fs.shares[0]?.url)
        expect(staged).toMatch(/^talos-sessione\/[^/]+\/[^/]+$/)
        fs.shares[0]?.release()
        await done
    })
})
