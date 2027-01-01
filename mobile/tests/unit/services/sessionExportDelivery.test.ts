import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Phone 0.1.56 — the session export staged for the share sheet.
 *
 * The plaintext transcript is written under `Cache/talos-sessione/` (the only
 * part of the cache `res/xml/file_paths.xml` exposes for it), handed to
 * `Share.share`, then removed ten minutes later: Android answers when an app is
 * CHOSEN, and that app is still reading the file (OnePlus, 31/12). Two exports can be in flight at once (the share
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
    const shares: Array<{ url?: string, title?: string, release: () => void, cancel: () => void }> = []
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
        readdir: vi.fn(async ({ path }: { path: string }) => ({
            files: [...new Set([...fs.files.keys()].filter((key) => key.startsWith(`${path}/`)).map((key) => key.split('/')[1]))]
                .map((name) => ({ name, type: 'directory' })),
        })),
        rmdir: vi.fn(async ({ path, recursive }: { path: string, recursive?: boolean }) => {
            const inside = [...fs.files.keys()].filter((key) => key.startsWith(`${path}/`))
            if (inside.length > 0 && recursive !== true) throw new Error('Folder is not empty')
            for (const key of inside) fs.files.delete(key)
        }),
    },
}))
vi.mock('@capacitor/share', () => ({
    Share: {
        share: vi.fn((options: { url?: string, title?: string }) => new Promise<void>((resolve, reject) => {
            fs.shares.push({ ...options, release: resolve, cancel: () => reject(new Error('Share canceled')) })
        })),
    },
}))

import { deliverTalosSessionExport, STAGED_EXPORT_TTL_MS } from '@/services/sessionExportDelivery'

const flush = () => vi.advanceTimersByTimeAsync(0)

function stagedPathOf(url: string | undefined): string {
    return String(url).replace('file:///cache/', '')
}

beforeEach(() => {
    fs.files.clear()
    fs.shares.length = 0
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
})
afterEach(() => { vi.useRealTimers() })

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
        await vi.advanceTimersByTimeAsync(STAGED_EXPORT_TTL_MS / 2)
        fs.shares[1]?.release()
        await second
        await vi.advanceTimersByTimeAsync(STAGED_EXPORT_TTL_MS)
        expect(fs.files.get(firstPath)).toBe('prima')
        expect(fs.files.has(secondPath)).toBe(false)

        fs.shares[0]?.release()
        await first
        await vi.advanceTimersByTimeAsync(STAGED_EXPORT_TTL_MS)
        expect([...fs.files.keys()]).toEqual([])
    })

    it('the file is still there after the app is chosen, and goes when the time is over', async () => {
        const done = deliverTalosSessionExport({ fileName: 'nota.md', content: 'x', contentType: 'text/markdown' })
        await flush()
        const staged = stagedPathOf(fs.shares[0]?.url)
        fs.shares[0]?.release()
        await done
        await vi.advanceTimersByTimeAsync(STAGED_EXPORT_TTL_MS - 1)
        expect(fs.files.get(staged)).toBe('x')
        await vi.advanceTimersByTimeAsync(1)
        expect(fs.files.has(staged)).toBe(false)
    })

    it('closing the sheet without choosing removes the file at once and still says so', async () => {
        const done = expect(deliverTalosSessionExport({ fileName: 'nota.md', content: 'x', contentType: 'text/markdown' }))
            .rejects.toThrow('Share canceled')
        await flush()
        fs.shares[0]?.cancel()
        await done
        await flush()
        expect(fs.files.size).toBe(0)
    })

    it('the next export clears what a closed app left behind, not a recent copy', async () => {
        const now = Date.now()
        fs.files.set('talos-sessione/vecchia-senza-data/a.md', 'a')
        fs.files.set(`talos-sessione/${now - STAGED_EXPORT_TTL_MS}-b/b.md`, 'b')
        fs.files.set(`talos-sessione/${now + 60_000}-futuro/f.md`, 'f')
        fs.files.set(`talos-sessione/${now - 1000}-c/c.md`, 'c')
        const done = deliverTalosSessionExport({ fileName: 'nota.md', content: 'x', contentType: 'text/markdown' })
        await flush()
        expect([...fs.files.values()].sort()).toEqual(['c', 'x'])
        fs.shares[0]?.release()
        await done
    })

    it('removes its own subfolder after the share', async () => {
        const { Filesystem } = await import('@capacitor/filesystem')
        const done = deliverTalosSessionExport({ fileName: 'nota.md', content: 'x', contentType: 'text/markdown' })
        await flush()
        const staged = stagedPathOf(fs.shares[0]?.url)
        fs.shares[0]?.release()
        await done
        await vi.advanceTimersByTimeAsync(STAGED_EXPORT_TTL_MS)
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
